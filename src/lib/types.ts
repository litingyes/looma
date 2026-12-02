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
  tags: string[];
  excerpt: string;
  createdAt: number;
  updatedAt: number;
}

export interface ItemDetail extends ItemSummary {
  currentRevisionId?: string;
  content: string;
  revisions: RevisionSummary[];
  relations: Array<{ id: string; title: string; kind: ItemKind; relation: string }>;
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
