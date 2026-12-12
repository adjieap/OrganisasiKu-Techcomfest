import "server-only";
import { z } from "zod";
import { ConfigurationError } from "@/lib/errors/app-error";

const emailAddressSchema = z.string().email();

const PLACEHOLDER_SECRET_PATTERNS = [
  "replace-with",
  "replace_with",
  "changeme",
  "example",
  "your-secret",
  "your_api_key",
  "placeholder",
] as const;

const PLACEHOLDER_HOSTNAMES = new Set([
  "host",
  "localhost",
  "127.0.0.1",
  "::1",
  "example.com",
  "example.org",
  "example.net",
]);

function isPlaceholderDomainOrHost(hostname: string): boolean {
  const lower = hostname.trim().toLowerCase();
  if (!lower) return true;
  if (PLACEHOLDER_HOSTNAMES.has(lower)) return true;
  if (
    lower.endsWith(".example") ||
    lower.endsWith(".invalid") ||
    lower.endsWith(".local") ||
    lower.endsWith(".example.com") ||
    lower.endsWith(".example.org") ||
    lower.endsWith(".example.net")
  ) {
    return true;
  }
  return false;
}

export function extractEmailAddress(value: string): string {
  const trimmed = value.trim();
  const angleMatch = /^[^<>]*<([^<>]+)>$/.exec(trimmed);
  return angleMatch?.[1]?.trim() ?? trimmed;
}

export function isValidPostgresUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") {
      return false;
    }
    if (!parsed.hostname || parsed.hostname.trim().length === 0) {
      return false;
    }
    const dbName = parsed.pathname.replace(/^\/+/, "").trim();
    if (!dbName) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function isPlaceholderSecret(value: string): boolean {
  const lower = value.toLowerCase();
  return PLACEHOLDER_SECRET_PATTERNS.some((pattern) => lower.includes(pattern));
}

const postgresUrlSchema = z
  .string()
  .min(1, "DATABASE_URL is required")
  .refine(
    isValidPostgresUrl,
    "DATABASE_URL must be a valid PostgreSQL URL with host and database name"
  );

const senderEmailSchema = z
  .string()
  .min(3, "EMAIL_FROM is required")
  .refine(
    (value) => emailAddressSchema.safeParse(extractEmailAddress(value)).success,
    "EMAIL_FROM must contain a valid sender email address (e.g. Name <noreply@domain.com>)"
  );

const trustedOriginsSchema = z
  .string()
  .optional()
  .transform((raw) => {
    if (!raw || !raw.trim()) return [] as string[];
    return raw
      .split(",")
      .map((item) => item.trim())
      .filter((item) => item.length > 0);
  })
  .refine(
    (origins) => origins.every((origin) => z.string().url().safeParse(origin).success),
    "BETTER_AUTH_TRUSTED_ORIGINS must be a comma-separated list of valid absolute URLs"
  );

export const databaseEnvSchema = z
  .object({
    DATABASE_URL: postgresUrlSchema,
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === "production") {
      const parsed = new URL(data.DATABASE_URL);
      if (
        isPlaceholderDomainOrHost(parsed.hostname) ||
        parsed.searchParams.get("sslmode")?.toLowerCase() === "disable"
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["DATABASE_URL"],
          message:
            "Production DATABASE_URL must use a real non-placeholder host and must not disable SSL",
        });
      }
    }
  });

export const authEnvSchema = z
  .object({
    BETTER_AUTH_SECRET: z
      .string()
      .min(32, "BETTER_AUTH_SECRET must be at least 32 characters"),
    BETTER_AUTH_URL: z
      .string()
      .url("BETTER_AUTH_URL must be a valid absolute URL"),
    BETTER_AUTH_TRUSTED_ORIGINS: trustedOriginsSchema,
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === "production") {
      if (isPlaceholderSecret(data.BETTER_AUTH_SECRET)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["BETTER_AUTH_SECRET"],
          message: "Production BETTER_AUTH_SECRET must not use a placeholder value",
        });
      }
      if (!data.BETTER_AUTH_URL.startsWith("https://")) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["BETTER_AUTH_URL"],
          message: "Production BETTER_AUTH_URL must use https://",
        });
      }
      if (
        data.BETTER_AUTH_TRUSTED_ORIGINS.some(
          (origin) => !origin.startsWith("https://")
        )
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["BETTER_AUTH_TRUSTED_ORIGINS"],
          message: "Every production BETTER_AUTH_TRUSTED_ORIGINS entry must use https://",
        });
      }
    }
  });

export const emailEnvSchema = z
  .object({
    RESEND_API_KEY: z
      .string()
      .min(1, "RESEND_API_KEY is required")
      .refine(
        (value) => value.startsWith("re_"),
        "RESEND_API_KEY must start with re_"
      ),
    EMAIL_FROM: senderEmailSchema,
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === "production") {
      if (isPlaceholderSecret(data.RESEND_API_KEY)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["RESEND_API_KEY"],
          message: "Production RESEND_API_KEY must not use a placeholder value",
        });
      }
      const senderDomain = extractEmailAddress(data.EMAIL_FROM).split("@")[1] ?? "";
      if (isPlaceholderDomainOrHost(senderDomain)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["EMAIL_FROM"],
          message:
            "Production EMAIL_FROM must not use a placeholder domain (.example, .invalid, .local)",
        });
      }
    }
  });

export type DatabaseEnv = z.infer<typeof databaseEnvSchema>;
export type AuthEnv = z.infer<typeof authEnvSchema>;
export type EmailEnv = z.infer<typeof emailEnvSchema>;
export type ServerEnv = DatabaseEnv & AuthEnv & EmailEnv;

function formatZodIssues(error: z.ZodError): string {
  return error.issues
    .map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
    .join("; ");
}

export function parseDatabaseEnv(
  source: Record<string, string | undefined> = process.env
): DatabaseEnv {
  const result = databaseEnvSchema.safeParse(source);
  if (!result.success) {
    throw new ConfigurationError(
      `Invalid database environment configuration: ${formatZodIssues(result.error)}`
    );
  }
  return result.data;
}

export function parseAuthEnv(
  source: Record<string, string | undefined> = process.env
): AuthEnv {
  const result = authEnvSchema.safeParse(source);
  if (!result.success) {
    throw new ConfigurationError(
      `Invalid authentication environment configuration: ${formatZodIssues(result.error)}`
    );
  }
  return result.data;
}

export function parseEmailEnv(
  source: Record<string, string | undefined> = process.env
): EmailEnv {
  const result = emailEnvSchema.safeParse(source);
  if (!result.success) {
    throw new ConfigurationError(
      `Invalid email environment configuration: ${formatZodIssues(result.error)}`
    );
  }
  return result.data;
}

export function parseServerEnv(
  source: Record<string, string | undefined> = process.env
): ServerEnv {
  const db = parseDatabaseEnv(source);
  const auth = parseAuthEnv(source);
  const email = parseEmailEnv(source);
  return { ...db, ...auth, ...email };
}
