import * as vscode from "vscode";
import { AroDiagnostics, logAroDiagnostic } from "./aroDiagnostics";
import {
  AroMirrorSession,
  AroRequestBridge,
  parseAroTransportMetadata,
  stripAroTransportMetadata,
} from "./aroMirrorBridge";
import { ARO_MODEL_VENDOR } from "./aroModelSelection";

export const ARO_CHAT_PARTICIPANT_ID = "aro-evolution.aro";
export const ARO_CHAT_PARTICIPANT_NAME = "aro";
/** Maximum time to wait for the model stream's first text chunk. */
export const ARO_MODEL_FIRST_TOKEN_TIMEOUT_MS = 15_000;
export const ARO_MODEL_FIRST_TOKEN_TIMEOUT_MESSAGE =
  "Aro's model stream stalled before returning text. Try again or select another model.";
const ARO_MODEL_EMPTY_STREAM_MESSAGE =
  "Aro's model stream ended without returning any text. Try again or select another model.";
const ARO_MODEL_NON_TEXT_STREAM_MESSAGE =
  "Aro's model returned a response with no text. Try again or select another model.";
const ARO_MODEL_PROVIDER_FAILURE_MESSAGE =
  "Aro's model response failed. Check that Copilot Chat is signed in and a usable model is selected, then try again.";
const ARO_MODEL_PART_DIAGNOSTIC_LIMIT = 20;

export interface RegisteredAroChatParticipant {
  readonly id: string;
  readonly handler: vscode.ChatRequestHandler;
  readonly participant: vscode.ChatParticipant;
}

export interface AroParticipantDependencies {
  readonly bridge: AroRequestBridge;
  readonly userMessage: typeof import("vscode").LanguageModelChatMessage.User;
  readonly assistantMessage: typeof import("vscode").LanguageModelChatMessage.Assistant;
  readonly diagnostics?: AroDiagnostics;
  readonly getConfiguredModelId?: () => unknown;
  readonly selectChatModels?: (
    selector?: vscode.LanguageModelChatSelector,
  ) => Thenable<vscode.LanguageModelChat[]>;
}

function sanitizedErrorName(error: unknown): string {
  if (!(error instanceof Error)) return "UnknownError";
  const supportedNames = new Set([
    "Error",
    "EvalError",
    "RangeError",
    "ReferenceError",
    "SyntaxError",
    "TypeError",
    "URIError",
    "AggregateError",
  ]);
  return supportedNames.has(error.name) ? error.name : "Error";
}

type StreamNextResult =
  | { type: "next"; result: IteratorResult<unknown> }
  | { type: "cancelled" }
  | { type: "timeout" };

function closeIteratorSafely(iterator: AsyncIterator<unknown>): void {
  try {
    const result = iterator.return?.();
    Promise.resolve(result).catch(() => undefined);
  } catch {
    // A stalled provider iterator must not keep the terminal response active.
  }
}

async function awaitStreamNext(
  iterator: AsyncIterator<unknown>,
  token: vscode.CancellationToken,
  timeoutMs: number | undefined,
  onLateRejection: (error: unknown) => void,
): Promise<StreamNextResult> {
  if (token.isCancellationRequested) return { type: "cancelled" };
  if (timeoutMs !== undefined && timeoutMs <= 0) return { type: "timeout" };

  return await new Promise<StreamNextResult>((resolve, reject) => {
    let settled = false;
    let lateRejectedAsTimeout = false;
    let timeout: NodeJS.Timeout | undefined;
    let cancellation: vscode.Disposable | undefined;
    const finish = (result: StreamNextResult): void => {
      if (settled) return;
      settled = true;
      if (timeout) clearTimeout(timeout);
      cancellation?.dispose();
      resolve(result);
    };

    if (timeoutMs !== undefined) {
      timeout = setTimeout(() => {
        lateRejectedAsTimeout = true;
        finish(token.isCancellationRequested ? { type: "cancelled" } : { type: "timeout" });
      }, timeoutMs);
      timeout.unref?.();
    }

    const onCancellationRequested = token.onCancellationRequested;
    if (typeof onCancellationRequested === "function") {
      cancellation = onCancellationRequested(() => finish({ type: "cancelled" }));
      if (settled) cancellation.dispose();
    }

    try {
      iterator.next().then(
        (result) => {
          finish(token.isCancellationRequested
            ? { type: "cancelled" }
            : { type: "next", result });
        },
        (error) => {
          if (!settled) {
            settled = true;
            if (timeout) clearTimeout(timeout);
            cancellation?.dispose();
            reject(error);
          } else if (lateRejectedAsTimeout && !token.isCancellationRequested) {
            onLateRejection(error);
          }
        },
      );
    } catch (error) {
      settled = true;
      if (timeout) clearTimeout(timeout);
      cancellation?.dispose();
      reject(error);
    }
  });
}

