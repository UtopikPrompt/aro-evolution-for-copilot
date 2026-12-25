import { randomUUID } from "crypto";
import * as vscode from "vscode";
import { AroDiagnostics, logAroDiagnostic } from "./aroDiagnostics";
import { ARO_MODEL_VENDOR, listAroCopilotChatModels } from "./aroModelSelection";
import type { HubDirectLmErrorCode, HubDirectLmOutcome } from "./state";

export const HUB_DIRECT_LM_TOOL_NAME = "aro_g1_probe";
export const HUB_DIRECT_LM_MAX_TOOL_INVOCATIONS = 3;
export const HUB_DIRECT_LM_STALL_TIMEOUT_MS = 15_000;
export const HUB_DIRECT_LM_JUSTIFICATION =
  "Aro Evolution sends the message you submit in the Central Hub to your configured Copilot model and shows the reply there.";

const FAILURE_MESSAGES: Record<HubDirectLmErrorCode, string> = {
  persistence_failed: "The run could not be recorded for this workspace, so nothing was sent.",
  model_not_configured:
    "No Copilot model is selected. Choose a model in the Central Hub, then send again.",
  model_selection_failed:
    "Copilot models could not be selected. Check that Copilot Chat is installed and signed in, then try again.",
  model_not_exact:
    "The selected Copilot model did not match exactly one available model. Choose an available model in the Central Hub, then send again.",
  tool_unavailable: "The aro_g1_probe tool is not available, so nothing was sent.",
  no_permissions:
    "Language model access was not granted. Send again and allow access when VS Code asks.",
  model_not_found:
    "The selected Copilot model no longer exists. Choose an available model in the Central Hub, then send again.",
  blocked: "The language model request was blocked, for example by a quota limit. Try again later.",
  request_failed: "The language model request failed. Check Copilot sign-in and try again.",
  tool_call_rejected: "The model requested an unsupported tool call, so the run stopped.",
  tool_limit_exceeded: "The model exceeded the tool-call limit for one run.",
  tool_failed: "The aro_g1_probe tool failed or was denied.",
  response_timeout:
    "The model stopped producing a response. Try again, and check Copilot sign-in if this continues.",
};

export type HubDirectLmEvent =
  | { type: "hubRunStarted" | "hubRunTool"; runId: string }
  | { type: "hubRunText"; runId: string; text: string }
  | { type: "hubRunFinished"; runId: string; status: "completed" | "cancelled" }
  | { type: "hubRunFinished"; runId: string; status: "failed"; error: string }
  | { type: "hubRunRejected"; error: string };

export interface HubDirectLmRunnerDependencies {
  readonly getConfiguredModelId: () => unknown;
  readonly saveOutcome: (outcome: HubDirectLmOutcome) => PromiseLike<void>;
  readonly canSendRequest?: (
    model: vscode.LanguageModelChat,
  ) => boolean | undefined;
  readonly diagnostics?: AroDiagnostics;
}

type EmitHubDirectLmEvent = (event: HubDirectLmEvent) => void;

class HubDirectLmFailure extends Error {
  constructor(readonly code: HubDirectLmErrorCode) {
    super(code);
  }
}

class HubDirectLmTimeoutError extends Error {}

interface HubDirectLmActiveRun {
  readonly outcome: HubDirectLmOutcome;
  readonly cancellation: vscode.CancellationTokenSource;
  readonly emit: EmitHubDirectLmEvent;
  readonly instrumentation: HubDirectLmRunInstrumentation;
  settlement?: Promise<void>;
}

type HubDirectLmDiagnosticPhase =
  | "persistence"
  | "model_selection"
  | "tool_availability"
  | "send_request"
  | "stream_next"
  | "tool_validation"
  | "tool";

interface HubDirectLmRunInstrumentation {
  requestIndex: number;
  phase: HubDirectLmDiagnosticPhase;
  phaseStartedAtMs: number;
  partCount: number;
  failureLogged: boolean;
}

