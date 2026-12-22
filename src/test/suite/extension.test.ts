import * as assert from "assert";
import * as vscode from "vscode";

suite("Aro Evolution integration", () => {
  test("extension activates and exposes commands", async () => {
    const extension = vscode.extensions.getExtension("aro-evolution.aro-evolution");
    assert.ok(extension);
    await extension.activate();
    const commands = await vscode.commands.getCommands(true);
    assert.ok(commands.includes("aroEvolution.open"));
    assert.ok(commands.includes("aroEvolution.discover"));
    assert.ok(commands.includes("aroEvolution.proposeChange"));
    assert.ok(commands.includes("aroEvolution.rollback"));
  });
});
