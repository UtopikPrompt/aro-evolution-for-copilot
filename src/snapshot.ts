import * as crypto from "crypto";
import * as fs from "fs";
import * as path from "path";
import { ChangeProposal, MutationRecord, RollbackResult } from "./types";

export function sha256(text: string): string {
  return crypto.createHash("sha256").update(text, "utf8").digest("hex");
}

function sha256Buffer(buffer: Buffer): string {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

async function writeBufferAtomically(absolutePath: string, content: Buffer): Promise<void> {
  await fs.promises.mkdir(path.dirname(absolutePath), { recursive: true });
  const temporaryPath = path.join(
    path.dirname(absolutePath),
    `.${path.basename(absolutePath)}.${process.pid}.${crypto.randomBytes(8).toString("hex")}.tmp`,
  );
  try {
    await fs.promises.writeFile(temporaryPath, content, { flag: "wx" });
    await fs.promises.rename(temporaryPath, absolutePath);
  } catch (error) {
    await fs.promises.rm(temporaryPath, { force: true });
    throw error;
  }
}

export class StaleProposalError extends Error {
  constructor() {
    super("Proposal is stale: the target changed after the immutable snapshot was created.");
    this.name = "StaleProposalError";
  }
}

export class InvalidProposalError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidProposalError";
  }
}

export function createApprovalDigest(proposal: ChangeProposal): string {
  return sha256(`${proposal.absolutePath}\0${proposal.contentSha256}\0${proposal.preChangeSha256}\0${proposal.preChangeExisted}`);
}

async function realpathOrResolved(input: string): Promise<string> {
  try {
    return await fs.promises.realpath(input);
  } catch {
    return path.resolve(input);
  }
}

async function realpathNearestExisting(input: string): Promise<string> {
  let current = path.resolve(input);
  const suffix: string[] = [];
  while (true) {
    try {
      const real = await fs.promises.realpath(current);
      return suffix.length ? path.resolve(real, ...suffix.reverse()) : real;
    } catch {
      const parent = path.dirname(current);
      if (parent === current) return path.resolve(input);
      suffix.push(path.basename(current));
      current = parent;
    }
  }
}

export async function validateWorkspaceTarget(target: string, workspaceRoots: string[]): Promise<string | null> {
  if (!target.trim()) return "A target path is required.";
  if (!workspaceRoots.length) return "Open at least one workspace folder before proposing a change.";
  let absolute = path.isAbsolute(target) ? path.resolve(target) : path.resolve(workspaceRoots[0], target);
  absolute = path.normalize(absolute);
  const resolvedTarget = await realpathNearestExisting(absolute);
  let inWorkspace = false;
  for (const root of workspaceRoots) {
    const lexicalRoot = path.resolve(root);
    const realRoot = await realpathOrResolved(lexicalRoot);
    const lexicalInside = absolute === lexicalRoot || absolute.startsWith(lexicalRoot + path.sep);
    const realInside = resolvedTarget === realRoot || resolvedTarget.startsWith(realRoot + path.sep);
    if (lexicalInside && realInside) {
      inWorkspace = true;
      break;
    }
  }
  if (!inWorkspace) return "Target must be inside an open workspace folder.";
  if (absolute.includes(`${path.sep}.git${path.sep}`)) return "The .git directory is excluded.";
  return null;
}

