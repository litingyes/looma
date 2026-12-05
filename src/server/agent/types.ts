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
  since?: number;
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
  };
  generatedAt: number;
}

export const AGENT_SCOPE_READ: AgentScope = "vault:read";
export const AGENT_SCOPE_CAPTURE: AgentScope = "capture:create";
export const AGENT_SCOPE_EXPORT: AgentScope = "export:create";
export const AGENT_ALLOWED_SCOPES: AgentScope[] = [
  AGENT_SCOPE_READ,
  AGENT_SCOPE_CAPTURE,
  AGENT_SCOPE_EXPORT,
];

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
