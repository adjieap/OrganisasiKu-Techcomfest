import "server-only";

export interface LogContext {
  readonly route?: string;
  readonly method?: string;
  readonly code?: string;
  readonly statusCode?: number;
  readonly [key: string]: unknown;
}

const SENSITIVE_KEY_PATTERN =
  /(secret|password|token|apikey|api_key|authorization|cookie|database_url|connectionstring|credential)/i;

const SECRET_VALUE_PATTERNS: readonly RegExp[] = [
  /postgres(?:ql)?:\/\/[^\s"']+/gi,
  /\bre_[A-Za-z0-9_-]{4,}\b/g,
  /Bearer\s+[A-Za-z0-9._-]+/gi,
];

const MAX_SANITIZE_DEPTH = 8;

export function redactSensitiveString(input: string): string {
  let sanitized = input;
  for (const pattern of SECRET_VALUE_PATTERNS) {
    sanitized = sanitized.replace(pattern, "[REDACTED]");
  }
  return sanitized;
}

function sanitizeLogValue(value: unknown, depth: number): unknown {
  if (depth > MAX_SANITIZE_DEPTH) {
    return "[TRUNCATED]";
  }
  if (typeof value === "string") {
    return redactSensitiveString(value);
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeLogValue(item, depth + 1));
  }
  if (value && typeof value === "object") {
    return sanitizeLogContext(value as Record<string, unknown>, depth + 1);
  }
  return value;
}

export function sanitizeLogContext(
  context: Record<string, unknown>,
  depth = 0
): Record<string, unknown> {
  if (depth > MAX_SANITIZE_DEPTH) {
    return { truncated: true };
  }
  const sanitized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(context)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      sanitized[key] = "[REDACTED]";
    } else {
      sanitized[key] = sanitizeLogValue(value, depth + 1);
    }
  }
  return sanitized;
}

export interface ErrorLogEntry {
  readonly level: "error";
  readonly timestamp: string;
  readonly event: string;
  readonly errorName: string;
  readonly message: string;
  readonly context: Record<string, unknown>;
}

/**
 * Structured server-side error logger that recursively strips sensitive keys
 * and secret patterns (Postgres URLs, Resend keys, Bearer tokens) across nested
 * objects and arrays before writing output.
 */
export function logServerError(
  event: string,
  error: unknown,
  context: LogContext = {},
  sink: (line: string) => void = (line) => console.error(line)
): ErrorLogEntry {
  const errorName = error instanceof Error ? error.name : "UnknownError";
  const rawMessage =
    error instanceof Error ? error.message : "Unexpected non-Error thrown";

  const entry: ErrorLogEntry = {
    level: "error",
    timestamp: new Date().toISOString(),
    event,
    errorName,
    message: redactSensitiveString(rawMessage),
    context: sanitizeLogContext(context),
  };

  sink(JSON.stringify(entry));
  return entry;
}