export async function createProposal(
  id: string,
  absolutePath: string,
  relativePath: string,
  content: string,
): Promise<ChangeProposal> {
  let existed = false;
  let original: Buffer | null = null;
  try {
    const stat = await fs.promises.stat(absolutePath);
    if (!stat.isFile()) throw new InvalidProposalError("The approved target must be a regular file.");
    existed = true;
    original = await fs.promises.readFile(absolutePath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") existed = false;
    else if (error instanceof InvalidProposalError) throw error;
    else throw error;
  }
  const preContent = original ? original.toString("utf8") : "";
  const proposal: ChangeProposal = {
    id,
    absolutePath,
    relativePath,
    content,
    contentSha256: sha256(content),
    preview: content,
    existed,
    preChangeExisted: existed,
    preChangeContentBase64: original ? original.toString("base64") : null,
    preChangeSha256: sha256Buffer(original ?? Buffer.alloc(0)),
    state: "proposed",
    createdAt: new Date().toISOString(),
  };
  return Object.freeze(proposal);
}

export async function applyApprovedProposal(proposal: ChangeProposal): Promise<MutationRecord> {
  if (proposal.state !== "approved") {
    throw new InvalidProposalError("Only a separately approved proposal may be applied.");
  }
  if (!proposal.approvedAt || proposal.approvalDigest !== createApprovalDigest(proposal)) {
    throw new InvalidProposalError("The proposal approval scope is missing or does not match the exact proposal.");
  }
  if (sha256(proposal.content) !== proposal.contentSha256) {
    throw new InvalidProposalError("The proposal content digest does not match its exact content.");
  }

  await assertProposalFresh(proposal);

  await writeBufferAtomically(proposal.absolutePath, Buffer.from(proposal.content, "utf8"));
  const post = await fs.promises.readFile(proposal.absolutePath);
  const postText = post.toString("utf8");
  const verified = postText === proposal.content && sha256(postText) === proposal.contentSha256;
  return {
    id: proposal.id,
    absolutePath: proposal.absolutePath,
    relativePath: proposal.relativePath,
    existed: proposal.preChangeExisted,
    originalContentBase64: proposal.preChangeContentBase64,
    proposedContentBase64: Buffer.from(proposal.content, "utf8").toString("base64"),
    preChangeSha256: proposal.preChangeSha256,
    postChangeSha256: sha256(postText),
    postChangeExisted: true,
    appliedAt: new Date().toISOString(),
    verified,
  };
}

export async function assertProposalFresh(proposal: ChangeProposal): Promise<void> {
  let exists = false;
  let digest = sha256Buffer(Buffer.alloc(0));
  try {
    const stat = await fs.promises.stat(proposal.absolutePath);
    if (!stat.isFile()) throw new StaleProposalError();
    const current = await fs.promises.readFile(proposal.absolutePath);
    exists = true;
    digest = sha256Buffer(current);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") exists = false;
    else if (error instanceof StaleProposalError) throw error;
    else throw error;
  }
  if (exists !== proposal.preChangeExisted
    || (exists && digest !== proposal.preChangeSha256)
    || (!exists && proposal.preChangeExisted)) {
    throw new StaleProposalError();
  }
}

export function selectVerifiedMutationForRollback(records: MutationRecord[]): MutationRecord | undefined {
  return records.find((record) => record.verified === true);
}

export async function rollbackMutation(record: MutationRecord): Promise<RollbackResult> {
  if (record.verified !== true) {
    return {
      success: false,
      observedExisted: false,
      observedDigest: null,
      expectedDigest: null,
      expectedExisted: record.existed,
      error: "Rollback refused: mutation record is not verified.",
    };
  }

  let postObservedExisted = false;
  let postObservedDigest: string | null = null;
  try {
    const postStat = await fs.promises.stat(record.absolutePath);
    if (!postStat.isFile()) {
      return {
        success: false,
        observedExisted: true,
        observedDigest: null,
        expectedDigest: record.postChangeSha256,
        expectedExisted: record.postChangeExisted,
        error: "Rollback refused: the target is no longer the verified post-change file.",
      };
    }
    const postObserved = await fs.promises.readFile(record.absolutePath);
    postObservedExisted = true;
    postObservedDigest = sha256Buffer(postObserved);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw error;
    }
  }
  if (postObservedExisted !== record.postChangeExisted
    || (postObservedExisted && postObservedDigest !== record.postChangeSha256)) {
    return {
      success: false,
      observedExisted: postObservedExisted,
      observedDigest: postObservedDigest,
      expectedDigest: record.postChangeSha256,
      expectedExisted: record.postChangeExisted,
      error: "Rollback refused: the target changed after the verified mutation.",
    };
  }

  const expectedExisted = record.existed;
  const expectedDigest = record.existed
    ? record.originalContentBase64 === null
      ? null
      : sha256Buffer(Buffer.from(record.originalContentBase64, "base64"))
    : null;

  try {
    if (record.existed) {
      if (record.originalContentBase64 === null) {
        throw new Error("Rollback snapshot has no original content.");
      }
      await writeBufferAtomically(record.absolutePath, Buffer.from(record.originalContentBase64, "base64"));
    } else {
      try {
        await fs.promises.unlink(record.absolutePath);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      }
    }
  } catch {
    // Observe the state below even when the restore or delete operation failed.
  }

  let observedExisted = false;
  let observedDigest: string | null = null;
  try {
    const observed = await fs.promises.readFile(record.absolutePath);
    observedExisted = true;
    observedDigest = sha256Buffer(observed);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      observedExisted = true;
    }
  }

  const success =
    observedExisted === expectedExisted &&
    (expectedExisted ? observedDigest === expectedDigest : observedDigest === null);

  return { success, observedExisted, observedDigest, expectedDigest, expectedExisted };
}
