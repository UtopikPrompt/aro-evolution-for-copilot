import * as vscode from "vscode";
import { discoverWorkspace } from "./discovery";
import { ARO_EVOLUTION_OPEN_COMMAND } from "./hubLauncher";
import { rollbackMutation, selectVerifiedMutationForRollback } from "./snapshot";
import { DurableState } from "./state";
import { AroEvolutionPanel, AroEvolutionSidebarProvider } from "./webview";

export function activate(context: vscode.ExtensionContext): void {
  const state = new DurableState(context.workspaceState);
  const statusBarItem = vscode.window.createStatusBarItem(
    vscode.StatusBarAlignment.Right,
    100,
  );
  statusBarItem.text = "Aro Evolution";
  statusBarItem.tooltip = "Open Aro Evolution";
  statusBarItem.command = ARO_EVOLUTION_OPEN_COMMAND;
  statusBarItem.show();

  context.subscriptions.push(
    statusBarItem,
    vscode.window.registerWebviewViewProvider(
      "aroEvolutionSidebar",
      new AroEvolutionSidebarProvider(context.extensionUri, state),
      { webviewOptions: { retainContextWhenHidden: true } },
    ),
    vscode.commands.registerCommand(ARO_EVOLUTION_OPEN_COMMAND, async () => {
      await AroEvolutionPanel.open(context.extensionUri, state);
    }),
    vscode.commands.registerCommand("aroEvolution.discover", async () => {
      const discovery = await discoverWorkspace(
        (vscode.workspace.workspaceFolders ?? []).map((folder) => folder.uri.fsPath),
      );
      await state.saveDiscovery(discovery);
      const names = discovery.capabilities.map((capability) => `${capability.kind}: ${capability.name}`);
      const detail = names.length ? names.join("\n") : "No declarations found in the scanned workspace files.";
      await vscode.window.showInformationMessage(
        `Aro Evolution discovered ${discovery.scannedFiles} declaration file(s), ${discovery.capabilities.length} declaration(s).`,
        { modal: true, detail },
      );
    }),
    vscode.commands.registerCommand("aroEvolution.proposeChange", async () => {
      await AroEvolutionPanel.open(context.extensionUri, state);
    }),
    vscode.commands.registerCommand("aroEvolution.rollback", async () => {
      const mutations = state.getMutations();
      const record = selectVerifiedMutationForRollback(mutations);
      if (!record) {
        await vscode.window.showInformationMessage("No durable mutation snapshot is available.");
        return;
      }
      const answer = await vscode.window.showWarningMessage(
        `Roll back the last verified change?\n${record.relativePath}\nPost-change SHA-256: ${record.postChangeSha256}`,
        { modal: true },
        "Rollback",
        "Cancel",
      );
      if (answer !== "Rollback") return;
      const rollbackResult = await rollbackMutation(record);
      if (rollbackResult.success) {
        const remaining = mutations.filter((mutation) => mutation.id !== record.id);
        await context.workspaceState.update("aroEvolution.mutations", remaining);
        await vscode.window.showInformationMessage(
          `Rolled back ${record.relativePath}. Verified state digest: ${rollbackResult.observedDigest ?? "(file absent)"}.`,
        );
      } else {
        await vscode.window.showErrorMessage(
          `Rollback verification failed for ${record.relativePath}. Observed existed: ${rollbackResult.observedExisted}; digest: ${rollbackResult.observedDigest ?? "(none)"}.`,
        );
      }
    }),
    vscode.commands.registerCommand("aroEvolution.status", async () => {
      const discovery = await state.discover();
      const mutations = state.getMutations();
      await vscode.window.showInformationMessage(
        `Aro Evolution: ${(discovery?.workspaceFolders.length ?? 0)} workspace folder(s), ${(discovery?.capabilities.length ?? 0)} declaration(s), ${mutations.length} mutation(s).`,
      );
    }),
  );
}

export function deactivate(): void {}
