import * as vscode from "vscode";
import {
  ChangeProposal,
  DiscoveryResult,
  HandoffLedgerEntry,
  MutationRecord,
} from "./types";

const DISCOVERY_KEY = "aroEvolution.discovery";
const PROPOSALS_KEY = "aroEvolution.proposals";
const MUTATIONS_KEY = "aroEvolution.mutations";
const HANDOFFS_KEY = "aroEvolution.handoffs";
const HANDOFF_LIMIT = 50;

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
