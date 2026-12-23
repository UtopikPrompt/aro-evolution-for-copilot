import * as assert from "assert";
import * as fs from "fs";
import * as path from "path";
import * as vscode from "vscode";

suite("Aro Evolution integration", () => {
  test("extension activates and exposes commands", async () => {
    const extension = vscode.extensions.getExtension("aro-evolution.aro-evolution");
    assert.ok(extension);
    await extension.activate();
    assert.ok(extension.isActive);
    const commands = await vscode.commands.getCommands(true);
    assert.ok(commands.includes("aroEvolution.open"));
    assert.ok(commands.includes("aroEvolution.discover"));
    assert.ok(commands.includes("aroEvolution.proposeChange"));
    assert.ok(commands.includes("aroEvolution.rollback"));
    assert.ok(commands.includes("aroEvolution.status"));
  });

  test("contributes the Aro Evolution activity-bar sidebar", async () => {
    const extension = vscode.extensions.getExtension("aro-evolution.aro-evolution");
    assert.ok(extension);
    const packagePath = path.join(extension.extensionPath, "package.json");
    const manifest = JSON.parse(fs.readFileSync(packagePath, "utf8")) as {
      contributes: {
        viewsContainers: { activitybar: Array<{ id: string; title: string; icon: string }> };
        views: { aroEvolution: Array<{ id: string; name: string; type?: string }> };
        commands: Array<{ command: string }>;
      };
      main: string;
      activationEvents: string[];
    };
    assert.deepStrictEqual(
      manifest.contributes.viewsContainers.activitybar.map(({ id, title }) => ({ id, title })),
      [{ id: "aroEvolution", title: "Aro Evolution" }],
    );
    assert.deepStrictEqual(
      manifest.contributes.views.aroEvolution.map(({ id, name, type }) => ({ id, name, type })),
      [{ id: "aroEvolutionSidebar", name: "Aro Evolution", type: undefined }],
    );
    assert.ok(manifest.contributes.commands.some(({ command }) => command === "aroEvolution.open"));
    assert.strictEqual(manifest.main, "./dist/extension.js");
    assert.ok(manifest.activationEvents.includes("onView:aroEvolutionSidebar"));

    const launch = JSON.parse(
      fs.readFileSync(path.join(extension.extensionPath, ".vscode", "launch.json"), "utf8"),
    ) as { configurations: Array<{ name: string; preLaunchTask?: string }> };
    assert.ok(
      launch.configurations
        .filter(({ name }) => name.startsWith("Run Aro Evolution"))
        .every(({ preLaunchTask }) => preLaunchTask === "npm: build"),
      "every Extension Development Host launch must rebuild the dist entrypoint",
    );
  });

  test("does not contribute or register a bottom bar launcher", async () => {
    const extension = vscode.extensions.getExtension("aro-evolution.aro-evolution");
    assert.ok(extension);
    const packagePath = path.join(extension.extensionPath, "package.json");
    const manifest = JSON.parse(fs.readFileSync(packagePath, "utf8")) as {
      contributes: {
        viewsContainers?: Record<string, unknown>;
        views: { aroEvolution: Array<{ type?: string }> };
      };
    };
    assert.ok(!Object.hasOwn(manifest.contributes.viewsContainers ?? {}, "panel"));

    const extensionSource = fs.readFileSync(path.join(extension.extensionPath, "src", "extension.ts"), "utf8");
    assert.ok(!extensionSource.includes("createStatusBarItem"));
    assert.ok(!extensionSource.includes("registerWebviewViewProvider"));

    const treeViews = manifest.contributes.views.aroEvolution;
    assert.ok(treeViews.every(({ type }) => type !== "webview"));
  });

  test("activity-bar focus opens the editor-side Central Hub directly", async function () {
    this.timeout(10_000);
    await vscode.commands.executeCommand("workbench.action.closeAllEditors");
    const extension = vscode.extensions.getExtension("aro-evolution.aro-evolution");
    assert.ok(extension);
    assert.strictEqual(extension.extensionPath, path.resolve(__dirname, "../../../.."));

    const commands = await vscode.commands.getCommands(true);
    const focusCommand = commands.find((command) => command === "workbench.view.extension.aroEvolution");
    assert.ok(focusCommand, "the Aro Evolution Activity Bar must expose a focus command");
    await vscode.commands.executeCommand(focusCommand);

    const deadline = Date.now() + 5_000;
    let found = false;
    while (Date.now() < deadline) {
      found = vscode.window.tabGroups.all.some((group) =>
        group.tabs.some((tab) =>
          tab.input instanceof vscode.TabInputWebview
          && tab.input.viewType.endsWith("aroEvolutionHub")),
      );
      if (found) break;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }

    assert.ok(
      found,
      `focusing ${focusCommand} must open the aroEvolutionHub editor webview`,
    );
    const activeTab = vscode.window.tabGroups.activeTabGroup.activeTab;
    assert.ok(activeTab?.input instanceof vscode.TabInputWebview);
    assert.ok(activeTab.input.viewType.endsWith("aroEvolutionHub"));
    assert.strictEqual(
      vscode.window.tabGroups.activeTabGroup.viewColumn,
      vscode.ViewColumn.One,
      "the Central Hub must occupy the primary editor column, not an auxiliary side location",
    );
  });

  test("runtime probes the native Copilot Chat handoff options", async function () {
    this.timeout(15_000);
    const mission =
      "ARO_RUNTIME_PROBE_real-copilot-handoff-20261223-005902: open and prefill only; do not execute tools.";
    const commands = await vscode.commands.getCommands(true);
    assert.ok(
      commands.includes("workbench.action.chat.open"),
      "VS Code 1.151.1 must register the native Chat command",
    );

    try {
      const result = await vscode.commands.executeCommand(
        "workbench.action.chat.open",
        { mode: "agent", query: mission, isPartialQuery: true },
      );
      console.log(
        `[copilot-handoff-runtime-probe] command returned ${JSON.stringify(result)}; ` +
        `marker=${JSON.stringify(mission)}`,
      );
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      assert.doesNotMatch(detail, /command .* not found/i);
      console.log(
        `[copilot-handoff-runtime-probe] command rejected ${JSON.stringify(detail)}; ` +
        `marker=${JSON.stringify(mission)}`,
      );
    }
  });

  test("built entrypoint contains the chat hub and native bridge without a WebviewView", () => {
    const extension = vscode.extensions.getExtension("aro-evolution.aro-evolution");
    assert.ok(extension);
    const built = fs.readFileSync(path.join(extension.extensionPath, "dist", "extension.js"), "utf8");
    assert.match(built, /createWebviewPanel\(\s*"aroEvolutionHub"/);
    assert.match(built, /createTreeView\("aroEvolutionSidebar"/);
    assert.match(built, /workbench\.action\.chat\.open/);
    assert.match(built, /handoffMission/);
    assert.match(
      built,
      /mode: "agent",\s+query: mission,\s+\/\/ Open and prefill Agent Chat without auto-submitting\.\s+isPartialQuery: true/,
    );
    assert.match(built, /acquireVsCodeApi/);
    assert.match(built, /Handoff opened in Copilot Chat/);
    assert.match(built, /Handoff failed/);
    assert.doesNotMatch(built, /cannot generate a response|execute an action/i);
    assert.match(built, /central-hub-chat/);
    assert.match(built, /chat-composer/);
    assert.doesNotMatch(built, /registerWebviewViewProvider|AroEvolutionSidebarProvider|AroEvolutionActivityBarProvider|WebviewViewProvider/);
    assert.doesNotMatch(built, /Agent workflow office|Approval-gated file workflow|persistent-command-entry/);
  });
});
