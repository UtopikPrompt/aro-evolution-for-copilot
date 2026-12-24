export type CapabilityKind = "instruction" | "agent" | "skill" | "tool";

export interface DiscoveredCapability {
  kind: CapabilityKind;
  name: string;
  description: string;
  relativePath: string;
  absolutePath: string;
  source: "workspace-file";
}

export interface DiscoveryResult {
  workspaceFolders: string[];
  capabilities: DiscoveredCapability[];
  scannedFiles: number;
  scannedPaths: string[];
  generatedAt: string;
}

export interface RouteResult {
  intent: "discovery" | "explanation" | "change" | "status";
  summary: string;
  explanation: string;
  matchedCapabilities: string[];
  confidence: "deterministic";
}

export interface ChangeProposal {
  id: string;
  absolutePath: string;
  relativePath: string;
  content: string;
  contentSha256: string;
  preview: string;
  existed: boolean;
  preChangeExisted: boolean;
  preChangeContentBase64: string | null;
  preChangeSha256: string;
  state: "proposed" | "approved" | "applied" | "rejected";
  createdAt: string;
  approvedAt?: string;
  approvalDigest?: string;
}

export interface MutationRecord {
  id: string;
  absolutePath: string;
  relativePath: string;
  existed: boolean;
  originalContentBase64: string | null;
  proposedContentBase64: string;
  preChangeSha256: string;
  postChangeSha256: string;
  postChangeExisted: boolean;
  appliedAt: string;
  verified: boolean;
}

export interface RollbackResult {
  success: boolean;
  observedExisted: boolean;
  observedDigest: string | null;
  expectedDigest: string | null;
  expectedExisted: boolean;
  error?: string;
}

export type HandoffLedgerStatus =
  | "Awaiting confirmation"
  | "Confirm"
  | "Not Completed";

export interface HandoffLedgerEntry {
  id: string;
  status: HandoffLedgerStatus;
  handedOffAt: string;
  confirmedAt?: string;
}