interface HubDirectLmDiagnosticTiming {
  readonly phase?: HubDirectLmDiagnosticPhase;
  readonly startedAtMs?: number;
  readonly requestIndex?: number;
  readonly partCount?: number;
  readonly toolCallCount?: number;
}

type HubDirectLmRunEnd =
  | { status: "completed" | "cancelled" }
  | { status: "failed"; errorCode: HubDirectLmErrorCode };

/** Runs one Hub-owned Language Model API conversation at a time. */
export class HubDirectLmRunner {
  // Retained through terminal persistence so direct callers share the Hub lease boundary.
  private activeRun: HubDirectLmActiveRun | undefined;

  constructor(private readonly dependencies: HubDirectLmRunnerDependencies) {}

  /**
   * Ends the active run as cancelled at once, without waiting for the provider or tool.
   * Their cancellation is cooperative, so whatever they return later is ignored.
   */
  stop(runId?: string): boolean {
    const run = this.activeRun;
    if (
      !run
      || run.settlement
      || (runId !== undefined && run.outcome.runId !== runId)
    ) return false;
    void this.finish(run, { status: "cancelled" });
    return true;
  }

  /** Must only be called in response to a user action. */
  async run(mission: string, emit: EmitHubDirectLmEvent): Promise<void> {
    if (this.activeRun) {
      emit({
        type: "hubRunRejected",
        error: "A run is already in progress. Wait for it to finish or stop it.",
      });
      return;
    }
    if (mission.trim().length === 0) {
      emit({ type: "hubRunRejected", error: "Enter a message before sending." });
      return;
    }

    const configured = this.dependencies.getConfiguredModelId();
    const run: HubDirectLmActiveRun = {
      outcome: {
        runId: `hub-${randomUUID()}`,
        status: "running",
        startedAt: new Date().toISOString(),
        modelVendor: ARO_MODEL_VENDOR,
        modelId: typeof configured === "string" ? configured : "",
        toolCallCount: 0,
      },
      cancellation: new vscode.CancellationTokenSource(),
      emit,
      instrumentation: {
        requestIndex: 0,
        phase: "persistence",
        phaseStartedAtMs: Date.now(),
        partCount: 0,
        failureLogged: false,
      },
    };
    // Claimed before the first await so that a second Send is rejected.
    this.activeRun = run;
    let end: HubDirectLmRunEnd = {
      status: "failed",
      errorCode: "request_failed",
    };
    try {
      emit({ type: "hubRunStarted", runId: run.outcome.runId });
      logHubDirectLmDiagnostic(
        run,
        this.dependencies.diagnostics,
        "hub_lm_persistence_start",
        { persistenceKind: "initial" },
      );
      await this.converse(mission, run);
      end = { status: "completed" };
    } catch (error) {
      if (!run.instrumentation.failureLogged) {
        logHubDirectLmFailure(
          run,
          this.dependencies.diagnostics,
          "hub_lm_phase_failed",
          error,
        );
      }
      end = { status: "failed", errorCode: classifyFailure(error) };
    } finally {
      // Stop may already have selected the terminal state. In that case finish
      // returns the same persistence settlement rather than changing the result.
      try {
        await this.finish(run, end);
      } finally {
        run.cancellation.dispose();
        if (this.activeRun === run) this.activeRun = undefined;
      }
    }
  }

  /** The only terminal transition. The first call for a run wins. */
  private finish(
    run: HubDirectLmActiveRun,
    end: HubDirectLmRunEnd,
  ): Promise<void> {
    if (run.settlement) return run.settlement;
    if (this.activeRun !== run) return Promise.resolve();
    run.cancellation.cancel();

    const { outcome, emit } = run;
    const { runId } = outcome;
    outcome.status = end.status;
    if (end.status === "failed") outcome.errorCode = end.errorCode;
    outcome.finishedAt = new Date().toISOString();
    // The first terminal transition owns the only persistence settlement.
    run.settlement = this.persistFinal(run);
    logAroDiagnostic(this.dependencies.diagnostics, "hub_run_finished", {
      runId,
      status: end.status,
      toolCallCount: outcome.toolCallCount,
      ...(outcome.errorCode ? { errorCode: outcome.errorCode } : {}),
    });
    emit(
      end.status === "failed"
        ? {
            type: "hubRunFinished",
            runId,
            status: end.status,
            error: FAILURE_MESSAGES[end.errorCode],
          }
        : { type: "hubRunFinished", runId, status: end.status },
    );
    return run.settlement;
  }

