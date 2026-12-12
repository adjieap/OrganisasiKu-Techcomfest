import "server-only";
import { getEnvReadiness } from "@/lib/env";

export interface FoundationHealthStatus {
  readonly status: "ok";
  readonly service: "organisasiku";
  readonly phase: "phase-0-foundation";
  readonly configuration: {
    readonly databaseConfigured: boolean;
    readonly authConfigured: boolean;
    readonly emailConfigured: boolean;
  };
}

/**
 * Returns safe boolean readiness flags without exposing environment values,
 * credentials, or internal connection strings.
 */
export function getFoundationHealth(
  envSource: Record<string, string | undefined> = process.env
): FoundationHealthStatus {
  return {
    status: "ok",
    service: "organisasiku",
    phase: "phase-0-foundation",
    configuration: getEnvReadiness(envSource),
  };
}
