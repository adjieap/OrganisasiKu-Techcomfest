import "server-only";
import { databaseEnvSchema, authEnvSchema } from "@/lib/env";

export type AppRuntimeMode = "production_auth" | "local_demo";

/**
 * Resolves the explicit server runtime mode:
 * - In `NODE_ENV=production`: ALWAYS `production_auth`. Local demo mode can
 *   never be activated in production, and missing credentials fail closed.
 * - In `development`/`test`:
 *   - `ORGANISASIKU_APP_MODE=auth` forces `production_auth` (never falls back).
 *   - `ORGANISASIKU_APP_MODE=demo` forces `local_demo`.
 *   - When unset, enters `production_auth` if both valid `DATABASE_URL` and
 *     `BETTER_AUTH_SECRET`/`BETTER_AUTH_URL` are present; otherwise `local_demo`
 *     so local UI evaluation works without provisioning Neon.
 */
export function resolveAppRuntimeMode(
  source: Record<string, string | undefined> = process.env
): AppRuntimeMode {
  const nodeEnv = source.NODE_ENV ?? "development";
  if (nodeEnv === "production") {
    return "production_auth";
  }

  const explicit = source.ORGANISASIKU_APP_MODE?.trim().toLowerCase();
  if (explicit === "auth" || explicit === "production") {
    return "production_auth";
  }
  if (explicit === "demo") {
    return "local_demo";
  }

  const dbOk = databaseEnvSchema.safeParse(source).success;
  const authOk = authEnvSchema.safeParse(source).success;
  if (dbOk && authOk) {
    return "production_auth";
  }

  return "local_demo";
}
