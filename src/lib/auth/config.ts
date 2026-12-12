import "server-only";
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
 * Better Auth manages ONLY user identity, authentication, sessions, email
 * verification, and password flows. OrganisasiKu's 6-role scoped authorization
 * and invitation policies live separately in src/server/policies/.
 */
export function createAuth({ db, env }: CreateAuthOptions) {
  const isProduction = env.NODE_ENV === "production";

  return betterAuth({
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL,
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: authSchema,
    }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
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

/**
 * Lazily instantiates Better Auth after validating runtime environment variables.
 * Keeps Next.js production builds decoupled from live database/auth credentials.
 */
export function getAuth(): AuthInstance {
  const env = parseAuthEnv();
  const db = getDb();
  return createAuth({ db, env });
}
