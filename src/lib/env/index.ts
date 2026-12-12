import { z } from "zod";
import { ConfigurationError } from "@/lib/errors/app-error";

const postgresUrlSchema = z
  .string()
  .min(1, "DATABASE_URL is required")
  .refine(
    (value) => value.startsWith("postgres://") || value.startsWith("postgresql://"),
    "DATABASE_URL must start with postgres:// or postgresql://"
  );

export const databaseEnvSchema = z.object({
  DATABASE_URL: postgresUrlSchema,
});

export const authEnvSchema = z.object({
  BETTER_AUTH_SECRET: z
    .string()
    .min(32, "BETTER_AUTH_SECRET must be at least 32 characters"),
  BETTER_AUTH_URL: z
    .string()
    .url("BETTER_AUTH_URL must be a valid absolute URL"),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
});

export const emailEnvSchema = z.object({
  RESEND_API_KEY: z
    .string()
    .min(1, "RESEND_API_KEY is required")
    .refine(
      (value) => value.startsWith("re_"),
      "RESEND_API_KEY must start with re_"
    ),
  EMAIL_FROM: z
    .string()
    .min(3, "EMAIL_FROM is required")
    .refine(
      (value) => value.includes("@"),
      "EMAIL_FROM must contain a valid sender email address"
    ),
});

export const serverEnvSchema = databaseEnvSchema
  .merge(authEnvSchema)
  .merge(emailEnvSchema);

export type DatabaseEnv = z.infer<typeof databaseEnvSchema>;
export type AuthEnv = z.infer<typeof authEnvSchema>;
export type EmailEnv = z.infer<typeof emailEnvSchema>;
export type ServerEnv = z.infer<typeof serverEnvSchema>;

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
  const result = serverEnvSchema.safeParse(source);
  if (!result.success) {
    throw new ConfigurationError(
      `Invalid server environment configuration: ${formatZodIssues(result.error)}`
    );
  }
  return result.data;
}

export function getEnvReadiness(
  source: Record<string, string | undefined> = process.env
): {
  databaseConfigured: boolean;
  authConfigured: boolean;
  emailConfigured: boolean;
} {
  return {
    databaseConfigured: databaseEnvSchema.safeParse(source).success,
    authConfigured: authEnvSchema.safeParse(source).success,
    emailConfigured: emailEnvSchema.safeParse(source).success,
  };
}
