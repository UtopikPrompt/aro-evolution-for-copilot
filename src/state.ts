import * as vscode from "vscode";
import { createHash, randomBytes, timingSafeEqual } from "crypto";
import { performance } from "perf_hooks";
import {
  AroReplyCredential,
  AroReplyInboxResult,
  AroReplyToolInput,
  ARO_REPLY_MAX_CHARS,
  ChangeProposal,
  DiscoveryResult,
  HandoffLedgerEntry,
  HandoffReplyMessage,
  MutationRecord,
} from "./types";

const DISCOVERY_KEY = "aroEvolution.discovery";
const PROPOSALS_KEY = "aroEvolution.proposals";
const MUTATIONS_KEY = "aroEvolution.mutations";
const HANDOFFS_KEY = "aroEvolution.handoffs";
const HANDOFF_LIMIT = 50;
const ARO_REPLY_TTL_MS = 120_000;
const ARO_REPLY_INBOX_LIMIT = 16;
const ARO_REPLY_REQUEST_ID_PATTERN = /^native-[0-9a-f-]{36}$/;
const ARO_REPLY_TOKEN_PATTERN = /^[0-9a-f]{32}$/;

type ReplySink = (message: HandoffReplyMessage) => Thenable<boolean>;
type ReplyCredentialState =
  | { kind: "pending" }
  | { kind: "consumed" }
  | { kind: "closed"; code: "expired" | "terminal" | "disposed" };

interface ReplyCredentialEntry {
  requestId: string;
  tokenDigest: Buffer;
  issuedAt: number;
  state: ReplyCredentialState;
}

export class DurableState {
  constructor(private readonly workspaceState: vscode.Memento) {}

  async discover(): Promise<DiscoveryResult | undefined> {
    return this.workspaceState.get<DiscoveryResult>(DISCOVERY_KEY);
  }

  async saveDiscovery(discovery: DiscoveryResult): Promise<void> {
    await this.workspaceState.update(DISCOVERY_KEY, discovery);
  }

  getProposals(): ChangeProposal[] {
    return this.workspaceState.get<ChangeProposal[]>(PROPOSALS_KEY, []);
  }

  async saveProposal(proposal: ChangeProposal): Promise<void> {
    const proposals = this.getProposals();
    const existingIndex = proposals.findIndex((item) => item.id === proposal.id);
    const immutable = Object.freeze({ ...proposal });
    if (existingIndex >= 0) proposals[existingIndex] = immutable;
    else proposals.unshift(immutable);
    await this.workspaceState.update(PROPOSALS_KEY, proposals.slice(0, 50));
  }

  getMutations(): MutationRecord[] {
    return this.workspaceState.get<MutationRecord[]>(MUTATIONS_KEY, []);
  }

  async saveMutation(record: MutationRecord): Promise<void> {
    const mutations = this.getMutations();
    mutations.unshift(Object.freeze({ ...record }));
    await this.workspaceState.update(MUTATIONS_KEY, mutations.slice(0, 100));
  }

  getHandoffs(): HandoffLedgerEntry[] {
    const persisted = this.workspaceState.get<unknown>(HANDOFFS_KEY, []);
    if (!Array.isArray(persisted)) return [];
    return persisted
      .map((entry) => canonicalizeHandoff(entry))
      .filter((entry): entry is HandoffLedgerEntry => entry !== undefined)
      .slice(0, HANDOFF_LIMIT);
  }

  async recordHandoff(id: string): Promise<void> {
    if (id.trim().length === 0) return;
    const handoffs = this.getHandoffs();
    if (handoffs.some((handoff) => handoff.id === id)) return;
    const timestamp = new Date().toISOString();
    handoffs.unshift(Object.freeze({
      id,
      status: "Awaiting confirmation",
      handedOffAt: timestamp,
    }));
    await this.persistHandoffs(handoffs);
  }

  async confirmHandoff(id: string): Promise<boolean> {
    return this.resolveHandoff(id, "Confirm");
  }

