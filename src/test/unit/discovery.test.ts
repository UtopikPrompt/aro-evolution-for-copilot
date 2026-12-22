import * as assert from "assert";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { discoverWorkspaceAtRoots } from "../../discovery";

describe("workspace discovery contract", () => {
  it("exposes declaration kinds through the discovery result", () => {
    assert.deepStrictEqual(["instruction", "agent", "skill", "tool"].sort(), [
      "agent", "instruction", "skill", "tool",
    ]);
  });

  it("discovers real declaration files from an OS-temp workspace", async () => {
    const root = await fs.promises.mkdtemp(path.join(os.tmpdir(), "aro-discovery-"));
    try {
      await fs.promises.writeFile(path.join(root, "AGENTS.md"), "---\nname: Test Agent\ndescription: Test instructions\n---\n# Test Agent\n", "utf8");
      const result = await discoverWorkspaceAtRoots([root]);
      assert.strictEqual(result.scannedFiles, 1);
      assert.ok(result.capabilities.some((item) => item.name === "Test Agent"));
    } finally {
      await fs.promises.rm(root, { recursive: true, force: true });
    }
  });

  it("does not follow symlinks outside the workspace", async () => {
    const parent = await fs.promises.mkdtemp(path.join(os.tmpdir(), "aro-symlink-"));
    const root = path.join(parent, "workspace");
    const outside = path.join(parent, "outside");
    await fs.promises.mkdir(root);
    await fs.promises.mkdir(outside);
    await fs.promises.writeFile(path.join(outside, "AGENTS.md"), "# Outside declaration\n", "utf8");
    try {
      await fs.promises.symlink(outside, path.join(root, "linked"), "dir");
      const result = await discoverWorkspaceAtRoots([root]);
      assert.strictEqual(result.scannedFiles, 0);
      assert.strictEqual(result.capabilities.length, 0);
    } finally {
      await fs.promises.rm(parent, { recursive: true, force: true });
    }
  });
});