function publishModelFailure(
  response: vscode.ChatResponseStream,
  session: AroMirrorSession,
  message: string,
): { errorDetails: { message: string } } {
  session.fail(message);
  try {
    response.markdown(message);
  } catch {
    // The Hub and Chat terminal result remain actionable if rendering fails.
  }
  return { errorDetails: { message } };
}

function safeModelDiagnosticDetails(
  model: vscode.LanguageModelChat,
  keyPrefix = "model",
): Record<string, string> {
  const details: Record<string, string> = {};
  const candidates: Array<[string, unknown, number]> = [
    ["Id", model.id, 256],
    ["Vendor", model.vendor, 128],
    ["Name", model.name, 256],
    ["Family", model.family, 256],
    ["Version", model.version, 256],
  ];
  for (const [key, value, maximumLength] of candidates) {
    if (typeof value === "string" && value.length > 0 && value.length <= maximumLength) {
      details[`${keyPrefix}${key}`] = value;
    }
  }
  return details;
}

async function resolveAroChatModel(
  requestModel: vscode.LanguageModelChat,
  dependencies: AroParticipantDependencies,
): Promise<{
  model: vscode.LanguageModelChat;
  source: "override" | "request";
  configuredOverrideMatchedRequestModel: boolean;
}> {
  const configuredValue = dependencies.getConfiguredModelId?.();
  const configuredModelId = typeof configuredValue === "string"
    ? configuredValue.trim()
    : "";
  if (!configuredModelId) {
    if (!requestModel) {
      throw new Error(
        "No chat model is selected. Select a language model in Copilot Chat, then try again.",
      );
    }
    return {
      model: requestModel,
      source: "request",
      configuredOverrideMatchedRequestModel: false,
    };
  }
  if (
    requestModel
    && requestModel.vendor === ARO_MODEL_VENDOR
    && requestModel.id === configuredModelId
  ) {
    return {
      model: requestModel,
      source: "request",
      configuredOverrideMatchedRequestModel: true,
    };
  }
  if (typeof dependencies.selectChatModels !== "function") {
    throw new Error(
      `Aro is configured to use Copilot model "${configuredModelId}", but this VS Code session cannot select chat models. Clear aroEvolution.modelId or update VS Code, then try again.`,
    );
  }

  let models: vscode.LanguageModelChat[];
  try {
    models = await dependencies.selectChatModels({
      vendor: ARO_MODEL_VENDOR,
      id: configuredModelId,
    });
  } catch {
    throw new Error(
      `Aro could not select Copilot model "${configuredModelId}". Check Copilot Chat sign-in, then run Aro Evolution: Select Chat Model to update the override.`,
    );
  }
  const model = models.find((candidate) => (
    candidate.id === configuredModelId && candidate.vendor === ARO_MODEL_VENDOR
  ));
  if (!model) {
    throw new Error(
      `Aro's configured Copilot model "${configuredModelId}" is not available. Run Aro Evolution: Select Chat Model to choose an available model.`,
    );
  }
  return {
    model,
    source: "override",
    configuredOverrideMatchedRequestModel: false,
  };
}

export function registerAroChatParticipant(
  createParticipant: (
    id: string,
    handler: vscode.ChatRequestHandler,
  ) => vscode.ChatParticipant,
  dependencies: AroParticipantDependencies,
): RegisteredAroChatParticipant {
  const handler = createAroChatRequestHandler(dependencies);
  return {
    id: ARO_CHAT_PARTICIPANT_ID,
    handler,
    participant: createParticipant(
      ARO_CHAT_PARTICIPANT_ID,
      handler,
    ),
  };
}

