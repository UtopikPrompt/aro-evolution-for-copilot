import * as vscode from "vscode";
import { discoverWorkspace } from "./discovery";
import { ARO_EVOLUTION_OPEN_COMMAND } from "./hubLauncher";
import { rollbackMutation, selectVerifiedMutationForRollback } from "./snapshot";
import { DurableState } from "./state";
import { AroEvolutionPanel } from "./webview";

export function activate(context: vscode.ExtensionContext): void {
  const state = new DurableState(context.workspaceState);
  const activityBarView = vscode.window.createTreeView("aroEvolutionSidebar", {
    treeDataProvider: {
      getTreeItem: (element: vscode.TreeItem) => element,
      getChildren: () => [],
    },
  });
  const openHubFromActivityBar = async (): Promise<void> => {
    await AroEvolutionPanel.open(context.extensionUri, state);
    await vscode.commands.executeCommand("workbench.action.closeSidebar");
  };

  context.subscriptions.push(
    activityBarView,
    activityBarView.onDidChangeVisibility(async ({ visible }) => {
      if (visible) await openHubFromActivityBar();
    }),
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

  if (activityBarView.visible) {
    void openHubFromActivityBar();
  }
}

export function deactivate(): void {}
