import "server-only";
import { headers } from "next/headers";
import { getAuth } from "@/lib/auth/config";
import { UnauthorizedError } from "@/lib/errors/app-error";
import type { AuthenticatedActor } from "@/types/domain";

export interface ServerSessionResult {
  readonly actor: AuthenticatedActor;
  readonly sessionId: string;
  readonly expiresAt: Date;
}

/**
 * Retrieves the authenticated user session on the server using incoming
 * Next.js request headers. Returns null when unauthenticated.
 */
export async function getServerSession(): Promise<ServerSessionResult | null> {
  const auth = getAuth();
  const result = await auth.api.getSession({
    headers: await headers(),
  });

  if (!result?.user || !result.session) {
    return null;
  }

  return {
    actor: {
      userId: result.user.id,
      email: result.user.email,
      name: result.user.name,
    },
    sessionId: result.session.id,
    expiresAt: new Date(result.session.expiresAt),
  };
}

/**
 * Enforces an authenticated server session and throws UnauthorizedError otherwise.
 */
export async function requireServerSession(): Promise<ServerSessionResult> {
  const session = await getServerSession();
  if (!session) {
    throw new UnauthorizedError("You must be signed in to access this resource.");
  }
  return session;
}
