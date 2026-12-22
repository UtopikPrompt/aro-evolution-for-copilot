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
        views: { aroEvolution: Array<{ id: string; name: string; type: string }> };
      };
    };
    assert.deepStrictEqual(
      manifest.contributes.viewsContainers.activitybar.map(({ id, title }) => ({ id, title })),
      [{ id: "aroEvolution", title: "Aro Evolution" }],
    );
    assert.deepStrictEqual(
      manifest.contributes.views.aroEvolution.map(({ id, name, type }) => ({ id, name, type })),
      [{ id: "aroEvolutionSidebar", name: "Aro Evolution", type: "webview" }],
    );
  });
});
