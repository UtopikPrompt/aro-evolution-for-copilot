import * as vscode from "vscode";
import { ChangeProposal, DiscoveryResult, MutationRecord } from "./types";

const DISCOVERY_KEY = "aroEvolution.discovery";
const PROPOSALS_KEY = "aroEvolution.proposals";
const MUTATIONS_KEY = "aroEvolution.mutations";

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
}