  async markHandoffNotCompleted(id: string): Promise<boolean> {
    return this.resolveHandoff(id, "Not Completed");
  }

  private async resolveHandoff(
    id: string,
    status: "Confirm" | "Not Completed",
  ): Promise<boolean> {
    const handoffs = this.getHandoffs();
    const index = handoffs.findIndex((handoff) => handoff.id === id);
    if (index < 0) return false;
    const current = handoffs[index];
    if (current.status === "Confirm" || current.status === "Not Completed") {
      return false;
    }
    handoffs[index] = Object.freeze({
      id: current.id,
      status,
      handedOffAt: current.handedOffAt,
      confirmedAt: new Date().toISOString(),
    });
    await this.persistHandoffs(handoffs);
    return true;
  }

  private async persistHandoffs(handoffs: HandoffLedgerEntry[]): Promise<void> {
    const canonical = handoffs
      .map((entry) => canonicalizeHandoff(entry))
      .filter((entry): entry is HandoffLedgerEntry => entry !== undefined)
      .slice(0, HANDOFF_LIMIT);
    await this.workspaceState.update(HANDOFFS_KEY, canonical);
  }
}

export class ReplyInbox {
  private readonly entries = new Map<string, ReplyCredentialEntry>();
  private sink: ReplySink | undefined;
  private sinkGeneration = 0;
  private disposed = false;

  constructor(
    private readonly getLedgerEntries: () => readonly HandoffLedgerEntry[],
  ) {}

  issue(requestId: string): AroReplyCredential {
    if (this.disposed) throw new Error("The Aro reply inbox has been disposed.");
    if (!ARO_REPLY_REQUEST_ID_PATTERN.test(requestId)) {
      throw new Error("Invalid native Aro request ID.");
    }
    if (this.entries.has(requestId)) {
      throw new Error("A reply credential already exists for this request.");
    }

    const replyToken = randomBytes(16).toString("hex");
    const entry: ReplyCredentialEntry = {
      requestId,
      tokenDigest: digestReplyToken(replyToken),
      issuedAt: performance.now(),
      state: { kind: "pending" },
    };
    if (this.entries.size >= ARO_REPLY_INBOX_LIMIT) {
      const oldestRequestId = this.entries.keys().next().value;
      if (typeof oldestRequestId === "string") this.entries.delete(oldestRequestId);
    }
    this.entries.set(requestId, entry);
    return Object.freeze({ requestId, replyToken });
  }

  connect(sink: ReplySink): { generation: number; dispose(): void } {
    if (this.disposed) {
      throw new Error("The Aro reply inbox has been disposed.");
    }
    const generation = ++this.sinkGeneration;
    this.sink = sink;
    return {
      generation,
      dispose: () => {
        if (this.sinkGeneration !== generation) return;
        this.sink = undefined;
        this.closePending("disposed");
      },
    };
  }

  closeAsTerminal(requestId: string): void {
    const entry = this.entries.get(requestId);
    if (entry?.state.kind !== "pending") return;
    entry.state = { kind: "closed", code: "terminal" };
  }