  private async persistFinal(run: HubDirectLmActiveRun): Promise<void> {
    const { outcome } = run;
    const startedAtMs = Date.now();
    const timing: HubDirectLmDiagnosticTiming = {
      phase: "persistence",
      startedAtMs,
    };
    logHubDirectLmDiagnostic(
      run,
      this.dependencies.diagnostics,
      "hub_lm_persistence_start",
      { persistenceKind: "terminal" },
      timing,
    );
    try {
      await this.dependencies.saveOutcome({ ...outcome });
      logHubDirectLmDiagnostic(
        run,
        this.dependencies.diagnostics,
        "hub_lm_persistence_resolved",
        { persistenceKind: "terminal" },
        timing,
      );
    } catch (error) {
      logHubDirectLmFailure(
        run,
        this.dependencies.diagnostics,
        "hub_lm_persistence_failed",
        error,
        { persistenceKind: "terminal" },
        timing,
      );
      logAroDiagnostic(this.dependencies.diagnostics, "hub_run_persist_failed", {
        runId: outcome.runId,
      });
    }
  }

  private async converse(mission: string, run: HubDirectLmActiveRun): Promise<void> {
    const { outcome, emit } = run;
    const { runId } = outcome;
    const { token } = run.cancellation;
    try {
      await untilCancelled(
        () => this.dependencies.saveOutcome({ ...outcome }),
        token,
        HUB_DIRECT_LM_STALL_TIMEOUT_MS,
      );
      logHubDirectLmDiagnostic(
        run,
        this.dependencies.diagnostics,
        "hub_lm_persistence_resolved",
        { persistenceKind: "initial" },
      );
    } catch (error) {
      run.instrumentation.failureLogged = true;
      logHubDirectLmFailure(
        run,
        this.dependencies.diagnostics,
        "hub_lm_persistence_failed",
        error,
        { persistenceKind: "initial" },
      );
      throw new HubDirectLmFailure("persistence_failed");
    }
    beginHubDirectLmPhase(run, "model_selection");
    logHubDirectLmDiagnostic(
      run,
      this.dependencies.diagnostics,
      "hub_lm_model_selection_start",
    );
    const model = await selectExactModel(
      outcome.modelId,
      token,
      HUB_DIRECT_LM_STALL_TIMEOUT_MS,
      run,
      this.dependencies.diagnostics,
    );
    beginHubDirectLmPhase(run, "tool_availability");
    const tool = vscode.lm.tools.find((candidate) => candidate.name === HUB_DIRECT_LM_TOOL_NAME);
    if (!tool) throw new HubDirectLmFailure("tool_unavailable");

    const messages = [vscode.LanguageModelChatMessage.User(mission)];
    // Bounded by the invocation limit: at most one request more than invocations.
    for (;;) {
      run.instrumentation.requestIndex += 1;
      run.instrumentation.partCount = 0;
      beginHubDirectLmPhase(run, "send_request");
      logHubDirectLmDiagnostic(
        run,
        this.dependencies.diagnostics,
        "hub_lm_send_request_start",
        { messageCount: messages.length },
      );
      logHubDirectLmModelAccessState(
        run,
        this.dependencies.diagnostics,
        this.dependencies.canSendRequest,
        model,
      );
      const response = await untilCancelled(
        () => model.sendRequest(
          messages,
          {
            justification: HUB_DIRECT_LM_JUSTIFICATION,
            tools: [{
              name: tool.name,
              description: tool.description,
              inputSchema: tool.inputSchema,
            }],
          },
          token,
        ),
        token,
        HUB_DIRECT_LM_STALL_TIMEOUT_MS,
      );
      logHubDirectLmDiagnostic(
        run,
        this.dependencies.diagnostics,
        "hub_lm_send_request_resolved",
        { messageCount: messages.length },
      );
      const textParts: vscode.LanguageModelTextPart[] = [];
      const toolCalls: vscode.LanguageModelToolCallPart[] = [];
      beginHubDirectLmPhase(run, "stream_next");
      logHubDirectLmDiagnostic(
        run,
        this.dependencies.diagnostics,
        "hub_lm_stream_next_start",
      );
      const iterator = response.stream[Symbol.asyncIterator]();
      try {
        for (;;) {
          const nextStartedAtMs = Date.now();
          const requestIndex = run.instrumentation.requestIndex;
          const partCount = run.instrumentation.partCount;
          const ordinal = partCount + 1;
          const toolCallCount = run.outcome.toolCallCount;
          const next = await untilCancelled(
            () => iterator.next(),
            token,
            HUB_DIRECT_LM_STALL_TIMEOUT_MS,
            {
              fulfilled: (lateNext) => {
                logHubDirectLmDiagnostic(
                  run,
                  this.dependencies.diagnostics,
                  "hub_lm_stream_next_late_fulfillment",
                  {
                    done: lateNext?.done === true,
                    partType: lateNext?.done === true
                      ? "none"
                      : hubDirectLmStreamPartType(lateNext?.value),
                    ordinal,
                  },
                  {
                    startedAtMs: nextStartedAtMs,
                    requestIndex,
                    partCount,
                    toolCallCount,
                  },
                );
              },
              rejected: (error) => {
                logHubDirectLmFailure(
                  run,
                  this.dependencies.diagnostics,
                  "hub_lm_stream_next_late_rejection",
                  error,
                  {},
                  {
                    startedAtMs: nextStartedAtMs,
                    requestIndex,
                    partCount,
                    toolCallCount,
                  },
                );
              },
            },
          );
          if (next.done) {
            logHubDirectLmDiagnostic(
              run,
              this.dependencies.diagnostics,
              "hub_lm_stream_done",
              {
                textPartCount: textParts.length,
                toolCallPartCount: toolCalls.length,
                otherPartCount:
                  run.instrumentation.partCount - textParts.length - toolCalls.length,
              },
            );
            break;
          }
          const part = next.value;
          run.instrumentation.partCount += 1;
          if (run.instrumentation.partCount === 1) {
            logHubDirectLmFirstPart(
              run,
              this.dependencies.diagnostics,
              part,
            );
          }
          if (part instanceof vscode.LanguageModelTextPart) {
            textParts.push(part);
            emit({ type: "hubRunText", runId, text: part.value });
          } else if (part instanceof vscode.LanguageModelToolCallPart) {
            toolCalls.push(part);
          }
        }
      } finally {
        closeIteratorSafely(iterator, run, this.dependencies.diagnostics);
      }
      if (toolCalls.length === 0) return;

      beginHubDirectLmPhase(run, "tool_validation");
      const [toolCall] = toolCalls;
      if (
        toolCalls.length !== 1
        || toolCall.name !== HUB_DIRECT_LM_TOOL_NAME
        || !isEmptyObject(toolCall.input)
      ) {
        throw new HubDirectLmFailure("tool_call_rejected");
      }
      if (outcome.toolCallCount >= HUB_DIRECT_LM_MAX_TOOL_INVOCATIONS) {
        throw new HubDirectLmFailure("tool_limit_exceeded");
      }

      outcome.toolCallCount += 1;
      emit({ type: "hubRunTool", runId });
      beginHubDirectLmPhase(run, "tool");
      logHubDirectLmDiagnostic(
        run,
        this.dependencies.diagnostics,
        "hub_lm_tool_start",
        { toolName: HUB_DIRECT_LM_TOOL_NAME },
      );
      let toolResult: vscode.LanguageModelToolResult;
      try {
        toolResult = await untilCancelled(
          () => vscode.lm.invokeTool(
            HUB_DIRECT_LM_TOOL_NAME,
            { toolInvocationToken: undefined, input: {} },
            token,
          ),
          token,
          HUB_DIRECT_LM_STALL_TIMEOUT_MS,
        );
        logHubDirectLmDiagnostic(
          run,
          this.dependencies.diagnostics,
          "hub_lm_tool_result",
          { toolName: HUB_DIRECT_LM_TOOL_NAME },
        );
      } catch (error) {
        run.instrumentation.failureLogged = true;
        logHubDirectLmFailure(
          run,
          this.dependencies.diagnostics,
          "hub_lm_tool_failed",
          error,
          { toolName: HUB_DIRECT_LM_TOOL_NAME },
        );
        throw new HubDirectLmFailure("tool_failed");
      }
      messages.push(
        vscode.LanguageModelChatMessage.Assistant([...textParts, toolCall]),
        vscode.LanguageModelChatMessage.User([
          new vscode.LanguageModelToolResultPart(toolCall.callId, toolResult.content),
        ]),
      );
    }
  }
}

