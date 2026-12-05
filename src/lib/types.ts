export type ItemKind = "note" | "webpage" | "document" | "image" | "dataset";
export type ProcessingState = "ready" | "processing" | "failed";
export type Zone = "archive" | "library" | "workspace";

export interface SourceRef {
  type: "manual" | "browser_capture" | "file_upload" | "api";
  label: string;
  uri?: string;
}

export interface RevisionSummary {
  id: string;
  createdAt: number;
  changeType: "create" | "update" | "append" | "import" | "restore";
  summary: string;
  author: string;
  format: "text/markdown" | "application/json" | "text/plain";
}

export interface ItemSummary {
  id: string;
  title: string;
  kind: ItemKind;
  zone: Zone;
  status: "active" | "archived" | "deleted";
  processingState: ProcessingState;
  source: SourceRef;
  collection?: string;
  collectionId?: string;
  tags: string[];
  excerpt: string;
  createdAt: number;
  updatedAt: number;
}

export interface Collection {
  id: string;
  name: string;
  description?: string;
  itemCount: number;
  createdAt: number;
  updatedAt: number;
}

export interface ItemDetail extends ItemSummary {
  currentRevisionId?: string;
  currentContentHash?: string;
  content: string;
  revisions: RevisionSummary[];
  relations: Array<{ id: string; title: string; kind: ItemKind; relation: string }>;
}

export type AgentScope =
  | "vault:read"
  | "capture:create"
  | "vault:propose"
  | "vault:write"
  | "export:create";

export interface AgentTokenRecord {
  id: string;
  name: string;
  prefix: string;
  scopes: AgentScope[];
  createdAt: number;
  expiresAt: number;
  lastUsedAt?: number;
}

export interface AgentAccessSummary {
  configured: boolean;
  demo: boolean;
  tokens: AgentTokenRecord[];
  mcpUrl: string;
  error?: string;
}

export type OAuthGrantScope = "vault:read" | "vault:propose" | "vault:write" | "offline_access";

export type ProposalTool = "capture_note" | "update_content" | "update_item" | "restore_revision";

export type ProposalStatus = "proposed" | "applied" | "rejected" | "conflict" | "expired";

export type WritePolicy = "direct" | "review" | "none";

export interface ProposalSummary {
  id: string;
  tool: ProposalTool;
  status: ProposalStatus;
  targetItemId?: string;
  targetTitle: string;
  actorName: string;
  createdAt: number;
  expiresAt: number;
}

export interface ProposalPreviewField {
  name: "title" | "tags" | "collection";
  before: string;
  after: string;
}

export interface ProposalPreview {
  before?: string;
  after?: string;
  fields?: ProposalPreviewField[];
  currentRevisionId?: string;
  stale: boolean;
  truncated: boolean;
}

export interface ProposalDetail extends ProposalSummary {
  baseRevisionId?: string;
  resultItemId?: string;
  resultRevisionId?: string;
  decidedAt?: number;
  decisionNote?: string;
  changeSummary?: string;
  preview: ProposalPreview;
}

export interface ProposalApproval {
  proposal: ProposalDetail;
  itemId: string;
  revisionId?: string;
}

export interface OAuthGrantSummary {
  id: string;
  clientId: string;
  clientName?: string;
  scopes: OAuthGrantScope[];
  createdAt: number;
  lastUsedAt?: number;
}

export interface ItemRelation {
  id: string;
  title: string;
  kind: ItemKind;
  relation: string;
  direction: "incoming" | "outgoing";
}

export interface ContextItem {
  itemId: string;
  revisionId: string;
  title: string;
  kind: ItemKind;
  zone: Zone;
  content: string;
  contentHash: string;
  sourceUri?: string;
  updatedAt: number;
  relation?: string;
}

export interface ContextCitation {
  itemId: string;
  revisionId: string;
  contentHash: string;
  sourceUri?: string;
  readAt: number;
}

export interface ContextPackage {
  query: string;
  items: ContextItem[];
  citations: ContextCitation[];
  tokenEstimate: number;
  truncated: boolean;
  excludedCount: number;
}

export interface InboxJob {
  id: string;
  itemId: string;
  title: string;
  status: "queued" | "processing" | "failed";
  message?: string;
  createdAt: number;
}

export interface Viewer {
  id: string;
  name: string;
  email: string;
  demo: boolean;
}

export interface VaultStats {
  total: number;
  notes: number;
  webpages: number;
  documents: number;
  images: number;
  datasets: number;
  failed: number;
  lastUpdatedAt: number;
}

export type SetupStepId =
  | "connection"
  | "account"
  | "database"
  | "schema"
  | "bucket"
  | "vault"
  | "agentStore";

export type SetupStepStatus = "ready" | "action_required" | "blocked" | "pending";

export type SetupAction = "create-database" | "apply-schema" | "create-bucket" | "initialize-vault";

export interface SetupStep {
  id: SetupStepId;
  status: SetupStepStatus;
  blocking: boolean;
  action?: SetupAction;
  resource?: string;
  message?: string;
}

export interface WorkspaceReadiness {
  ready: boolean;
  progress: { ready: number; total: number };
  steps: SetupStep[];
}

export interface SetupAccount {
  id: string;
  name: string;
}

export interface WorkspaceSetup {
  demo: boolean;
  configured: boolean;
  viewer: Viewer | null;
  account: SetupAccount | null;
  accounts: SetupAccount[];
  selectionReady: boolean;
  readiness: WorkspaceReadiness | null;
  error?: string;
}
