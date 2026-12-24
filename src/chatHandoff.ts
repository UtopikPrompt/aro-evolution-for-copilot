import { AroDiagnostics, logAroDiagnostic } from "./aroDiagnostics";
import { AroReplyCredential, ARO_REPLY_MAX_CHARS } from "./types";

export const COPILOT_CHAT_OPEN_COMMAND = "workbench.action.chat.open";
export const ARO_EXECUTION_MODE_CONFIGURATION_SECTION = "aroEvolution";
export const ARO_EXECUTION_MODE_CONFIGURATION_KEY = "executionMode";

export type AroExecutionMode = "native" | "participantLm";

export type CommandExecutor = (
  command: string,
  ...args: unknown[]
) => Thenable<unknown>;

export type CopilotChatHandoffResult =
  | { ok: true }
  | { ok: false; error: string };

export function addressMissionToAro(mission: string, transportMetadata = ""): string {
  return `@aro ${mission}${transportMetadata}`;
}

export function addressMissionToNativeAro(
  mission: string,
  replyCredential?: AroReplyCredential,
): string {
  const prompt = [
    "Act as the Aro coordinator.",
    "Discover the repository declarations and route the mission to the narrowest available specialist.",
    "Use only tools needed for the mission.",
    "Do not claim completion; report a concise result and leave approval-gated file changes to the user.",
  ];
  if (replyCredential) {
    prompt.push(
      "",
      "Return the full reply to the Central Hub by calling aroReplyPoc exactly once.",
      `Use requestId "${replyCredential.requestId}" and replyToken "${replyCredential.replyToken}".`,
      `The text must be non-empty plain text and no more than ${ARO_REPLY_MAX_CHARS} UTF-16 code units; do not truncate it.`,
      "Do not include the reply token in user-visible text.",
    );
  }
  prompt.push("", mission.trim());
  return prompt.join("\n");
}

export function getAroExecutionMode(
  getConfigurationValue: (key: string) => unknown,
): AroExecutionMode {
  return getConfigurationValue(ARO_EXECUTION_MODE_CONFIGURATION_KEY) === "participantLm"
    ? "participantLm"
    : "native";
}

export async function handoffMissionToCopilotChat(
  mission: string,
  executeCommand: CommandExecutor,
  transportMetadata = "",
  diagnostics?: AroDiagnostics,
  executionMode: AroExecutionMode = "participantLm",
  replyCredential?: AroReplyCredential,
): Promise<void> {
  if (mission.trim().length === 0) {
    throw new Error("Enter a mission before sending it to Copilot Chat.");
  }

  const startedAt = Date.now();
  logAroDiagnostic(diagnostics, "handoff_command_started");
  try {
    if (executionMode === "native") {
      await executeCommand(COPILOT_CHAT_OPEN_COMMAND, {
        mode: "aro-evo",
        query: addressMissionToNativeAro(mission, replyCredential),
        isPartialQuery: false,
      });
    } else {
      await executeCommand(COPILOT_CHAT_OPEN_COMMAND, {
        mode: "agent",
        query: addressMissionToAro(mission, transportMetadata),
        isPartialQuery: false,
      });
    }
    logAroDiagnostic(diagnostics, "handoff_command_completed", {
      durationMs: Date.now() - startedAt,
    });
  } catch (error) {
    logAroDiagnostic(diagnostics, "handoff_command_failed", {
      durationMs: Date.now() - startedAt,
    });
    throw error;
  }
}

export async function requestCopilotChatHandoff(
  mission: string,
  executeCommand: CommandExecutor,
  transportMetadata = "",
  diagnostics?: AroDiagnostics,
  executionMode: AroExecutionMode = "participantLm",
  replyCredential?: AroReplyCredential,
): Promise<CopilotChatHandoffResult> {
  try {
    await handoffMissionToCopilotChat(
      mission,
      executeCommand,
      transportMetadata,
      diagnostics,
      executionMode,
      replyCredential,
    );
    return { ok: true };
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      error:
        `Handoff failed. Copilot Chat could not be opened${executionMode === "native" ? " for the Aro agent" : " for @aro"}. ${detail} ` +
        "Check that GitHub Copilot Chat is installed, enabled, and signed in, then try again.",
    };
  }
}