function beginHubDirectLmPhase(
  run: HubDirectLmActiveRun,
  phase: HubDirectLmDiagnosticPhase,
): void {
  run.instrumentation.phase = phase;
  run.instrumentation.phaseStartedAtMs = Date.now();
  run.instrumentation.failureLogged = false;
}

function logHubDirectLmDiagnostic(
  run: HubDirectLmActiveRun,
  diagnostics: AroDiagnostics | undefined,
  event: string,
  details: Record<string, string | number | boolean> = {},
  timing: HubDirectLmDiagnosticTiming = {},
): void {
  try {
    const phase = timing.phase ?? run.instrumentation.phase;
    const startedAtMs =
      timing.startedAtMs ?? run.instrumentation.phaseStartedAtMs;
    logAroDiagnostic(diagnostics, event, {
      ...details,
      runId: run.outcome.runId,
      requestIndex: timing.requestIndex ?? run.instrumentation.requestIndex,
      phase,
      elapsedMs: Math.max(0, Date.now() - startedAtMs),
      partCount: timing.partCount ?? run.instrumentation.partCount,
      toolCallCount: timing.toolCallCount ?? run.outcome.toolCallCount,
    });
  } catch {
    // Diagnostic metadata must never affect the Language Model run.
  }
}

function logHubDirectLmFailure(
  run: HubDirectLmActiveRun,
  diagnostics: AroDiagnostics | undefined,
  event: string,
  error: unknown,
  details: Record<string, string | number | boolean> = {},
  timing: HubDirectLmDiagnosticTiming = {},
): void {
  try {
    const { classification, errorName } = describeHubDirectLmError(error);
    logHubDirectLmDiagnostic(
      run,
      diagnostics,
      event,
      {
        ...details,
        failedPhase: timing.phase ?? run.instrumentation.phase,
        classification,
        errorName,
      },
      timing,
    );
  } catch {
    // Diagnostic metadata must never affect the Language Model run.
  }
}

