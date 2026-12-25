import { randomUUID } from "crypto";
import * as vscode from "vscode";
import { AroDiagnostics, logAroDiagnostic } from "./aroDiagnostics";
import {
  ARO_MODEL_CONFIGURATION_SECTION,
  ARO_MODEL_ID_CONFIGURATION_KEY,
  ARO_MODEL_VENDOR,
} from "./aroModelSelection";

export const ARO_MODEL_PROBE_COMMAND = "aroEvolution.probeSelectedModel";
export const ARO_MODEL_PROBE_TIMEOUT_MS = 15_000;
export const ARO_MODEL_PROBE_FIRST_PART_TIMEOUT_MS = 60_000;

export type AroModelProbeStatus =
  | "first_chunk"
  | "no_model_configured"
  | "selection_unavailable"
  | "selection_timeout"
  | "selection_failed"
  | "model_not_available"
  | "send_request_timeout"
  | "send_request_failed"
  | "first_chunk_timeout"
  | "stream_failed"
  | "stream_non_text_only"
  | "stream_ended";

export interface AroModelProbeResult {
  readonly status: AroModelProbeStatus;
  readonly message: string;
  readonly modelId: string;
  readonly modelVendor: string;
  readonly selectCount?: number;
  readonly sendRequestMs?: number;
  readonly firstChunkPresenceMs?: number;
  readonly firstChunkLength?: number;
  readonly firstChunkType?: string;
  readonly rawPartCount?: number;
}

interface ProbeCancellationTokenSource {
  readonly token: vscode.CancellationToken;
  cancel(): void;
  dispose(): void;
}

export interface AroModelProbeDependencies {
  readonly getConfiguredModelId: () => unknown;
  readonly selectChatModels?: (
    selector?: vscode.LanguageModelChatSelector,
  ) => Thenable<vscode.LanguageModelChat[]>;
  readonly userMessage: typeof vscode.LanguageModelChatMessage.User;
  readonly createCancellationTokenSource: () => ProbeCancellationTokenSource;
  readonly canSendRequest?: (
    model: vscode.LanguageModelChat,
  ) => boolean | undefined;
  readonly diagnostics?: AroDiagnostics;
}

export function probeConfiguredAroModel(
  diagnostics?: AroDiagnostics,
  canSendRequest?: (
    model: vscode.LanguageModelChat,
  ) => boolean | undefined,
): Promise<AroModelProbeResult> {
  return probeAroSelectedModel({
    getConfiguredModelId: () =>
      vscode.workspace.getConfiguration(ARO_MODEL_CONFIGURATION_SECTION)
        .get<string>(ARO_MODEL_ID_CONFIGURATION_KEY, ""),
    selectChatModels: typeof vscode.lm?.selectChatModels === "function"
      ? (selector) => vscode.lm.selectChatModels(selector)
      : undefined,
    userMessage: vscode.LanguageModelChatMessage.User,
    createCancellationTokenSource: () => new vscode.CancellationTokenSource(),
    canSendRequest,
    diagnostics,
  });
}

class ProbeTimeoutError extends Error {}

