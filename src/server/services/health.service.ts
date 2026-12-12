import "server-only";

export interface PublicHealthStatus {
  readonly status: "ok";
}

/**
 * Returns a minimal generic liveness payload without exposing internal phase
 * names, database readiness, configuration booleans, or infrastructure details.
 */
export function getPublicHealth(): PublicHealthStatus {
  return { status: "ok" };
}
