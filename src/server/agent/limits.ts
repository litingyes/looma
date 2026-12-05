import { ApiError } from "../errors";

export const MAX_WRITE_BYTES = 256 * 1024;
export const MAX_TITLE_LENGTH = 200;
export const MAX_CHANGE_SUMMARY_LENGTH = 200;
export const MAX_TAGS = 20;
export const MAX_COLLECTION_LENGTH = 80;
export const MAX_PREVIEW_BYTES = 64 * 1024;
export const PROPOSAL_TTL_DAYS = 7;
export const WRITES_PER_HOUR = 30;

export function utf8Bytes(value: string) {
  return new TextEncoder().encode(value).length;
}

export function assertWriteContent(content: string) {
  if (content.length === 0) {
    throw new ApiError(400, "invalid_content", "Content is required.");
  }
  if (utf8Bytes(content) > MAX_WRITE_BYTES) {
    throw new ApiError(400, "payload_too_large", "Content is larger than 256KB.", {
      limitBytes: MAX_WRITE_BYTES,
    });
  }
}

export function normalizeTitle(value: string | undefined) {
  return (value ?? "").trim().slice(0, MAX_TITLE_LENGTH);
}

export function normalizeChangeSummary(value: string | undefined, fallback: string) {
  const summary = (value ?? "").replace(/\s+/g, " ").trim();
  return summary ? summary.slice(0, MAX_CHANGE_SUMMARY_LENGTH) : fallback;
}

export function normalizeCollection(value: string | null | undefined) {
  if (value === null) return null;
  const name = (value ?? "").trim().slice(0, MAX_COLLECTION_LENGTH);
  return name || null;
}

export function truncatePreview(value: string) {
  const bytes = new TextEncoder().encode(value);
  if (bytes.length <= MAX_PREVIEW_BYTES) {
    return { content: value, truncated: false };
  }
  return {
    content: new TextDecoder().decode(bytes.slice(0, MAX_PREVIEW_BYTES)),
    truncated: true,
  };
}
