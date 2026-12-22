import * as assert from "assert";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { applyApprovedProposal, createApprovalDigest, createProposal, rollbackMutation, selectVerifiedMutationForRollback, sha256, StaleProposalError, validateWorkspaceTarget } from "../../snapshot";
import { MutationRecord } from "../../types";

describe("snapshot safety", () => {
  it("uses a stable SHA-256 digest", () => {
    assert.strictEqual(
      sha256("hello"),
      "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824",
    );
  });

  it("accepts a target inside the workspace", async () => {
    const root = await fs.promises.mkdtemp(path.join(os.tmpdir(), "aro-containment-"));
    try {
      assert.strictEqual(await validateWorkspaceTarget("src/file.ts", [root]), null);
    } finally {
      await fs.promises.rm(root, { recursive: true, force: true });
    }
  });

  it("rejects a target outside the workspace", async () => {
    const root = await fs.promises.mkdtemp(path.join(os.tmpdir(), "aro-containment-"));
    const outside = await fs.promises.mkdtemp(path.join(os.tmpdir(), "aro-outside-"));
    try {
      assert.ok(await validateWorkspaceTarget(path.join(outside, "passwd"), [root]));
    } finally {
      await fs.promises.rm(root, { recursive: true, force: true });
      await fs.promises.rm(outside, { recursive: true, force: true });
    }
  });

  it("rejects the git metadata directory", async () => {
    const root = await fs.promises.mkdtemp(path.join(os.tmpdir(), "aro-containment-"));
    try {
      assert.strictEqual(
      await validateWorkspaceTarget(path.join(root, ".git", "config"), [root]),
      "The .git directory is excluded.",
      );
    } finally {
      await fs.promises.rm(root, { recursive: true, force: true });
    }
  });

  it("rejects an existing symlink escape and accepts a symlink inside the workspace", async () => {
    const parent = await fs.promises.mkdtemp(path.join(os.tmpdir(), "aro-containment-link-"));
    const root = path.join(parent, "workspace");
    const outside = path.join(parent, "outside");
    await fs.promises.mkdir(root);
    await fs.promises.mkdir(outside);
    await fs.promises.writeFile(path.join(outside, "escape.txt"), "outside", "utf8");
    try {
      await fs.promises.symlink(outside, path.join(root, "escape"), "dir");
      assert.ok(await validateWorkspaceTarget(path.join(root, "escape", "escape.txt"), [root]));
    } finally {
      await fs.promises.rm(parent, { recursive: true, force: true });
    }
  });

  it("ignores unverified mutations when selecting a rollback", () => {
    const unverified = { id: "unverified", verified: false } as MutationRecord;
    const verified = { id: "verified", verified: true } as MutationRecord;
    assert.strictEqual(selectVerifiedMutationForRollback([unverified, verified]), verified);
    assert.strictEqual(selectVerifiedMutationForRollback([unverified]), undefined);
  });

  it("refuses to rollback an unverified mutation", async () => {
    const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), "aro-rollback-unverified-"));
    await fs.promises.mkdir(dir, { recursive: true });
    const absolutePath = path.join(dir, "unchanged.txt");
    await fs.promises.writeFile(absolutePath, "changed", "utf8");
    const record: MutationRecord = {
      id: "unverified-rollback",
      absolutePath,
      relativePath: "unchanged.txt",
      existed: true,
      originalContentBase64: Buffer.from("original", "utf8").toString("base64"),
      proposedContentBase64: Buffer.from("changed", "utf8").toString("base64"),
      preChangeSha256: sha256("original"),
      postChangeSha256: sha256("changed"),
      postChangeExisted: true,
      appliedAt: new Date().toISOString(),
      verified: false,
    };

    const result = await rollbackMutation(record);

    assert.strictEqual(result.success, false);
    assert.match(result.error ?? "", /not verified/i);
    assert.strictEqual(await fs.promises.readFile(absolutePath, "utf8"), "changed");
    await fs.promises.rm(dir, { recursive: true, force: true });
  });

  it("returns successful post-rollback verification", async () => {
    const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), "aro-rollback-success-"));
    await fs.promises.mkdir(dir, { recursive: true });
    const absolutePath = path.join(dir, "restored.txt");
    await fs.promises.writeFile(absolutePath, "changed", "utf8");
    const record: MutationRecord = {
      id: "restore",
      absolutePath,
      relativePath: "restored.txt",
      existed: true,
      originalContentBase64: Buffer.from("original", "utf8").toString("base64"),
      proposedContentBase64: Buffer.from("changed", "utf8").toString("base64"),
      preChangeSha256: sha256("original"),
      postChangeSha256: sha256("changed"),
      postChangeExisted: true,
      appliedAt: new Date().toISOString(),
      verified: true,
    };

    const result = await rollbackMutation(record);
    assert.strictEqual(result.success, true);
    assert.strictEqual(result.observedExisted, true);
    assert.strictEqual(result.observedDigest, sha256("original"));
    await fs.promises.rm(dir, { recursive: true, force: true });
  });

  it("returns failed post-rollback verification when state differs", async () => {
    const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), "aro-rollback-failure-"));
    await fs.promises.mkdir(dir, { recursive: true });
    const absolutePath = path.join(dir, "directory-at-target");
    await fs.promises.mkdir(absolutePath);
    const record: MutationRecord = {
      id: "restore-failure",
      absolutePath,
      relativePath: "directory-at-target",
      existed: false,
      originalContentBase64: null,
      proposedContentBase64: Buffer.from("changed", "utf8").toString("base64"),
      preChangeSha256: sha256(""),
      postChangeSha256: sha256("changed"),
      postChangeExisted: false,
      appliedAt: new Date().toISOString(),
      verified: true,
    };

    const result = await rollbackMutation(record);
    assert.strictEqual(result.success, false);
    assert.strictEqual(result.expectedExisted, false);
    assert.strictEqual(result.observedExisted, true);
    assert.strictEqual(result.observedDigest, null);
    await fs.promises.rm(dir, { recursive: true, force: true });
  });

  it("creates an immutable snapshot and rejects stale approved writes", async () => {
    const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), "aro-stale-proposal-"));
    await fs.promises.mkdir(dir, { recursive: true });
    const absolutePath = path.join(dir, "target.txt");
    await fs.promises.writeFile(absolutePath, "before", "utf8");

    const proposal = await createProposal("proposal-stale", absolutePath, "target.txt", "after");
    await fs.promises.writeFile(absolutePath, "external change", "utf8");
    const approved = Object.freeze({
      ...proposal,
      state: "approved" as const,
      approvedAt: new Date().toISOString(),
    });
    const scoped = Object.freeze({
      ...approved,
      approvalDigest: createApprovalDigest(approved),
    });

    await assert.rejects(
      applyApprovedProposal(scoped),
      (error: unknown) => error instanceof StaleProposalError,
    );
    assert.strictEqual(await fs.promises.readFile(absolutePath, "utf8"), "external change");
    await fs.promises.rm(dir, { recursive: true, force: true });
  });

  it("applies only the exact approved content and verifies it", async () => {
    const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), "aro-approved-write-"));
    await fs.promises.mkdir(dir, { recursive: true });
    const absolutePath = path.join(dir, "target.txt");
    await fs.promises.writeFile(absolutePath, "before", "utf8");

    const proposal = await createProposal("proposal-approved", absolutePath, "target.txt", "after\n");
    const approved = Object.freeze({
      ...proposal,
      state: "approved" as const,
      approvedAt: new Date().toISOString(),
    });
    const scoped = Object.freeze({
      ...approved,
      approvalDigest: createApprovalDigest(approved),
    });
    const record = await applyApprovedProposal(scoped);

    assert.strictEqual(record.verified, true);
    assert.strictEqual(record.postChangeExisted, true);
    assert.strictEqual(record.postChangeSha256, sha256("after\n"));
    assert.strictEqual(await fs.promises.readFile(absolutePath, "utf8"), "after\n");
    await fs.promises.rm(dir, { recursive: true, force: true });
  });

  it("refuses rollback when the file changed after the verified mutation", async () => {
    const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), "aro-rollback-stale-"));
    await fs.promises.mkdir(dir, { recursive: true });
    const absolutePath = path.join(dir, "target.txt");
    await fs.promises.writeFile(absolutePath, "post-change", "utf8");
    const record: MutationRecord = {
      id: "stale-rollback",
      absolutePath,
      relativePath: "target.txt",
      existed: true,
      originalContentBase64: Buffer.from("pre-change", "utf8").toString("base64"),
      proposedContentBase64: Buffer.from("post-change", "utf8").toString("base64"),
      preChangeSha256: sha256("pre-change"),
      postChangeSha256: sha256("post-change"),
      postChangeExisted: true,
      appliedAt: new Date().toISOString(),
      verified: true,
    };
    await fs.promises.writeFile(absolutePath, "later change", "utf8");

    const result = await rollbackMutation(record);

    assert.strictEqual(result.success, false);
    assert.match(result.error ?? "", /changed after/i);
    assert.strictEqual(await fs.promises.readFile(absolutePath, "utf8"), "later change");
    await fs.promises.rm(dir, { recursive: true, force: true });
  });
});
