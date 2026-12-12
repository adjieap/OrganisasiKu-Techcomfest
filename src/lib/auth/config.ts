import "server-only";
import { createHash } from "node:crypto";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { getDb, type DatabaseClient } from "@/lib/db";
import { authSchema } from "@/lib/db/auth-schema";
import { parseAuthEnv, type AuthEnv } from "@/lib/env";

export interface CreateAuthOptions {
  db: DatabaseClient;
  env: AuthEnv;
}

/**
 * Centralized Better Auth factory.
 *
 * Architectural boundary:
 * - Better Auth manages ONLY user identity, authentication, sessions, and
 *   password auth primitives.
 * - OrganisasiKu's 6-role scoped authorization lives separately in src/server/policies/.
 * - Email verification & password-reset delivery hooks are intentionally NOT
 *   enabled with no-op stubs in Phase 0.1; they will be enabled only once
 *   transactional email delivery is approved and wired in Phase 1+.
 */
export function createAuth({ db, env }: CreateAuthOptions) {
  const isProduction = env.NODE_ENV === "production";
  const baseOrigin = new URL(env.BETTER_AUTH_URL).origin;
  const trustedOrigins = Array.from(
    new Set([baseOrigin, ...env.BETTER_AUTH_TRUSTED_ORIGINS])
  );

  return betterAuth({
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL,
    trustedOrigins,
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: authSchema,
    }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      requireEmailVerification: false,
    },
    session: {
      expiresIn: 60 * 60 * 24 * 7, // 7 days
      updateAge: 60 * 60 * 24, // refresh session daily
    },
    advanced: {
      useSecureCookies: isProduction,
      cookiePrefix: "organisasiku",
    },
    plugins: [
      // nextCookies() must remain the last plugin in Next.js App Router
      nextCookies(),
    ],
  });
}

export type AuthInstance = ReturnType<typeof createAuth>;

interface CachedAuthEntry {
  readonly signature: string;
  readonly db: DatabaseClient;
  readonly instance: AuthInstance;
}

let cachedAuth: CachedAuthEntry | undefined;

function getAuthEnvSignature(env: AuthEnv): string {
  const secretDigest = createHash("sha256")
    .update(env.BETTER_AUTH_SECRET)
    .digest("hex");
  return [
    env.NODE_ENV,
    env.BETTER_AUTH_URL,
    env.BETTER_AUTH_TRUSTED_ORIGINS.join(","),
    secretDigest,
  ].join("|");
}

/**
 * Lazily initializes and caches Better Auth as a singleton after validating
 * runtime environment variables. Automatically invalidates if the auth config,
 * secret digest, or active `getDb()` singleton instance changes (e.g., after
 * `closeDb()` or `DATABASE_URL` rotation), without introducing circular imports.
 */
export function getAuth(): AuthInstance {
  const env = parseAuthEnv();
  const db = getDb();
  const signature = getAuthEnvSignature(env);

  if (cachedAuth && cachedAuth.signature === signature && cachedAuth.db === db) {
    return cachedAuth.instance;
  }

  const instance = createAuth({ db, env });
  cachedAuth = { signature, db, instance };
  return instance;
}

export function resetAuthCache(): void {
  cachedAuth = undefined;
}
