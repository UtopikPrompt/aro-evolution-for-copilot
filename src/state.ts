import * as vscode from "vscode";
import {
  ChangeProposal,
  DiscoveryResult,
  MutationRecord,
} from "./types";

const DISCOVERY_KEY = "aroEvolution.discovery";
const PROPOSALS_KEY = "aroEvolution.proposals";
const MUTATIONS_KEY = "aroEvolution.mutations";
const HUB_DIRECT_LM_OUTCOMES_KEY = "aroEvolution.hubDirectLmOutcomes";
const HUB_DIRECT_LM_OUTCOME_LIMIT = 20;
const HUB_DIRECT_LM_FIELD_LIMIT = 256;
const HUB_DIRECT_LM_RUN_ID_PATTERN = /^hub-[0-9a-f-]{36}$/;
const HUB_DIRECT_LM_ERROR_CODE_PATTERN = /^[a-z_]{1,64}$/;

export type HubDirectLmRunStatus =
  | "running"
  | "completed"
  | "failed"
  | "cancelled"
  | "unknown";

export type HubDirectLmErrorCode =
  | "persistence_failed"
  | "model_not_configured"
  | "model_selection_failed"
  | "model_not_exact"
  | "tool_unavailable"
  | "no_permissions"
  | "model_not_found"
  | "blocked"
  | "request_failed"
  | "response_timeout"
  | "tool_call_rejected"
  | "tool_limit_exceeded"
  | "tool_failed";

/** Durable outcome of one Hub run. Never add prompt, response, or tool content. */
export interface HubDirectLmOutcome {
  runId: string;
  status: HubDirectLmRunStatus;
  startedAt: string;
  finishedAt?: string;
  modelVendor: string;
  modelId: string;
  errorCode?: HubDirectLmErrorCode;
  toolCallCount: number;
}

/** Receives the run history after each write, and whether that write succeeded. */
type HubRunHistoryListener = (outcomes: HubDirectLmOutcome[], saved: boolean) => void;

export class DurableState {
  // Outcome writes run one at a time so that none is computed from a stale list.
  private hubOutcomeWrites: Promise<void> = Promise.resolve();
  private readonly hubRunHistoryListeners = new Set<HubRunHistoryListener>();
  // Kept for a Hub that opens after a write has already failed.
  private hubOutcomeSaved = true;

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

  /** Newest first, bounded to the last 20 Hub runs. */
  getHubDirectLmOutcomes(): HubDirectLmOutcome[] {
    const persisted = this.workspaceState.get<unknown>(HUB_DIRECT_LM_OUTCOMES_KEY, []);
    if (!Array.isArray(persisted)) return [];
    return persisted
      .map((entry) => canonicalizeHubDirectLmOutcome(entry))
      .filter((entry): entry is HubDirectLmOutcome => entry !== undefined)
      .slice(0, HUB_DIRECT_LM_OUTCOME_LIMIT);
  }

  /** Waits for earlier writes, including activation reconciliation, before reading. */
  async readHubDirectLmHistory(): Promise<{ outcomes: HubDirectLmOutcome[]; saved: boolean }> {
    await this.hubOutcomeWrites;
    return { outcomes: this.getHubDirectLmOutcomes(), saved: this.hubOutcomeSaved };
  }

  /** The listener must not throw. */
  connectHubRunHistory(listener: HubRunHistoryListener): { dispose(): void } {
    this.hubRunHistoryListeners.add(listener);
    return {
      dispose: () => {
        this.hubRunHistoryListeners.delete(listener);
      },
    };
  }

  /** The first terminal status saved for a run is final. */
  saveHubDirectLmOutcome(outcome: HubDirectLmOutcome): Promise<void> {
    return this.writeHubDirectLmOutcomes((outcomes) => {
      const index = outcomes.findIndex((entry) => entry.runId === outcome.runId);
      if (index < 0) return [outcome, ...outcomes];
      if (outcomes[index].status !== "running") return undefined;
      return outcomes.map((entry, position) => position === index ? outcome : entry);
    });
  }

