import { AroDiagnostics, logAroDiagnostic } from "./aroDiagnostics";

export const COPILOT_CHAT_OPEN_COMMAND = "workbench.action.chat.open";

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

export async function handoffMissionToCopilotChat(
  mission: string,
  executeCommand: CommandExecutor,
  transportMetadata = "",
  diagnostics?: AroDiagnostics,
): Promise<void> {
  if (mission.trim().length === 0) {
    throw new Error("Enter a mission before sending it to Copilot Chat.");
  }

  const startedAt = Date.now();
  logAroDiagnostic(diagnostics, "handoff_command_started");
  try {
    await executeCommand(COPILOT_CHAT_OPEN_COMMAND, {
      mode: "agent",
      query: addressMissionToAro(mission, transportMetadata),
      isPartialQuery: false,
    });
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
): Promise<CopilotChatHandoffResult> {
  try {
    await handoffMissionToCopilotChat(
      mission,
      executeCommand,
      transportMetadata,
      diagnostics,
    );
    return { ok: true };
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      error:
        `Handoff failed. Copilot Chat could not be opened for @aro. ${detail} ` +
        "Check that GitHub Copilot Chat is installed, enabled, and signed in, then try again.",
    };
  }
}