function logHubDirectLmFirstPart(
  run: HubDirectLmActiveRun,
  diagnostics: AroDiagnostics | undefined,
  part: unknown,
): void {
  try {
    const details: Record<string, string | number | boolean> = {
      ordinal: run.instrumentation.partCount,
      partType: hubDirectLmStreamPartType(part),
    };
    if (part instanceof vscode.LanguageModelTextPart) {
      details.textLength = part.value.length;
    }
    logHubDirectLmDiagnostic(
      run,
      diagnostics,
      "hub_lm_stream_first_part",
      details,
    );
  } catch {
    // Part diagnostics must never alter stream handling.
  }
}

type HubDirectLmStreamPartType = "none" | "other" | "text" | "tool_call";

function hubDirectLmStreamPartType(part: unknown): Exclude<
  HubDirectLmStreamPartType,
  "none"
> {
  if (part instanceof vscode.LanguageModelTextPart) return "text";
  if (part instanceof vscode.LanguageModelToolCallPart) return "tool_call";
  return "other";
}

function logHubDirectLmModelSelectionResolved(
  run: HubDirectLmActiveRun,
  diagnostics: AroDiagnostics | undefined,
  model: vscode.LanguageModelChat,
  matchCount: number,
): void {
  try {
    logHubDirectLmDiagnostic(
      run,
      diagnostics,
      "hub_lm_model_selection_resolved",
      {
        modelVendor: model.vendor,
        modelId: model.id,
        matchCount,
      },
    );
  } catch {
    // Resolved-model metadata must never alter model selection.
  }
}