  /** Activation only: a run persisted as running did not finish. It is never replayed. */
  reconcileHubDirectLmOutcomes(): Promise<void> {
    return this.writeHubDirectLmOutcomes((outcomes) => {
      if (!outcomes.some((entry) => entry.status === "running")) return undefined;
      const finishedAt = new Date().toISOString();
      return outcomes.map((entry): HubDirectLmOutcome =>
        entry.status === "running" ? { ...entry, status: "unknown", finishedAt } : entry
      );
    });
  }

  private writeHubDirectLmOutcomes(
    change: (outcomes: HubDirectLmOutcome[]) => HubDirectLmOutcome[] | undefined,
  ): Promise<void> {
    const write = this.hubOutcomeWrites.then(async () => {
      const next = change(this.getHubDirectLmOutcomes());
      if (next) await this.persistHubDirectLmOutcomes(next);
    });
    // The queue continues after a failed write; the caller still receives the failure.
    this.hubOutcomeWrites = write.then(
      () => this.notifyHubRunHistory(true),
      () => this.notifyHubRunHistory(false),
    );
    return write;
  }

  private notifyHubRunHistory(saved: boolean): void {
    this.hubOutcomeSaved = saved;
    const outcomes = this.getHubDirectLmOutcomes();
    for (const listener of this.hubRunHistoryListeners) listener(outcomes, saved);
  }

  private async persistHubDirectLmOutcomes(outcomes: HubDirectLmOutcome[]): Promise<void> {
    const canonical = outcomes
      .map((entry) => canonicalizeHubDirectLmOutcome(entry))
      .filter((entry): entry is HubDirectLmOutcome => entry !== undefined)
      .slice(0, HUB_DIRECT_LM_OUTCOME_LIMIT);
    await this.workspaceState.update(HUB_DIRECT_LM_OUTCOMES_KEY, canonical);
  }
}

function isCanonicalTimestamp(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const parsed = new Date(value);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString() === value;
}

/** Rebuilds the record from known keys only, so nothing else can be persisted. */
function canonicalizeHubDirectLmOutcome(value: unknown): HubDirectLmOutcome | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return undefined;
  }
  const {
    runId,
    status,
    startedAt,
    finishedAt,
    modelVendor,
    modelId,
    errorCode,
    toolCallCount,
  } = value as Record<string, unknown>;
  if (typeof runId !== "string" || !HUB_DIRECT_LM_RUN_ID_PATTERN.test(runId)) {
    return undefined;
  }
  if (
    status !== "running"
    && status !== "completed"
    && status !== "failed"
    && status !== "cancelled"
    && status !== "unknown"
  ) {
    return undefined;
  }
  if (!isCanonicalTimestamp(startedAt)) return undefined;
  if (finishedAt !== undefined && !isCanonicalTimestamp(finishedAt)) return undefined;
  if (typeof modelVendor !== "string" || typeof modelId !== "string") return undefined;
  if (
    errorCode !== undefined
    && (typeof errorCode !== "string" || !HUB_DIRECT_LM_ERROR_CODE_PATTERN.test(errorCode))
  ) {
    return undefined;
  }
  if (
    typeof toolCallCount !== "number"
    || !Number.isSafeInteger(toolCallCount)
    || toolCallCount < 0
  ) {
    return undefined;
  }
  return Object.freeze({
    runId,
    status,
    startedAt,
    ...(finishedAt === undefined ? {} : { finishedAt }),
    modelVendor: modelVendor.slice(0, HUB_DIRECT_LM_FIELD_LIMIT),
    modelId: modelId.slice(0, HUB_DIRECT_LM_FIELD_LIMIT),
    ...(errorCode === undefined ? {} : { errorCode: errorCode as HubDirectLmErrorCode }),
    toolCallCount,
  });
}