async function bounded<T>(operation: PromiseLike<T>, timeoutMs: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new ProbeTimeoutError()), timeoutMs);
    timer.unref?.();
  });
  try {
    return await Promise.race([Promise.resolve(operation), timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function closeIterator(
  iterator: AsyncIterator<unknown> | undefined,
): Promise<void> {
  if (!iterator || typeof iterator.return !== "function") return;
  try {
    await bounded(Promise.resolve(iterator.return()), 1_000);
  } catch {
    // Cancellation is already requested; an uncooperative provider must not block the command.
  }
}

function safeErrorName(error: unknown): string {
  return error instanceof Error && /^[A-Za-z][A-Za-z0-9]*Error$/.test(error.name)
    ? error.name
    : "Error";
}

function diagnosticResult(
  result: AroModelProbeResult,
  runId: string,
  errorName?: string,
): Record<string, string | number | boolean> {
  const details: Record<string, string | number | boolean> = {
    runId,
    status: result.status,
    responseView: "stream",
    modelId: result.modelId,
    modelVendor: result.modelVendor,
  };
  if (typeof result.selectCount === "number") details.selectCount = result.selectCount;
  if (typeof result.sendRequestMs === "number") details.sendRequestMs = result.sendRequestMs;
  if (typeof result.firstChunkPresenceMs === "number") {
    details.firstChunkPresenceMs = result.firstChunkPresenceMs;
  }
  if (typeof result.firstChunkLength === "number") {
    details.firstChunkLength = result.firstChunkLength;
  }
  if (typeof result.firstChunkType === "string") {
    details.firstChunkType = result.firstChunkType;
  }
  if (typeof result.rawPartCount === "number") details.rawPartCount = result.rawPartCount;
  if (errorName) details.errorName = errorName;
  return details;
}

export async function probeAroSelectedModel(
  dependencies: AroModelProbeDependencies,
): Promise<AroModelProbeResult> {
  const timeoutMs = ARO_MODEL_PROBE_TIMEOUT_MS;
  const runId = `probe-${randomUUID()}`;
  const configured = dependencies.getConfiguredModelId();
  const modelId = typeof configured === "string" ? configured.trim() : "";
  const finish = (result: AroModelProbeResult, errorName?: string): AroModelProbeResult => {
    logAroDiagnostic(
      dependencies.diagnostics,
      "selected_model_probe_result",
      diagnosticResult(result, runId, errorName),
    );
    return result;
  };

  if (!modelId) {
    return finish({
      status: "no_model_configured",
      message:
        "No specific Copilot model is configured. Run Aro Evolution: Select Copilot Model and choose a specific model before probing.",
      modelId,
      modelVendor: ARO_MODEL_VENDOR,
    });
  }
  if (typeof dependencies.selectChatModels !== "function") {
    return finish({
      status: "selection_unavailable",
      message:
        "The Copilot Chat model-selection API is unavailable in this Extension Development Host.",
      modelId,
      modelVendor: ARO_MODEL_VENDOR,
    });
  }

  let models: vscode.LanguageModelChat[];
  try {
    models = await bounded(
      dependencies.selectChatModels({
        vendor: ARO_MODEL_VENDOR,
        id: modelId,
      }),
      timeoutMs,
    );
  } catch (error) {
    const status = error instanceof ProbeTimeoutError
      ? "selection_timeout"
      : "selection_failed";
    return finish({
      status,
      message: status === "selection_timeout"
        ? `Copilot model selection did not complete within ${timeoutMs} ms.`
        : "Copilot model selection failed. Check Copilot sign-in and extension availability.",
      modelId,
      modelVendor: ARO_MODEL_VENDOR,
    }, safeErrorName(error));
  }

  const selectCount = models.length;
  const model = models.find((candidate) => (
    candidate.vendor === ARO_MODEL_VENDOR && candidate.id === modelId
  ));
  if (!model) {
    return finish({
      status: "model_not_available",
      message:
        `Configured Copilot model "${modelId}" was not returned by the exact selector. ` +
        "Run Aro Evolution: Select Copilot Model and choose a specific model.",
      modelId,
      modelVendor: ARO_MODEL_VENDOR,
      selectCount,
    });
  }

  const cancellation = dependencies.createCancellationTokenSource();
  let iterator: AsyncIterator<unknown> | undefined;
  try {
    logSelectedModelAccessState(
      dependencies.diagnostics,
      dependencies.canSendRequest,
      model,
      runId,
    );
    const sendStartedAt = Date.now();
    let response: vscode.LanguageModelChatResponse;
    try {
      response = await bounded(
        model.sendRequest(
          [dependencies.userMessage("Reply with OK.")],
          undefined,
          cancellation.token,
        ),
        timeoutMs,
      );
    } catch (error) {
      const status = error instanceof ProbeTimeoutError
        ? "send_request_timeout"
        : "send_request_failed";
      return finish({
        status,
        message: status === "send_request_timeout"
          ? `Copilot sendRequest did not resolve within ${timeoutMs} ms.`
          : "Copilot sendRequest failed before a response stream was available.",
        modelId,
        modelVendor: ARO_MODEL_VENDOR,
        selectCount,
        sendRequestMs: Date.now() - sendStartedAt,
      }, safeErrorName(error));
    }
    const sendRequestMs = Date.now() - sendStartedAt;

    const firstPartStartedAt = Date.now();
    const firstPartDeadline =
      firstPartStartedAt + ARO_MODEL_PROBE_FIRST_PART_TIMEOUT_MS;
    let rawPartCount = 0;
    try {
      iterator = response.stream[Symbol.asyncIterator]();
      while (true) {
        if (Date.now() >= firstPartDeadline) throw new ProbeTimeoutError();
        let timedOut = false;
        const nextOperation = iterator.next().catch((error) => {
          if (timedOut) {
            logAroDiagnostic(
              dependencies.diagnostics,
              "selected_model_probe_late_rejection",
              {
                runId,
                phase: "first_part",
                responseView: "stream",
                errorName: safeErrorName(error),
              },
            );
          }
          throw error;
        });
        let next: IteratorResult<unknown>;
        try {
          next = await bounded(
            nextOperation,
            firstPartDeadline - Date.now(),
          );
        } catch (error) {
          if (error instanceof ProbeTimeoutError) timedOut = true;
          throw error;
        }
        const firstChunkPresenceMs = Date.now() - firstPartStartedAt;
        if (next.done) {
          const status = rawPartCount > 0 ? "stream_non_text_only" : "stream_ended";
          return finish({
            status,
            message: rawPartCount > 0
              ? "Copilot response stream returned non-text parts without any text part."
              : "Copilot response stream ended without any parts.",
            modelId,
            modelVendor: ARO_MODEL_VENDOR,
            selectCount,
            sendRequestMs,
            firstChunkPresenceMs,
            rawPartCount,
          });
        }
        rawPartCount += 1;
        const firstPart = next.value;
        if (rawPartCount === 1) {
          logAroDiagnostic(
            dependencies.diagnostics,
            "selected_model_probe_first_part",
            {
              runId,
              responseView: "stream",
              partCategory: probeStreamPartCategory(firstPart),
              ordinal: rawPartCount,
              elapsedMs: firstChunkPresenceMs,
            },
          );
        }
        if (!(firstPart instanceof vscode.LanguageModelTextPart)) continue;
        return finish({
          status: "first_chunk",
          message:
            `Copilot model "${modelId}" returned a first text part in ` +
            `${firstChunkPresenceMs} ms after sendRequest resolved.`,
          modelId,
          modelVendor: model.vendor,
          selectCount,
          sendRequestMs,
          firstChunkPresenceMs,
          firstChunkLength: firstPart.value.length,
          firstChunkType: typeof firstPart.value,
          rawPartCount,
        });
      }
    } catch (error) {
      const status = error instanceof ProbeTimeoutError
        ? "first_chunk_timeout"
        : "stream_failed";
      return finish({
        status,
        message: status === "first_chunk_timeout"
          ? "Copilot response stream did not return a first text part within " +
            `${ARO_MODEL_PROBE_FIRST_PART_TIMEOUT_MS} ms.`
          : "Copilot response stream failed while observing mixed response parts " +
            "before a first text part was available.",
        modelId,
        modelVendor: ARO_MODEL_VENDOR,
        selectCount,
        sendRequestMs,
        firstChunkPresenceMs: Date.now() - firstPartStartedAt,
        rawPartCount,
      }, safeErrorName(error));
    }
  } finally {
    cancellation.cancel();
    await closeIterator(iterator);
    cancellation.dispose();
  }
}

type ProbeStreamPartCategory = "text" | "tool_call" | "other";

function probeStreamPartCategory(part: unknown): ProbeStreamPartCategory {
  if (part instanceof vscode.LanguageModelTextPart) return "text";
  if (part instanceof vscode.LanguageModelToolCallPart) return "tool_call";
  return "other";
}

function logSelectedModelAccessState(
  diagnostics: AroDiagnostics | undefined,
  canSendRequest: AroModelProbeDependencies["canSendRequest"],
  model: vscode.LanguageModelChat,
  runId: string,
): void {
  try {
    let accessStatus: "allowed" | "denied" | "unknown" = "unknown";
    let checkErrorName: string | undefined;
    try {
      const canSend = canSendRequest?.(model);
      if (canSend === true) accessStatus = "allowed";
      else if (canSend === false) accessStatus = "denied";
    } catch (error) {
      checkErrorName = safeErrorName(error);
    }
    logAroDiagnostic(diagnostics, "selected_model_probe_model_access_state", {
      runId,
      accessStatus,
      modelVendor: model.vendor,
      modelId: model.id,
      ...(checkErrorName ? { checkErrorName } : {}),
    });
  } catch {
    // The access check and its diagnostics must never alter the probe.
  }
}
