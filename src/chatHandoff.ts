export const COPILOT_CHAT_OPEN_COMMAND = "workbench.action.chat.open";

export type CommandExecutor = (
  command: string,
  ...args: unknown[]
) => Thenable<unknown>;

export type CopilotChatHandoffResult =
  | { ok: true }
  | { ok: false; error: string };

export async function handoffMissionToCopilotChat(
  mission: string,
  executeCommand: CommandExecutor,
): Promise<void> {
  if (mission.trim().length === 0) {
    throw new Error("Enter a mission before sending it to Copilot Chat.");
  }

  await executeCommand(COPILOT_CHAT_OPEN_COMMAND, {
    mode: "agent",
    query: mission,
    // Open and prefill Agent Chat without auto-submitting.
    isPartialQuery: true,
  });
}

export async function requestCopilotChatHandoff(
  mission: string,
  executeCommand: CommandExecutor,
): Promise<CopilotChatHandoffResult> {
  try {
    await handoffMissionToCopilotChat(mission, executeCommand);
    return { ok: true };
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      error:
        `Handoff failed. Copilot Chat could not be opened. ${detail} ` +
        "Check that GitHub Copilot Chat is installed, enabled, and signed in, then try again.",
    };
  }
}
