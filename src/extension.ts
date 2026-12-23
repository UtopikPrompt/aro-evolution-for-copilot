import * as vscode from "vscode";
import { createAroDiagnostics } from "./aroDiagnostics";
import {
  ARO_MODEL_CONFIGURATION_SECTION,
  ARO_MODEL_ID_CONFIGURATION_KEY,
  ARO_MODEL_SELECT_COMMAND,
  selectAroChatModel,
} from "./aroModelSelection";
import {
  ARO_MODEL_PROBE_COMMAND,
  probeAroSelectedModel,
} from "./aroModelProbe";
import { AroRequestBridge } from "./aroMirrorBridge";
import { registerAroChatParticipant } from "./aroParticipant";
import { discoverWorkspace } from "./discovery";
import { ARO_EVOLUTION_OPEN_COMMAND } from "./hubLauncher";
import { rollbackMutation, selectVerifiedMutationForRollback } from "./snapshot";
import { DurableState } from "./state";
import { AroEvolutionPanel } from "./webview";

export function activate(context: vscode.ExtensionContext): void {
  const outputChannel = vscode.window.createOutputChannel("Aro Evolution");
  const diagnostics = createAroDiagnostics((line) => outputChannel.appendLine(line));
  const state = new DurableState(context.workspaceState);
  const bridge = new AroRequestBridge();
  const registeredAroParticipant = registerAroChatParticipant(
    (id, handler) => vscode.chat.createChatParticipant(id, handler),
    {
      bridge,
      userMessage: vscode.LanguageModelChatMessage.User,
      assistantMessage: vscode.LanguageModelChatMessage.Assistant,
      diagnostics,
      getConfiguredModelId: () =>
        vscode.workspace.getConfiguration(ARO_MODEL_CONFIGURATION_SECTION)
          .get<string>(ARO_MODEL_ID_CONFIGURATION_KEY, ""),
      selectChatModels: typeof vscode.lm?.selectChatModels === "function"
        ? (selector) => vscode.lm.selectChatModels(selector)
        : undefined,
    },
  );
  const activityBarView = vscode.window.createTreeView("aroEvolutionSidebar", {
    treeDataProvider: {
      getTreeItem: (element: vscode.TreeItem) => element,
      getChildren: () => [],
    },
  });
  const openHubFromActivityBar = async (): Promise<void> => {
    await AroEvolutionPanel.open(context.extensionUri, state, bridge, diagnostics);
    await vscode.commands.executeCommand("workbench.action.closeSidebar");
  };

  context.subscriptions.push(
    outputChannel,
    { dispose: () => bridge.dispose() },
    registeredAroParticipant.participant,
    activityBarView,
    activityBarView.onDidChangeVisibility(async ({ visible }) => {
      if (visible) await openHubFromActivityBar();
    }),
    vscode.commands.registerCommand(ARO_EVOLUTION_OPEN_COMMAND, async () => {
      await AroEvolutionPanel.open(context.extensionUri, state, bridge, diagnostics);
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
      await AroEvolutionPanel.open(context.extensionUri, state, bridge, diagnostics);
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
    vscode.commands.registerCommand(ARO_MODEL_SELECT_COMMAND, async () => {
      await selectAroChatModel({
        selectChatModels: typeof vscode.lm?.selectChatModels === "function"
          ? (selector) => vscode.lm.selectChatModels(selector)
          : undefined,
        pickModel: (items) => vscode.window.showQuickPick([...items], {
          title: "Select Aro Chat Model",
          placeHolder: "Choose the Copilot model Aro should use in this workspace",
        }),
        saveModelId: (modelId) =>
          vscode.workspace.getConfiguration(ARO_MODEL_CONFIGURATION_SECTION).update(
            ARO_MODEL_ID_CONFIGURATION_KEY,
            modelId,
            vscode.ConfigurationTarget.Workspace,
          ),
        showErrorMessage: (message) => vscode.window.showErrorMessage(message),
        showInformationMessage: (message) => vscode.window.showInformationMessage(message),
      });
    }),
    vscode.commands.registerCommand(ARO_MODEL_PROBE_COMMAND, async () => {
      const result = await probeAroSelectedModel({
        getConfiguredModelId: () =>
          vscode.workspace.getConfiguration(ARO_MODEL_CONFIGURATION_SECTION)
            .get<string>(ARO_MODEL_ID_CONFIGURATION_KEY, ""),
        selectChatModels: typeof vscode.lm?.selectChatModels === "function"
          ? (selector) => vscode.lm.selectChatModels(selector)
          : undefined,
        userMessage: vscode.LanguageModelChatMessage.User,
        createCancellationTokenSource: () => new vscode.CancellationTokenSource(),
        diagnostics,
      });
      outputChannel.show(true);
      if (result.status === "first_chunk") {
        void vscode.window.showInformationMessage(
          `Aro model probe passed: first chunk observed. ${result.message}`,
        );
      } else {
        void vscode.window.showErrorMessage(`Aro model probe failed: ${result.message}`);
      }
      return result;
    }),
  );

  if (activityBarView.visible) {
    void openHubFromActivityBar();
  }
}

export function deactivate(): void {}