function logHubDirectLmModelAccessState(
  run: HubDirectLmActiveRun,
  diagnostics: AroDiagnostics | undefined,
  canSendRequest: HubDirectLmRunnerDependencies["canSendRequest"],
  model: vscode.LanguageModelChat,
): void {
  try {
    let accessStatus: "allowed" | "denied" | "unknown" = "unknown";
    let checkErrorName: string | undefined;
    try {
      const canSend = canSendRequest?.(model);
      if (canSend === true) accessStatus = "allowed";
      else if (canSend === false) accessStatus = "denied";
    } catch (error) {
      checkErrorName = error instanceof Error
        ? sanitizeHubDirectLmErrorName(error.name)
        : "NonError";
    }
    logAroDiagnostic(diagnostics, "hub_lm_model_access_state", {
      runId: run.outcome.runId,
      accessStatus,
      modelVendor: model.vendor,
      modelId: model.id,
      ...(checkErrorName ? { checkErrorName } : {}),
    });
  } catch {
    // The access check and its diagnostics must never alter the request.
  }
}

function describeHubDirectLmError(error: unknown): {
  readonly classification: "timeout" | "cancelled" | "error";
  readonly errorName: string;
} {
  try {
    if (error instanceof HubDirectLmTimeoutError) {
      return {
        classification: "timeout",
        errorName: "HubDirectLmTimeoutError",
      };
    }
    if (error instanceof vscode.CancellationError) {
      return {
        classification: "cancelled",
        errorName: "CancellationError",
      };
    }
    return {
      classification: "error",
      errorName: error instanceof Error
        ? sanitizeHubDirectLmErrorName(error.name)
        : "NonError",
    };
  } catch {
    return { classification: "error", errorName: "Error" };
  }
}

function sanitizeHubDirectLmErrorName(name: string): string {
  const sanitized = name.replace(/[^A-Za-z0-9_.-]/g, "").slice(0, 64);
  return sanitized || "Error";
}

interface HubDirectLmLateSettlementObserver<T> {
  readonly fulfilled: (value: T) => void;
  readonly rejected: (error: unknown) => void;
}

/**
 * Starts an operation only while the run is live, and stops waiting for it on cancellation.
 * The handlers stay attached, so a late result is ignored and a late failure is consumed.
 */
function untilCancelled<T>(
  start: () => PromiseLike<T>,
  token: vscode.CancellationToken,
  timeoutMs?: number,
  lateSettlement?: HubDirectLmLateSettlementObserver<T>,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    if (token.isCancellationRequested) {
      reject(new vscode.CancellationError());
      return;
    }
    let settled = false;
    let timedOut = false;
    let subscription: vscode.Disposable | undefined;
    let timer: NodeJS.Timeout | undefined;
    const finish = (callback: () => void) => {
      if (settled) return;
      settled = true;
      subscription?.dispose();
      if (timer) clearTimeout(timer);
      callback();
    };
    subscription = token.onCancellationRequested(() => {
      finish(() => reject(new vscode.CancellationError()));
    });
    if (timeoutMs !== undefined) {
      timer = setTimeout(
        () => {
          if (settled) return;
          timedOut = true;
          finish(() => reject(new HubDirectLmTimeoutError()));
        },
        timeoutMs,
      );
      timer.unref?.();
    }
    try {
      Promise.resolve(start()).then(
        (value) => {
          if (settled) {
            if (timedOut) {
              try {
                lateSettlement?.fulfilled(value);
              } catch {
                // Late-settlement diagnostics never alter the original timeout.
              }
            }
            return;
          }
          finish(() => resolve(value));
        },
        (error) => {
          if (settled) {
            if (timedOut) {
              try {
                lateSettlement?.rejected(error);
              } catch {
                // Late-settlement diagnostics never alter the original timeout.
              }
            }
            return;
          }
          finish(() => reject(error));
        },
      );
    } catch (error) {
      finish(() => reject(error));
    }
  });
}

