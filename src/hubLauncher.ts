export const ARO_EVOLUTION_OPEN_COMMAND = "aroEvolution.open";

export type HubCommandExecutor = (command: string) => unknown;

export async function handleHubLauncherMessage(
  message: unknown,
  executeCommand: HubCommandExecutor,
): Promise<boolean> {
  if (
    typeof message !== "object"
    || message === null
    || !("type" in message)
    || message.type !== "openHub"
  ) {
    return false;
  }

  await executeCommand(ARO_EVOLUTION_OPEN_COMMAND);
  return true;
}
