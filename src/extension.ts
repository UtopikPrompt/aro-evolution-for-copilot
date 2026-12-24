import * as vscode from "vscode";
import { createAroDiagnostics, logAroDiagnostic } from "./aroDiagnostics";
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
import { DurableState, ReplyInbox } from "./state";
import { AroEvolutionPanel } from "./webview";
import { AroReplyToolInput } from "./types";

export function activate(context: vscode.ExtensionContext): void {
  const outputChannel = vscode.window.createOutputChannel("Aro Evolution");
  const diagnostics = createAroDiagnostics((line) => outputChannel.appendLine(line));
  const state = new DurableState(context.workspaceState);
  const bridge = new AroRequestBridge();
  const replyInbox = new ReplyInbox(() => state.getHandoffs());
  const aroG1ProbeTool = vscode.lm.registerTool<Record<string, never>>(
    "aro_g1_probe",
    {
      invoke: (options) => {
        logAroDiagnostic(diagnostics, "g1_probe_invoked", {
          inLmTools: vscode.lm.tools.some((tool) => tool.name === "aro_g1_probe"),
          hasChatToken: options.toolInvocationToken !== undefined,
        });
        return new vscode.LanguageModelToolResult([
          new vscode.LanguageModelTextPart("ARO_G1_PROBE_OK"),
        ]);
      },
    },
  );
  const aroReplyPocTool = vscode.lm.registerTool<AroReplyToolInput>(
    "aro_reply_poc",
    {
      invoke: async (options) => {
        const result = await replyInbox.accept(options.input);
        if (result.ok) {
          logAroDiagnostic(diagnostics, "reply_accepted", {
            requestId: result.requestId,
            textLength: result.textLength,
          });
          return new vscode.LanguageModelToolResult([
            new vscode.LanguageModelTextPart("ARO_REPLY_ACCEPTED"),
          ]);
        }
        logAroDiagnostic(diagnostics, "reply_rejected", {
          code: result.code,
          textLength: result.textLength,
        });
        return new vscode.LanguageModelToolResult([
          new vscode.LanguageModelTextPart(`ARO_REPLY_REJECTED:${result.code}`),
        ]);
      },
    },
  );
  logAroDiagnostic(diagnostics, "g1_runtime", {
    vscodeVersion: vscode.version,
    appName: vscode.env.appName,
  });
  const aroToolNames = vscode.lm.tools
    .map((tool) => tool.name)
    .filter((name) => name.toLowerCase().includes("aro"))
    .sort()
    .join(",");
  logAroDiagnostic(diagnostics, "g1_lm_tools", {
    total: vscode.lm.tools.length,
    aroToolNames,
  });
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
  const openHub = async (
    source: "startup" | "activity-bar" | "open-command" | "propose-change",
  ): Promise<boolean> => {
    try {
      await AroEvolutionPanel.open(
        context.extensionUri,
        state,
        bridge,
        replyInbox,
        diagnostics,
        source,
        context.extensionMode === vscode.ExtensionMode.Development
          ? "Aro Development Host"
          : "Aro Evolution",
      );
      return true;
    } catch (error) {
      try {
        outputChannel.show(true);
        await vscode.window.showErrorMessage(
          "Aro Evolution could not open the Central Hub. See the Aro Evolution output for diagnostics.",
        );
      } catch (notificationError) {
        logAroDiagnostic(diagnostics, "hub_open_notification_failed", {
          source,
          failureType: error instanceof Error ? "error" : typeof error,
          notificationFailureType: notificationError instanceof Error
            ? "error"
            : typeof notificationError,
        });
      }
      return false;
    }
  };
  const openHubFromActivityBar = async (): Promise<void> => {
    if (!await openHub("activity-bar")) return;
    await vscode.commands.executeCommand("workbench.action.closeSidebar");
  };
  const developmentStatusItem = context.extensionMode === vscode.ExtensionMode.Development
    ? vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 10_000)
    : undefined;
  if (developmentStatusItem) {
    developmentStatusItem.text = "$(beaker) ARO DEV";
    developmentStatusItem.backgroundColor = new vscode.ThemeColor(
      "statusBarItem.warningBackground",
    );
    developmentStatusItem.tooltip = "Aro Development Host — open Central Hub";
    developmentStatusItem.command = ARO_EVOLUTION_OPEN_COMMAND;
    developmentStatusItem.show();
  }

  context.subscriptions.push(
    outputChannel,
    aroG1ProbeTool,
    aroReplyPocTool,
    replyInbox,
    { dispose: () => bridge.dispose() },
    registeredAroParticipant.participant,
    activityBarView,
    activityBarView.onDidChangeVisibility(async ({ visible }) => {
      if (visible) await openHubFromActivityBar();
    }),
    ...(developmentStatusItem ? [developmentStatusItem] : []),
    vscode.commands.registerCommand(ARO_EVOLUTION_OPEN_COMMAND, async () => {
      await openHub("open-command");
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
      await openHub("propose-change");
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

  void openHub("startup");
}

export function deactivate(): void {}
