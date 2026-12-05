export class OAuthError extends Error {
  readonly status: number;
  readonly error: string;
  readonly description: string;
  readonly headers: Record<string, string>;

  constructor(
    status: number,
    error: string,
    description: string,
    options: { headers?: Record<string, string> } = {},
  ) {
    super(description);
    this.name = "OAuthError";
    this.status = status;
    this.error = error;
    this.description = description;
    this.headers = options.headers ?? {};
  }
}

export function oauthErrorBody(error: OAuthError) {
  return {
    error: error.error,
    error_description: error.description,
  };
}

export function isOAuthError(value: unknown): value is OAuthError {
  return value instanceof OAuthError;
}

export function oauthStoreUnavailable() {
  return new OAuthError(
    503,
    "temporarily_unavailable",
    "LOOMA_KV is not configured. Run `wrangler kv namespace create looma-kv` and add the binding.",
  );
}
