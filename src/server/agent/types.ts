import type { AgentScope, AgentTokenRecord, Viewer } from "@/lib/types";
import type { RequestContext } from "../context";

export interface AgentSelection {
  cloudflareAccountId: string;
  accountName?: string;
  vaultId: string;
  databaseId?: string;
  bucketName?: string;
}

export interface OAuthTokenBinding {
  clientId: string;
  grantId: string;
  audience: string;
}

export interface StoredAgentToken {
  v: 1;
  id: string;
  name: string;
  secretHash: string;
  userId: string;
  selection: AgentSelection;
  scopes: AgentScope[];
  createdAt: number;
  expiresAt: number;
  lastUsedAt?: number;
  revokedAt?: number;
  cookies: string;
  /** Present when this record is an MCP OAuth access token. */
  oauth?: OAuthTokenBinding;
}

export interface AgentIdentity {
  record: StoredAgentToken;
  viewer: Viewer;
  context: RequestContext;
  cookieSink: string[];
  /**
   * Stable principal used to own proposals. Manual tokens use the token id;
   * OAuth uses the grant id, because access tokens rotate hourly.
   */
  ownerId: string;
}

export interface CreateAgentTokenInput {
  name: string;
  scopes: AgentScope[];
  expiresInDays: number;
}

export interface AgentTokenStore {
  get(id: string): Promise<StoredAgentToken | null>;
  put(record: StoredAgentToken, ttlSeconds: number): Promise<void>;
  list(): Promise<StoredAgentToken[]>;
}

export interface AgentSearchInput {
  query: string;
  kind?: string;
  tags?: string[];
  collection?: string;
  since?: number;
  limit?: number;
  offset?: number;
}

export interface AgentListInput {
  kind?: string;
  collection?: string;
  tags?: string[];
  updatedSince?: number;
  limit?: number;
  cursor?: string;
}

export interface AgentRevisionInput {
  itemId: string;
  limit?: number;
}

export interface AgentProposalListInput {
  status?: string;
  limit?: number;
}

export interface AgentReadInput {
  itemId: string;
  revisionId?: string;
  maxBytes?: number;
}

export interface AgentContextInput {
  query: string;
  maxTokens?: number;
  kinds?: string[];
  tags?: string[];
  collection?: string;
  since?: number;
}

export interface AgentRelationsInput {
  itemId: string;
  direction?: "incoming" | "outgoing" | "both";
}

export interface AgentSearchHit {
  itemId: string;
  title: string;
  kind: string;
  zone: string;
  snippet: string;
  updatedAt: number;
  sourceUri?: string;
  tags: string[];
}

export interface AgentReadItem {
  itemId: string;
  title: string;
  kind: string;
  zone: string;
  revisionId: string;
  currentRevisionId?: string;
  contentFormat: string;
  content: string;
  contentHash: string;
  sourceUri?: string;
  updatedAt: number;
  contentBytes: number;
  truncated: boolean;
  contentUnavailable: boolean;
}

export interface AgentOverview {
  vaultId: string;
  vaultName: string;
  counts: {
    total: number;
    notes: number;
    webpages: number;
    documents: number;
    images: number;
    datasets: number;
    failed: number;
    lastUpdatedAt: number;
  };
  capabilities: {
    kinds: string[];
    search: { engine: string; cjkFallback: string };
    limits: {
      searchResults: number;
      readBytes: number;
      contextTokens: number;
      contextBytes: number;
    };
    scopes: string[];
    writePolicy: "direct" | "review" | "none";
    capturePolicy: "direct" | "review" | "none";
  };
  pendingProposals: number;
  collections: Array<{ id: string; name: string; itemCount: number }>;
  generatedAt: number;
}

export const AGENT_SCOPE_READ: AgentScope = "vault:read";
export const AGENT_SCOPE_CAPTURE: AgentScope = "capture:create";
export const AGENT_SCOPE_PROPOSE: AgentScope = "vault:propose";
export const AGENT_SCOPE_WRITE: AgentScope = "vault:write";
export const AGENT_SCOPE_EXPORT: AgentScope = "export:create";
export const AGENT_ALLOWED_SCOPES: AgentScope[] = [
  AGENT_SCOPE_READ,
  AGENT_SCOPE_CAPTURE,
  AGENT_SCOPE_PROPOSE,
  AGENT_SCOPE_WRITE,
  AGENT_SCOPE_EXPORT,
];

export function agentOwnerId(record: StoredAgentToken): string {
  return record.oauth ? `grant:${record.oauth.grantId}` : `token:${record.id}`;
}

export function agentWritePolicy(scopes: AgentScope[]): "direct" | "review" | "none" {
  if (scopes.includes(AGENT_SCOPE_WRITE)) return "direct";
  if (scopes.includes(AGENT_SCOPE_PROPOSE)) return "review";
  return "none";
}

export function toAgentTokenRecord(record: StoredAgentToken): AgentTokenRecord {
  return {
    id: record.id,
    name: record.name,
    prefix: `looma_agent_${record.id}…`,
    scopes: record.scopes,
    createdAt: record.createdAt,
    expiresAt: record.expiresAt,
    lastUsedAt: record.lastUsedAt,
  };
}
