import { isApiError } from "./errors";

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export function apiErrorBody(error: unknown): { status: number; body: ApiErrorBody } {
  if (isApiError(error)) {
    return {
      status: error.status,
      body: {
        error: {
          code: error.code,
          message: error.message,
          ...(error.details === undefined ? {} : { details: error.details }),
        },
      },
    };
  }

  console.error(error);
  return {
    status: 500,
    body: {
      error: {
        code: "internal_error",
        message: "Internal server error.",
      },
    },
  };
}

export function toErrorResponse(error: unknown): Response {
  const { status, body } = apiErrorBody(error);
  return Response.json(body, { status });
}