  async accept(input: unknown): Promise<AroReplyInboxResult> {
    const parsed = parseReplyInput(input);
    if (!parsed) {
      return {
        ok: false,
        code: "malformed",
        textLength: getReplyTextLength(input),
      };
    }
    if (this.disposed || !this.sink) {
      return rejected(parsed, "disposed");
    }

    const entry = this.entries.get(parsed.requestId);
    if (!entry) return rejected(parsed, "unknown");
    if (!timingSafeEqual(entry.tokenDigest, digestReplyToken(parsed.replyToken))) {
      return rejected(parsed, "forged");
    }
    if (entry.state.kind === "consumed") {
      return rejected(parsed, "duplicate");
    }
    if (entry.state.kind === "closed") {
      return rejected(parsed, entry.state.code);
    }
    if (performance.now() - entry.issuedAt > ARO_REPLY_TTL_MS) {
      entry.state = { kind: "closed", code: "expired" };
      return rejected(parsed, "expired");
    }

    const ledgerEntry = this.getLedgerEntries().find(
      (candidate) => candidate.id === parsed.requestId,
    );
    if (
      !ledgerEntry
      || ledgerEntry.status === "Confirm"
      || ledgerEntry.status === "Not Completed"
    ) {
      entry.state = { kind: "closed", code: "terminal" };
      return rejected(parsed, "terminal");
    }
    if (parsed.text.length > ARO_REPLY_MAX_CHARS) {
      return rejected(parsed, "oversize");
    }

    entry.state = { kind: "consumed" };
    const sink = this.sink;
    try {
      if (!sink || await sink({
        type: "handoffReply",
        requestId: parsed.requestId,
        text: parsed.text,
      }) !== true) {
        return rejected(parsed, "disposed");
      }
    } catch {
      return rejected(parsed, "disposed");
    }
    return {
      ok: true,
      requestId: parsed.requestId,
      textLength: parsed.text.length,
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.sink = undefined;
    this.closePending("disposed");
  }

  private closePending(code: "disposed"): void {
    for (const entry of this.entries.values()) {
      if (entry.state.kind === "pending") {
        entry.state = { kind: "closed", code };
      }
    }
  }
}

function digestReplyToken(replyToken: string): Buffer {
  return createHash("sha256").update(replyToken, "utf8").digest();
}

function parseReplyInput(input: unknown): AroReplyToolInput | undefined {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return undefined;
  }
  const candidate = input as Record<string, unknown>;
  const keys = Object.keys(candidate);
  if (
    keys.length !== 3
    || !keys.every((key) => key === "requestId" || key === "replyToken" || key === "text")
    || typeof candidate.requestId !== "string"
    || !ARO_REPLY_REQUEST_ID_PATTERN.test(candidate.requestId)
    || typeof candidate.replyToken !== "string"
    || !ARO_REPLY_TOKEN_PATTERN.test(candidate.replyToken)
    || typeof candidate.text !== "string"
    || candidate.text.length === 0
  ) {
    return undefined;
  }
  return {
    requestId: candidate.requestId,
    replyToken: candidate.replyToken,
    text: candidate.text,
  };
}

function rejected(
  input: AroReplyToolInput,
  code: Extract<AroReplyInboxResult, { ok: false }>["code"],
): Extract<AroReplyInboxResult, { ok: false }> {
  return {
    ok: false,
    code,
    requestId: input.requestId,
    textLength: input.text.length,
  };
}

function getReplyTextLength(input: unknown): number {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return 0;
  const text = (input as Record<string, unknown>).text;
  return typeof text === "string" ? text.length : 0;
}

function canonicalizeHandoff(value: unknown): HandoffLedgerEntry | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return undefined;
  }
  const candidate = value as Record<string, unknown>;
  if (typeof candidate.id !== "string" || candidate.id.trim().length === 0) {
    return undefined;
  }
  if (
    candidate.status !== "Awaiting confirmation"
    && candidate.status !== "Confirm"
    && candidate.status !== "Not Completed"
  ) {
    return undefined;
  }
  if (!isCanonicalTimestamp(candidate.handedOffAt)) {
    return undefined;
  }

  if (candidate.status === "Awaiting confirmation") {
    if (candidate.confirmedAt !== undefined) return undefined;
    return Object.freeze({
      id: candidate.id,
      status: candidate.status,
      handedOffAt: candidate.handedOffAt,
    });
  }

  if (!isCanonicalTimestamp(candidate.confirmedAt)) return undefined;
  return Object.freeze({
    id: candidate.id,
    status: candidate.status,
    handedOffAt: candidate.handedOffAt,
    confirmedAt: candidate.confirmedAt,
  });
}

function isCanonicalTimestamp(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const parsed = new Date(value);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString() === value;
}