export function convertAroChatHistory(
  history: vscode.ChatContext["history"],
  dependencies: Pick<AroParticipantDependencies, "userMessage" | "assistantMessage">,
): vscode.LanguageModelChatMessage[] {
  const messages: vscode.LanguageModelChatMessage[] = [];
  for (const turn of history) {
    if ("prompt" in turn) {
      messages.push(dependencies.userMessage(stripAroTransportMetadata(turn.prompt)));
      continue;
    }
    const text = turn.response
      .flatMap((part) => {
        const value = (part as { value?: unknown }).value;
        if (typeof value === "string") return [value];
        if (typeof value === "object" && value !== null && "value" in value) {
          const markdown = (value as { value?: unknown }).value;
          return typeof markdown === "string" ? [markdown] : [];
        }
        return [];
      })
      .join("");
    if (text) messages.push(dependencies.assistantMessage(text));
  }
  return messages;
}

export function createAroChatRequestHandler(
  dependencies: AroParticipantDependencies,
): vscode.ChatRequestHandler {
  return async (request, context, response, token) => {
    logAroDiagnostic(dependencies.diagnostics, "participant_entered");
    const metadata = parseAroTransportMetadata(request.prompt);
    if (!metadata) {
      logAroDiagnostic(dependencies.diagnostics, "marker_missing");
      return;
    }
    logAroDiagnostic(dependencies.diagnostics, "marker_parsed", {
      requestId: metadata.requestId,
    });
    const session = dependencies.bridge.claim(metadata.requestId);
    if (!session) {
      logAroDiagnostic(dependencies.diagnostics, "bridge_claim_rejected", {
        requestId: metadata.requestId,
      });
      return;
    }
    logAroDiagnostic(dependencies.diagnostics, "bridge_claim_succeeded", {
      requestId: metadata.requestId,
    });

    let sendStartedAt: number | undefined;
    let chunkCount = 0;
    let rawPartCount = 0;
    let iterator: AsyncIterator<unknown> | undefined;
    try {
      if (token.isCancellationRequested) {
        logAroDiagnostic(dependencies.diagnostics, "model_stream_cancelled", {
          requestId: metadata.requestId,
          elapsedMs: 0,
          chunkCount,
        });
        session.cancel();
        return;
      }
      let selectedModel: vscode.LanguageModelChat;
      let modelSource: "override" | "request";
      let configuredOverrideMatchedRequestModel: boolean;
      try {
        ({
          model: selectedModel,
          source: modelSource,
          configuredOverrideMatchedRequestModel,
        } = await resolveAroChatModel(request.model, dependencies));
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        logAroDiagnostic(dependencies.diagnostics, "model_selection_failed");
        session.fail(message);
        try {
          response.markdown(message);
        } catch {
          // The Hub and Chat terminal result remain actionable if rendering fails.
        }
        return { errorDetails: { message } };
      }

      const prompt = stripAroTransportMetadata(request.prompt);
      const messages = [
        ...convertAroChatHistory(context.history, dependencies),
        dependencies.userMessage(prompt),
      ];
      sendStartedAt = Date.now();
      logAroDiagnostic(dependencies.diagnostics, "model_send_request_before", {
        requestId: metadata.requestId,
        status: "started",
        modelSource,
        configuredOverrideMatchedRequestModel,
        ...safeModelDiagnosticDetails(selectedModel),
        ...safeModelDiagnosticDetails(request.model, "requestModel"),
        requestModelSameObjectAsSelectedModel: request.model === selectedModel,
      });
      let modelResponse: vscode.LanguageModelChatResponse;
      try {
        modelResponse = await selectedModel.sendRequest(messages, undefined, token);
        logAroDiagnostic(dependencies.diagnostics, "model_send_request_after", {
          requestId: metadata.requestId,
          durationMs: Date.now() - sendStartedAt,
          status: "succeeded",
        });
      } catch (error) {
        logAroDiagnostic(dependencies.diagnostics, "model_send_request_after", {
          requestId: metadata.requestId,
          durationMs: Date.now() - sendStartedAt,
          status: "failed",
        });
        throw error;
      }

      iterator = modelResponse.stream[Symbol.asyncIterator]();
      const firstTextDeadline = Date.now() + ARO_MODEL_FIRST_TOKEN_TIMEOUT_MS;
      while (true) {
        let next: StreamNextResult;
        try {
          next = await awaitStreamNext(
            iterator,
            token,
            chunkCount === 0
              ? Math.max(0, firstTextDeadline - Date.now())
              : undefined,
            (error) => {
              logAroDiagnostic(dependencies.diagnostics, "model_stream_late_rejection", {
                requestId: metadata.requestId,
                elapsedMs: Date.now() - sendStartedAt!,
                chunkCount,
                errorName: sanitizedErrorName(error),
              });
            },
          );
        } catch (error) {
          throw error;
        }

        if (next.type === "cancelled") {
          logAroDiagnostic(dependencies.diagnostics, "model_stream_cancelled", {
            requestId: metadata.requestId,
            elapsedMs: Date.now() - sendStartedAt,
            chunkCount,
          });
          session.cancel();
          return;
        }

        if (next.type === "timeout") {
          if (token.isCancellationRequested) {
            logAroDiagnostic(dependencies.diagnostics, "model_stream_cancelled", {
              requestId: metadata.requestId,
              elapsedMs: Date.now() - sendStartedAt,
              chunkCount,
            });
            session.cancel();
            return;
          }
          logAroDiagnostic(dependencies.diagnostics, "model_stream_stalled", {
            requestId: metadata.requestId,
            elapsedMs: Date.now() - sendStartedAt,
            chunkCount,
            rawPartCount,
            ...safeModelDiagnosticDetails(selectedModel),
          });
          return publishModelFailure(
            response,
            session,
            ARO_MODEL_FIRST_TOKEN_TIMEOUT_MESSAGE,
          );
        }

        if (next.result.done) {
          if (chunkCount === 0) {
            const nonTextOnly = rawPartCount > 0;
            logAroDiagnostic(
              dependencies.diagnostics,
              nonTextOnly ? "model_stream_non_text_only" : "model_stream_ended_empty",
              {
                requestId: metadata.requestId,
                elapsedMs: Date.now() - sendStartedAt,
                chunkCount,
                rawPartCount,
                ...safeModelDiagnosticDetails(selectedModel),
              },
            );
            return publishModelFailure(
              response,
              session,
              nonTextOnly
                ? ARO_MODEL_NON_TEXT_STREAM_MESSAGE
                : ARO_MODEL_EMPTY_STREAM_MESSAGE,
            );
          }
          break;
        }

        rawPartCount += 1;
        const part = next.result.value;
        const isTextPart = part instanceof vscode.LanguageModelTextPart;
        if (rawPartCount <= ARO_MODEL_PART_DIAGNOSTIC_LIMIT) {
          logAroDiagnostic(dependencies.diagnostics, "model_stream_part", {
            requestId: metadata.requestId,
            elapsedMs: Date.now() - sendStartedAt,
            partClassification: isTextPart ? "text" : "non_text",
            rawPartCount,
            chunkCount,
          });
        }
        if (!isTextPart) continue;
        const text = part.value;
        chunkCount += 1;
        if (chunkCount === 1) {
          logAroDiagnostic(dependencies.diagnostics, "model_stream_first_chunk", {
            requestId: metadata.requestId,
            elapsedMs: Date.now() - sendStartedAt,
            chunkCount,
          });
        }
        response.markdown(text);
        session.chunk(text);
      }

      if (token.isCancellationRequested) {
        logAroDiagnostic(dependencies.diagnostics, "model_stream_cancelled", {
          requestId: metadata.requestId,
          elapsedMs: Date.now() - sendStartedAt,
          chunkCount,
        });
        session.cancel();
      } else {
        logAroDiagnostic(dependencies.diagnostics, "model_stream_completed", {
          requestId: metadata.requestId,
          elapsedMs: Date.now() - sendStartedAt,
          chunkCount,
          rawPartCount,
        });
        session.complete();
      }
    } catch (error) {
      if (typeof sendStartedAt !== "undefined") {
        const streamTerminalEvent = token.isCancellationRequested
          ? "model_stream_cancelled"
          : "model_stream_failed";
        logAroDiagnostic(dependencies.diagnostics, streamTerminalEvent, {
          requestId: metadata.requestId,
          elapsedMs: Date.now() - sendStartedAt,
          chunkCount,
          ...(streamTerminalEvent === "model_stream_failed"
            ? {
                errorName: sanitizedErrorName(error),
                failurePhase: "provider_stream",
                rawPartCount,
              }
            : {}),
        });
      }
      if (token.isCancellationRequested) {
        session.cancel();
      } else {
        return publishModelFailure(
          response,
          session,
          ARO_MODEL_PROVIDER_FAILURE_MESSAGE,
        );
      }
    } finally {
      if (iterator) closeIteratorSafely(iterator);
    }
  };
}
