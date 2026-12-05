import type { ProposalStatus, ProposalTool } from "@/lib/types";

export interface ProposalPayload {
  title?: string;
  content?: string;
  tags?: string[];
  collection?: string | null;
  changeSummary?: string;
  revisionId?: string;
}

export interface StoredProposal {
  id: string;
  vaultId: string;
  ownerId: string;
  tokenId: string;
  actorName: string;
  tool: ProposalTool;
  targetItemId: string | null;
  payload: ProposalPayload;
  baseRevisionId: string | null;
  status: ProposalStatus;
  resultItemId: string | null;
  resultRevisionId: string | null;
  decidedBy: string | null;
  decidedAt: number | null;
  decisionNote: string | null;
  createdAt: number;
  expiresAt: number;
}
