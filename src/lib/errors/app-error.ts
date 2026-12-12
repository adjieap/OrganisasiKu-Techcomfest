export type ErrorCode =
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "VALIDATION_ERROR"
  | "CONFLICT"
  | "CONFIGURATION_ERROR"
  | "INTERNAL_ERROR";

export class AppError extends Error {
  public readonly code: ErrorCode;
  public readonly statusCode: number;
  public readonly exposeMessage: boolean;

  constructor(
    message: string,
    options: {
      code: ErrorCode;
      statusCode: number;
      exposeMessage?: boolean;
      cause?: unknown;
    }
  ) {
    super(message, { cause: options.cause });
    this.name = new.target.name;
    this.code = options.code;
    this.statusCode = options.statusCode;
    this.exposeMessage = options.exposeMessage ?? options.statusCode < 500;
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = "Authentication required.") {
    super(message, { code: "UNAUTHORIZED", statusCode: 401, exposeMessage: true });
  }
}

export class ForbiddenError extends AppError {
  constructor(message = "You do not have permission to perform this action.") {
    super(message, { code: "FORBIDDEN", statusCode: 403, exposeMessage: true });
  }
}

export class NotFoundError extends AppError {
  constructor(message = "Requested resource was not found.") {
    super(message, { code: "NOT_FOUND", statusCode: 404, exposeMessage: true });
  }
}

export class ValidationError extends AppError {
  constructor(message = "Request validation failed.") {
    super(message, { code: "VALIDATION_ERROR", statusCode: 400, exposeMessage: true });
  }
}

export class ConflictError extends AppError {
  constructor(message = "Resource conflict.") {
    super(message, { code: "CONFLICT", statusCode: 409, exposeMessage: true });
  }
}

export class ConfigurationError extends AppError {
  constructor(message = "Server configuration error.") {
    super(message, {
      code: "CONFIGURATION_ERROR",
      statusCode: 500,
      exposeMessage: false,
    });
  }
}

export interface SafeErrorBody {
  error: {
    code: ErrorCode;
    message: string;
  };
}

/**
 * Converts any thrown error into a safe HTTP payload that never exposes
 * stack traces, secrets, or internal configuration details to clients.
 */
export function toSafeErrorPayload(error: unknown): {
  statusCode: number;
  body: SafeErrorBody;
} {
  if (error instanceof AppError) {
    return {
      statusCode: error.statusCode,
      body: {
        error: {
          code: error.code,
          message: error.exposeMessage
            ? error.message
            : "An internal server error occurred.",
        },
      },
    };
  }

  return {
    statusCode: 500,
    body: {
      error: {
        code: "INTERNAL_ERROR",
        message: "An internal server error occurred.",
      },
    },
  };
}

export function toErrorResponse(error: unknown): Response {
  const { statusCode, body } = toSafeErrorPayload(error);
  return Response.json(body, { status: statusCode });
}
