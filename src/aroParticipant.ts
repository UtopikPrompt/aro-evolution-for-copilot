import type * as vscode from "vscode";
import { AroDiagnostics, logAroDiagnostic } from "./aroDiagnostics";
import {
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
  "Aro model did not return a response within 15s. Try again or select another model.";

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
  | { type: "next"; result: IteratorResult<string> }
  | { type: "cancelled" }
  | { type: "timeout" };

function closeIteratorSafely(iterator: AsyncIterator<string>): void {
  try {
    const result = iterator.return?.();
    Promise.resolve(result).catch(() => undefined);
  } catch {
    // A stalled provider iterator must not keep the terminal response active.
  }
}

async function awaitStreamNext(
  iterator: AsyncIterator<string>,
  token: vscode.CancellationToken,
  waitForFirstToken: boolean,
): Promise<StreamNextResult> {
  if (token.isCancellationRequested) return { type: "cancelled" };

  return await new Promise<StreamNextResult>((resolve, reject) => {
    let settled = false;
    let timeout: NodeJS.Timeout | undefined;
    let cancellation: vscode.Disposable | undefined;
    const finish = (result: StreamNextResult): void => {
      if (settled) return;
      settled = true;
      if (timeout) clearTimeout(timeout);
      cancellation?.dispose();
      resolve(result);
    };

    if (waitForFirstToken) {
      timeout = setTimeout(() => {
        finish(token.isCancellationRequested ? { type: "cancelled" } : { type: "timeout" });
      }, ARO_MODEL_FIRST_TOKEN_TIMEOUT_MS);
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

function safeModelDiagnosticDetails(
  model: vscode.LanguageModelChat,
): Record<string, string> {
  const details: Record<string, string> = {};
  const candidates: Array<[string, unknown, number]> = [
    ["modelId", model.id, 256],
    ["modelVendor", model.vendor, 128],
    ["modelName", model.name, 256],
    ["modelFamily", model.family, 256],
    ["modelVersion", model.version, 256],
  ];
  for (const [key, value, maximumLength] of candidates) {
    if (typeof value === "string" && value.length > 0 && value.length <= maximumLength) {
      details[key] = value;
    }
  }
  return details;
}

async function resolveAroChatModel(
  requestModel: vscode.LanguageModelChat,
  dependencies: AroParticipantDependencies,
): Promise<{ model: vscode.LanguageModelChat; source: "override" | "request" }> {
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
    return { model: requestModel, source: "request" };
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
  return { model, source: "override" };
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
    let iterator: AsyncIterator<string> | undefined;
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
      try {
        ({ model: selectedModel, source: modelSource } =
          await resolveAroChatModel(request.model, dependencies));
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
        ...safeModelDiagnosticDetails(selectedModel),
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

      iterator = modelResponse.text[Symbol.asyncIterator]();
      let waitingForFirstChunk = true;
      while (true) {
        let next: StreamNextResult;
        try {
          next = await awaitStreamNext(
            iterator,
            token,
            waitingForFirstChunk,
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
          logAroDiagnostic(dependencies.diagnostics, "model_stream_timeout", {
            requestId: metadata.requestId,
            elapsedMs: Date.now() - sendStartedAt,
            chunks: 0,
            ...safeModelDiagnosticDetails(selectedModel),
          });
          session.fail(ARO_MODEL_FIRST_TOKEN_TIMEOUT_MESSAGE);
          try {
            response.markdown(ARO_MODEL_FIRST_TOKEN_TIMEOUT_MESSAGE);
          } catch {
            // The terminal Hub and Chat result still expose the actionable failure.
          }
          return {
            errorDetails: { message: ARO_MODEL_FIRST_TOKEN_TIMEOUT_MESSAGE },
          };
        }

        if (next.result.done) break;
        waitingForFirstChunk = false;
        const text = next.result.value;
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
            ? { errorName: sanitizedErrorName(error) }
            : {}),
        });
      }
      const detail = error instanceof Error ? error.message : String(error);
      if (token.isCancellationRequested) {
        session.cancel();
      } else {
        const message =
          `Aro's model response failed. ${detail} Check that Copilot Chat is signed in ` +
          "and a usable model is selected, then try again.";
        session.fail(message);
        return { errorDetails: { message } };
      }
    } finally {
      if (iterator) closeIteratorSafely(iterator);
    }
  };
}