/** Not awaited: a stalled provider iterator must not hold up the run. */
function closeIteratorSafely(
  iterator: AsyncIterator<unknown>,
  run: HubDirectLmActiveRun,
  diagnostics: AroDiagnostics | undefined,
): void {
  let close: AsyncIterator<unknown>["return"];
  try {
    close = iterator.return;
  } catch {
    // Reading a missing return implementation is also best-effort.
    return;
  }
  if (!close) return;
  const startedAtMs = Date.now();
  const timing: HubDirectLmDiagnosticTiming = {
    phase: "stream_next",
    startedAtMs,
    requestIndex: run.instrumentation.requestIndex,
    partCount: run.instrumentation.partCount,
    toolCallCount: run.outcome.toolCallCount,
  };
  try {
    Promise.resolve(close.call(iterator)).then(
      (value) => {
        logHubDirectLmDiagnostic(
          run,
          diagnostics,
          "hub_lm_stream_iterator_return_fulfilled",
          {
            done: value?.done === true,
            partType: value?.done === true
              ? "none"
              : hubDirectLmStreamPartType(value?.value),
          },
          timing,
        );
      },
      (error) => {
        logHubDirectLmFailure(
          run,
          diagnostics,
          "hub_lm_stream_iterator_return_rejected",
          error,
          {},
          timing,
        );
      },
    ).catch(() => undefined);
  } catch (error) {
    logHubDirectLmFailure(
      run,
      diagnostics,
      "hub_lm_stream_iterator_return_rejected",
      error,
      {},
      timing,
    );
    // Closing is best-effort and never changes how the run ended.
  }
}

async function selectExactModel(
  modelId: string,
  token: vscode.CancellationToken,
  timeoutMs: number,
  run: HubDirectLmActiveRun,
  diagnostics: AroDiagnostics | undefined,
): Promise<vscode.LanguageModelChat> {
  if (!modelId) throw new HubDirectLmFailure("model_not_configured");
  let models: vscode.LanguageModelChat[];
  try {
    models = await untilCancelled(
      () => listAroCopilotChatModels(
        (selector) => vscode.lm.selectChatModels(selector),
        { vendor: ARO_MODEL_VENDOR, id: modelId },
      ),
      token,
      timeoutMs,
    );
  } catch (error) {
    run.instrumentation.failureLogged = true;
    logHubDirectLmFailure(
      run,
      diagnostics,
      "hub_lm_model_selection_failed",
      error,
    );
    throw new HubDirectLmFailure("model_selection_failed");
  }
  const matches = models.filter(
    (candidate) => candidate.vendor === ARO_MODEL_VENDOR && candidate.id === modelId,
  );
  if (matches.length !== 1) throw new HubDirectLmFailure("model_not_exact");
  logHubDirectLmModelSelectionResolved(run, diagnostics, matches[0], matches.length);
  return matches[0];
}

function isEmptyObject(value: unknown): boolean {
  return typeof value === "object"
    && value !== null
    && !Array.isArray(value)
    && Object.keys(value).length === 0;
}

function classifyFailure(error: unknown): HubDirectLmErrorCode {
  if (error instanceof HubDirectLmFailure) return error.code;
  if (error instanceof HubDirectLmTimeoutError) return "response_timeout";
  if (error instanceof vscode.LanguageModelError) {
    if (error.code === vscode.LanguageModelError.NoPermissions.name) return "no_permissions";
    if (error.code === vscode.LanguageModelError.NotFound.name) return "model_not_found";
    if (error.code === vscode.LanguageModelError.Blocked.name) return "blocked";
  }
  return "request_failed";
}
