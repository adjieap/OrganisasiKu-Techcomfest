import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { config as loadDotenv } from "dotenv";
import { inArray } from "drizzle-orm";
import { toNextJsHandler } from "better-auth/next-js";
import { createAuth, type AuthInstance } from "@/lib/auth/config";
import type { ServerSessionResult } from "@/lib/auth/session";
import {
  createDbHandle,
  type DatabaseClient,
  type ManagedDatabaseHandle,
} from "@/lib/db";
import { activity } from "@/lib/db/activity-schema";
import { user } from "@/lib/db/auth-schema";
import { activityDocument } from "@/lib/db/document-schema";
import { workspaceInvitation } from "@/lib/db/invitation-schema";
import { activityDivision, activityTask } from "@/lib/db/task-schema";
import { workspace, workspaceMember } from "@/lib/db/workspace-schema";
import { parseAuthEnv, parseDatabaseEnv, type AuthEnv } from "@/lib/env";

/**
 * Immutable expected Neon database name for live integration verification.
 * Intentionally NOT overridable via environment variables (H-1).
 */
export const EXPECTED_INTEGRATION_DB_NAME = "neondb" as const;

export interface ValidatedLiveIntegrationEnv {
  readonly databaseUrl: string;
  readonly expectedDatabaseName: typeof EXPECTED_INTEGRATION_DB_NAME;
  readonly authEnv: AuthEnv;
}

/**
 * Pure, fail-closed validator for live Neon integration tests.
 * Never prints or embeds credentials, passwords, or raw connection strings in errors.
 */
export function validateLiveIntegrationEnv(
  source: Record<string, string | undefined>
): ValidatedLiveIntegrationEnv {
  if (source.RUN_LIVE_DB_TESTS !== "1") {
    throw new Error(
      "Live integration tests are locked by default. Set RUN_LIVE_DB_TESTS=1 explicitly to authorize live Neon execution."
    );
  }

  if (source.NODE_ENV === "production") {
    throw new Error(
      "Live integration tests are prohibited when NODE_ENV=production."
    );
  }

  const dbEnv = parseDatabaseEnv({
    DATABASE_URL: source.DATABASE_URL,
    NODE_ENV: "test",
  });

  const parsedDb = new URL(dbEnv.DATABASE_URL);
  const hostname = parsedDb.hostname.toLowerCase();
  const firstLabel = hostname.split(".")[0] ?? "";
  const dbName = parsedDb.pathname.replace(/^\/+/, "");
  const sslmode = parsedDb.searchParams.get("sslmode")?.toLowerCase() ?? "";

  if (!hostname.endsWith(".neon.tech")) {
    throw new Error(
      "Integration test target rejected: DATABASE_URL host must be a Neon (*.neon.tech) endpoint."
    );
  }

  if (
    !firstLabel.endsWith("-pooler") ||
    firstLabel.length <= "-pooler".length
  ) {
    throw new Error(
      "Integration test target rejected: runtime DATABASE_URL first hostname label must end with -pooler (Neon pooled endpoint), never an unpooled direct URL."
    );
  }

  if (sslmode !== "require") {
    throw new Error(
      "Integration test target rejected: DATABASE_URL must specify sslmode=require."
    );
  }

  if (dbName !== EXPECTED_INTEGRATION_DB_NAME) {
    throw new Error(
      `Integration test target rejected: expected database "${EXPECTED_INTEGRATION_DB_NAME}", got "${dbName || "(empty)"}".`
    );
  }

  const unpooledUrl = source.DATABASE_URL_UNPOOLED?.trim();
  if (unpooledUrl && unpooledUrl === dbEnv.DATABASE_URL) {
    throw new Error(
      "Integration test target rejected: DATABASE_URL must not match DATABASE_URL_UNPOOLED."
    );
  }

  const authEnv = parseAuthEnv({
    BETTER_AUTH_SECRET: source.BETTER_AUTH_SECRET,
    BETTER_AUTH_URL: source.BETTER_AUTH_URL,
    BETTER_AUTH_TRUSTED_ORIGINS: source.BETTER_AUTH_TRUSTED_ORIGINS,
    NODE_ENV: "test",
  });

  return {
    databaseUrl: dbEnv.DATABASE_URL,
    expectedDatabaseName: EXPECTED_INTEGRATION_DB_NAME,
    authEnv,
  };
}

export interface LoadEnvDeps {
  readonly env?: Record<string, string | undefined>;
  readonly loadLocalDotenv?: () => void;
}

/**
 * Enforces invocation-time `RUN_LIVE_DB_TESTS=1` BEFORE loading `.env.local` (M-2)
 * so a value accidentally saved in `.env.local` can never unlock live execution.
 */
export function loadAndAssertLiveIntegrationEnv(
  deps: LoadEnvDeps = {}
): ValidatedLiveIntegrationEnv {
  const envSource = deps.env ?? process.env;

  if (envSource.RUN_LIVE_DB_TESTS !== "1") {
    throw new Error(
      "Live integration tests require explicit invocation-time RUN_LIVE_DB_TESTS=1 before loading .env.local."
    );
  }

  const loadLocal =
    deps.loadLocalDotenv ??
    (() => {
      loadDotenv({
        path: path.resolve(process.cwd(), ".env.local"),
        quiet: true,
        override: false,
      });
    });

  loadLocal();

  return validateLiveIntegrationEnv(envSource);
}

/**
 * Explicit ownership registry for synthetic test records created during a single run.
 *
 * Deletion guarantees (H-2 & F.2.4):
 * - Deletes ONLY exact IDs registered by the current test run.
 * - Never truncates tables or deletes by broad prefix.
 * - Enforces FK-safe order: `activity` -> `workspace_member` -> `workspace` -> `user`
 *   (`activity.created_by_user_id` and `workspace.created_by_user_id` use ON DELETE RESTRICT).
 * - Retains IDs until post-delete verification proves their absence across all
 *   four tables so retries (`dispose()`) can re-attempt any remaining records.
 * - Collects and reports every delete and verification error via AggregateError.
 */
export class TestOwnershipTracker {
  public readonly runId: string;
  private sequence = 0;
  private readonly ownedDocumentIds = new Set<string>();
  private readonly ownedTaskIds = new Set<string>();
  private readonly ownedDivisionIds = new Set<string>();
  private readonly ownedInvitationIds = new Set<string>();
  private readonly ownedActivityIds = new Set<string>();
  private readonly ownedMembershipIds = new Set<string>();
  private readonly ownedWorkspaceIds = new Set<string>();
  private readonly ownedUserIds = new Set<string>();

  constructor(private readonly db: DatabaseClient) {
    this.runId = randomUUID().replace(/-/g, "").slice(0, 10);
  }

  private nextSeq(): number {
    this.sequence += 1;
    return this.sequence;
  }

  public makeSyntheticEmail(label: string): string {
    const clean = label.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 18);
    return `it-${this.runId}-${clean}-${this.nextSeq()}@example.invalid`;
  }

  public makeSyntheticSlug(label: string): string {
    const clean = label.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 18);
    return `it-${this.runId}-${clean}-${this.nextSeq()}`
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 48);
  }

  public trackUser(userId: string): string {
    const id = userId.trim();
    if (!id) throw new Error("Cannot track empty user ID.");
    this.ownedUserIds.add(id);
    return id;
  }

  public trackWorkspace(workspaceId: string): string {
    const id = workspaceId.trim();
    if (!id) throw new Error("Cannot track empty workspace ID.");
    this.ownedWorkspaceIds.add(id);
    return id;
  }

  public trackMembership(membershipId: string): string {
    const id = membershipId.trim();
    if (!id) throw new Error("Cannot track empty membership ID.");
    this.ownedMembershipIds.add(id);
    return id;
  }

  public trackDocument(documentId: string): string {
    const id = documentId.trim();
    if (!id) throw new Error("Cannot track empty document ID.");
    this.ownedDocumentIds.add(id);
    return id;
  }

  public trackTask(taskId: string): string {
    const id = taskId.trim();
    if (!id) throw new Error("Cannot track empty task ID.");
    this.ownedTaskIds.add(id);
    return id;
  }

  public trackDivision(divisionId: string): string {
    const id = divisionId.trim();
    if (!id) throw new Error("Cannot track empty division ID.");
    this.ownedDivisionIds.add(id);
    return id;
  }

  public trackInvitation(invitationId: string): string {
    const id = invitationId.trim();
    if (!id) throw new Error("Cannot track empty invitation ID.");
    this.ownedInvitationIds.add(id);
    return id;
  }

  public trackActivity(activityId: string): string {
    const id = activityId.trim();
    if (!id) throw new Error("Cannot track empty activity ID.");
    this.ownedActivityIds.add(id);
    return id;
  }

  public getTrackedCounts(): {
    documents: number;
    tasks: number;
    divisions: number;
    invitations: number;
    activities: number;
    memberships: number;
    workspaces: number;
    users: number;
  } {
    return {
      documents: this.ownedDocumentIds.size,
      tasks: this.ownedTaskIds.size,
      divisions: this.ownedDivisionIds.size,
      invitations: this.ownedInvitationIds.size,
      activities: this.ownedActivityIds.size,
      memberships: this.ownedMembershipIds.size,
      workspaces: this.ownedWorkspaceIds.size,
      users: this.ownedUserIds.size,
    };
  }

  public async cleanup(): Promise<void> {
    const errors: Error[] = [];
    const documentIds = Array.from(this.ownedDocumentIds);
    const taskIds = Array.from(this.ownedTaskIds);
    const divisionIds = Array.from(this.ownedDivisionIds);
    const invitationIds = Array.from(this.ownedInvitationIds);
    const activityIds = Array.from(this.ownedActivityIds);
    const membershipIds = Array.from(this.ownedMembershipIds);
    const workspaceIds = Array.from(this.ownedWorkspaceIds);
    const userIds = Array.from(this.ownedUserIds);

    // 0. Delete tracked documents FIRST (`created_by_user_id` uses ON DELETE RESTRICT).
    if (documentIds.length > 0) {
      try {
        await this.db
          .delete(activityDocument)
          .where(inArray(activityDocument.id, documentIds));
      } catch (err) {
        errors.push(
          new Error(
            `Cleanup failed deleting tracked activity_document rows (${documentIds.join(", ")}): ${
              err instanceof Error ? err.message : String(err)
            }`
          )
        );
      }
    }

    // 0a. Delete tracked tasks FIRST (`created_by_user_id` uses ON DELETE RESTRICT).
    if (taskIds.length > 0) {
      try {
        await this.db
          .delete(activityTask)
          .where(inArray(activityTask.id, taskIds));
      } catch (err) {
        errors.push(
          new Error(
            `Cleanup failed deleting tracked activity_task rows (${taskIds.join(", ")}): ${
              err instanceof Error ? err.message : String(err)
            }`
          )
        );
      }
    }

    // 0b. Delete tracked divisions BEFORE activities and users (`created_by_user_id` uses ON DELETE RESTRICT).
    if (divisionIds.length > 0) {
      try {
        await this.db
          .delete(activityDivision)
          .where(inArray(activityDivision.id, divisionIds));
      } catch (err) {
        errors.push(
          new Error(
            `Cleanup failed deleting tracked activity_division rows (${divisionIds.join(", ")}): ${
              err instanceof Error ? err.message : String(err)
            }`
          )
        );
      }
    }

    // 0c. Delete explicitly tracked invitations BEFORE workspaces and users (`invited_by_user_id` uses ON DELETE RESTRICT).
    if (invitationIds.length > 0) {
      try {
        await this.db
          .delete(workspaceInvitation)
          .where(inArray(workspaceInvitation.id, invitationIds));
      } catch (err) {
        errors.push(
          new Error(
            `Cleanup failed deleting tracked workspace_invitation rows (${invitationIds.join(", ")}): ${
              err instanceof Error ? err.message : String(err)
            }`
          )
        );
      }
    }

    // 1. Delete explicitly tracked activities FIRST (`activity.created_by_user_id` uses ON DELETE RESTRICT).
    if (activityIds.length > 0) {
      try {
        await this.db
          .delete(activity)
          .where(inArray(activity.id, activityIds));
      } catch (err) {
        errors.push(
          new Error(
            `Cleanup failed deleting tracked activity rows (${activityIds.join(", ")}): ${
              err instanceof Error ? err.message : String(err)
            }`
          )
        );
      }
    }

    // 2. Delete explicitly tracked fixture memberships.
    if (membershipIds.length > 0) {
      try {
        await this.db
          .delete(workspaceMember)
          .where(inArray(workspaceMember.id, membershipIds));
      } catch (err) {
        errors.push(
          new Error(
            `Cleanup failed deleting tracked workspace_member rows (${membershipIds.join(", ")}): ${
              err instanceof Error ? err.message : String(err)
            }`
          )
        );
      }
    }

    // 3. Delete owned workspaces BEFORE users (`workspace.created_by_user_id` uses ON DELETE RESTRICT).
    if (workspaceIds.length > 0) {
      try {
        await this.db
          .delete(workspace)
          .where(inArray(workspace.id, workspaceIds));
      } catch (err) {
        errors.push(
          new Error(
            `Cleanup failed deleting tracked workspace rows (${workspaceIds.join(", ")}): ${
              err instanceof Error ? err.message : String(err)
            }`
          )
        );
      }
    }

    // 4. Delete owned users (cascades session & account rows).
    if (userIds.length > 0) {
      try {
        await this.db.delete(user).where(inArray(user.id, userIds));
      } catch (err) {
        errors.push(
          new Error(
            `Cleanup failed deleting tracked user rows (${userIds.join(", ")}): ${
              err instanceof Error ? err.message : String(err)
            }`
          )
        );
      }
    }

    // 5. Verify absence across all eight tables; remove ONLY verified-absent IDs
    //    so any remaining or unverified IDs stay tracked for retry in dispose().
    if (documentIds.length > 0) {
      try {
        const remaining = await this.db
          .select({ id: activityDocument.id })
          .from(activityDocument)
          .where(inArray(activityDocument.id, documentIds));
        const surviving = new Set(remaining.map((r) => r.id));
        for (const id of documentIds) {
          if (!surviving.has(id)) {
            this.ownedDocumentIds.delete(id);
          }
        }
        if (surviving.size > 0) {
          errors.push(
            new Error(
              `Cleanup verification failed: ${surviving.size} tracked activity_document row(s) still exist (${Array.from(surviving).join(", ")}).`
            )
          );
        }
      } catch (err) {
        errors.push(
          new Error(
            `Cleanup verification query failed for activity_document: ${
              err instanceof Error ? err.message : String(err)
            }`
          )
        );
      }
    }

    if (taskIds.length > 0) {
      try {
        const remaining = await this.db
          .select({ id: activityTask.id })
          .from(activityTask)
          .where(inArray(activityTask.id, taskIds));
        const surviving = new Set(remaining.map((r) => r.id));
        for (const id of taskIds) {
          if (!surviving.has(id)) {
            this.ownedTaskIds.delete(id);
          }
        }
        if (surviving.size > 0) {
          errors.push(
            new Error(
              `Cleanup verification failed: ${surviving.size} tracked activity_task row(s) still exist (${Array.from(surviving).join(", ")}).`
            )
          );
        }
      } catch (err) {
        errors.push(
          new Error(
            `Cleanup verification query failed for activity_task: ${
              err instanceof Error ? err.message : String(err)
            }`
          )
        );
      }
    }

    if (divisionIds.length > 0) {
      try {
        const remaining = await this.db
          .select({ id: activityDivision.id })
          .from(activityDivision)
          .where(inArray(activityDivision.id, divisionIds));
        const surviving = new Set(remaining.map((r) => r.id));
        for (const id of divisionIds) {
          if (!surviving.has(id)) {
            this.ownedDivisionIds.delete(id);
          }
        }
        if (surviving.size > 0) {
          errors.push(
            new Error(
              `Cleanup verification failed: ${surviving.size} tracked activity_division row(s) still exist (${Array.from(surviving).join(", ")}).`
            )
          );
        }
      } catch (err) {
        errors.push(
          new Error(
            `Cleanup verification query failed for activity_division: ${
              err instanceof Error ? err.message : String(err)
            }`
          )
        );
      }
    }

    if (invitationIds.length > 0) {
      try {
        const remaining = await this.db
          .select({ id: workspaceInvitation.id })
          .from(workspaceInvitation)
          .where(inArray(workspaceInvitation.id, invitationIds));
        const surviving = new Set(remaining.map((r) => r.id));
        for (const id of invitationIds) {
          if (!surviving.has(id)) {
            this.ownedInvitationIds.delete(id);
          }
        }
        if (surviving.size > 0) {
          errors.push(
            new Error(
              `Cleanup verification failed: ${surviving.size} tracked workspace_invitation row(s) still exist (${Array.from(surviving).join(", ")}).`
            )
          );
        }
      } catch (err) {
        errors.push(
          new Error(
            `Cleanup verification query failed for workspace_invitation: ${
              err instanceof Error ? err.message : String(err)
            }`
          )
        );
      }
    }

    if (activityIds.length > 0) {
      try {
        const remaining = await this.db
          .select({ id: activity.id })
          .from(activity)
          .where(inArray(activity.id, activityIds));
        const surviving = new Set(remaining.map((r) => r.id));
        for (const id of activityIds) {
          if (!surviving.has(id)) {
            this.ownedActivityIds.delete(id);
          }
        }
        if (surviving.size > 0) {
          errors.push(
            new Error(
              `Cleanup verification failed: ${surviving.size} tracked activity row(s) still exist (${Array.from(surviving).join(", ")}).`
            )
          );
        }
      } catch (err) {
        errors.push(
          new Error(
            `Cleanup verification query failed for activity: ${
              err instanceof Error ? err.message : String(err)
            }`
          )
        );
      }
    }

    if (membershipIds.length > 0) {
      try {
        const remaining = await this.db
          .select({ id: workspaceMember.id })
          .from(workspaceMember)
          .where(inArray(workspaceMember.id, membershipIds));
        const surviving = new Set(remaining.map((r) => r.id));
        for (const id of membershipIds) {
          if (!surviving.has(id)) {
            this.ownedMembershipIds.delete(id);
          }
        }
        if (surviving.size > 0) {
          errors.push(
            new Error(
              `Cleanup verification failed: ${surviving.size} tracked workspace_member row(s) still exist (${Array.from(surviving).join(", ")}).`
            )
          );
        }
      } catch (err) {
        errors.push(
          new Error(
            `Cleanup verification query failed for workspace_member: ${
              err instanceof Error ? err.message : String(err)
            }`
          )
        );
      }
    }

    if (workspaceIds.length > 0) {
      try {
        const remaining = await this.db
          .select({ id: workspace.id })
          .from(workspace)
          .where(inArray(workspace.id, workspaceIds));
        const surviving = new Set(remaining.map((r) => r.id));
        for (const id of workspaceIds) {
          if (!surviving.has(id)) {
            this.ownedWorkspaceIds.delete(id);
          }
        }
        if (surviving.size > 0) {
          errors.push(
            new Error(
              `Cleanup verification failed: ${surviving.size} tracked workspace row(s) still exist (${Array.from(surviving).join(", ")}).`
            )
          );
        }
      } catch (err) {
        errors.push(
          new Error(
            `Cleanup verification query failed for workspace: ${
              err instanceof Error ? err.message : String(err)
            }`
          )
        );
      }
    }

    if (userIds.length > 0) {
      try {
        const remaining = await this.db
          .select({ id: user.id })
          .from(user)
          .where(inArray(user.id, userIds));
        const surviving = new Set(remaining.map((r) => r.id));
        for (const id of userIds) {
          if (!surviving.has(id)) {
            this.ownedUserIds.delete(id);
          }
        }
        if (surviving.size > 0) {
          errors.push(
            new Error(
              `Cleanup verification failed: ${surviving.size} tracked user row(s) still exist (${Array.from(surviving).join(", ")}).`
            )
          );
        }
      } catch (err) {
        errors.push(
          new Error(
            `Cleanup verification query failed for user: ${
              err instanceof Error ? err.message : String(err)
            }`
          )
        );
      }
    }

    if (errors.length > 0) {
      throw new AggregateError(
        errors,
        `Integration test cleanup failed with ${errors.length} error(s).`
      );
    }
  }
}

export interface AuthHttpResponse<T = unknown> {
  readonly status: number;
  readonly body: T;
  readonly setCookies: readonly string[];
  readonly cookieHeader: string;
  readonly rawResponse: Response;
}

export function extractSetCookies(response: Response): string[] {
  if (typeof response.headers.getSetCookie === "function") {
    return response.headers.getSetCookie();
  }
  const combined = response.headers.get("set-cookie");
  return combined ? [combined] : [];
}

export function extractCookieHeader(setCookies: readonly string[]): string {
  const pairs: string[] = [];
  for (const raw of setCookies) {
    const firstSegment = raw.split(";")[0]?.trim();
    if (firstSegment && firstSegment.includes("=")) {
      pairs.push(firstSegment);
    }
  }
  return pairs.join("; ");
}

export interface LiveIntegrationContext {
  readonly env: ValidatedLiveIntegrationEnv;
  readonly handle: ManagedDatabaseHandle;
  readonly db: DatabaseClient;
  readonly auth: AuthInstance;
  readonly tracker: TestOwnershipTracker;
  readonly authOrigin: string;
  readonly authPost: <T = unknown>(
    endpointPath: string,
    payload: Record<string, unknown>,
    options?: { cookieHeader?: string; origin?: string }
  ) => Promise<AuthHttpResponse<T>>;
  readonly authGet: <T = unknown>(
    endpointPath: string,
    options?: { cookieHeader?: string; origin?: string }
  ) => Promise<AuthHttpResponse<T>>;
  readonly registerSyntheticUser: (
    label: string,
    password?: string
  ) => Promise<{
    readonly actor: ServerSessionResult["actor"];
    readonly session: ServerSessionResult;
    readonly email: string;
    readonly password: string;
    readonly cookieHeader: string;
  }>;
  readonly dispose: () => Promise<void>;
}

export interface CreateContextDeps {
  readonly loadEnv?: () => ValidatedLiveIntegrationEnv;
  readonly createHandle?: (
    databaseUrl: string,
    nodeEnv: "development" | "test" | "production"
  ) => ManagedDatabaseHandle;
  readonly createAuthInstance?: typeof createAuth;
}

/**
 * Creates an isolated live integration context bound strictly to the pooled
 * runtime `DATABASE_URL` and production `createAuth()` factory.
 *
 * Pool safety (H-3): if any step after `createDbHandle()` fails, the allocated
 * pool is awaited and closed before rethrowing the original initialization error.
 */
export async function createLiveIntegrationContext(
  deps: CreateContextDeps = {}
): Promise<LiveIntegrationContext> {
  const env = (deps.loadEnv ?? loadAndAssertLiveIntegrationEnv)();
  const handle = (deps.createHandle ?? createDbHandle)(env.databaseUrl, "test");

  let auth: AuthInstance;
  let handler: ReturnType<typeof toNextJsHandler>;
  let authOrigin: string;

  try {
    auth = (deps.createAuthInstance ?? createAuth)({
      db: handle.db,
      env: env.authEnv,
    });
    handler = toNextJsHandler(auth);
    authOrigin = new URL(env.authEnv.BETTER_AUTH_URL).origin;
  } catch (initError) {
    try {
      await handle.pool.end();
    } catch (closeError) {
      throw new AggregateError(
        [initError, closeError],
        "Integration context initialization failed and pool cleanup also failed."
      );
    }
    throw initError;
  }

  const tracker = new TestOwnershipTracker(handle.db);

  async function parseJsonSafe<T>(response: Response): Promise<T> {
    const text = await response.text();
    if (!text) return null as T;
    try {
      return JSON.parse(text) as T;
    } catch {
      return text as unknown as T;
    }
  }

  async function authPost<T = unknown>(
    endpointPath: string,
    payload: Record<string, unknown>,
    options: { cookieHeader?: string; origin?: string } = {}
  ): Promise<AuthHttpResponse<T>> {
    const headers = new Headers({
      "Content-Type": "application/json",
      Origin: options.origin ?? authOrigin,
    });
    if (options.cookieHeader) {
      headers.set("Cookie", options.cookieHeader);
    }
    const request = new Request(`${authOrigin}${endpointPath}`, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });
    const rawResponse = await handler.POST(request);
    const setCookies = extractSetCookies(rawResponse);
    const body = await parseJsonSafe<T>(rawResponse);
    return {
      status: rawResponse.status,
      body,
      setCookies,
      cookieHeader: extractCookieHeader(setCookies),
      rawResponse,
    };
  }

  async function authGet<T = unknown>(
    endpointPath: string,
    options: { cookieHeader?: string; origin?: string } = {}
  ): Promise<AuthHttpResponse<T>> {
    const headers = new Headers({
      Origin: options.origin ?? authOrigin,
    });
    if (options.cookieHeader) {
      headers.set("Cookie", options.cookieHeader);
    }
    const request = new Request(`${authOrigin}${endpointPath}`, {
      method: "GET",
      headers,
    });
    const rawResponse = await handler.GET(request);
    const setCookies = extractSetCookies(rawResponse);
    const body = await parseJsonSafe<T>(rawResponse);
    return {
      status: rawResponse.status,
      body,
      setCookies,
      cookieHeader: extractCookieHeader(setCookies),
      rawResponse,
    };
  }

  async function registerSyntheticUser(
    label: string,
    password = `TestPass_${tracker.runId}!9`
  ) {
    const email = tracker.makeSyntheticEmail(label);
    const name = `Test ${label} ${tracker.runId}`;
    const res = await authPost<{
      user?: { id: string; email: string; name: string };
      token?: string;
    }>("/api/auth/sign-up/email", { name, email, password });

    // M-1: Track created user ID immediately before any assertions or follow-up calls.
    if (res.body?.user?.id) {
      tracker.trackUser(res.body.user.id);
    }

    if (res.status !== 200 || !res.body?.user?.id) {
      throw new Error(
        `Synthetic user registration failed (HTTP ${res.status}).`
      );
    }

    const sessionRes = await authGet<{
      session?: { id: string; expiresAt: string };
      user?: { id: string; email: string; name: string };
    }>("/api/auth/get-session", { cookieHeader: res.cookieHeader });

    if (
      sessionRes.status !== 200 ||
      !sessionRes.body?.session?.id ||
      !sessionRes.body?.user?.id
    ) {
      throw new Error(
        `Synthetic user session retrieval failed after sign-up (HTTP ${sessionRes.status}).`
      );
    }

    const actor = {
      userId: sessionRes.body.user.id,
      email: sessionRes.body.user.email,
      name: sessionRes.body.user.name,
    };

    const session: ServerSessionResult = {
      actor,
      sessionId: sessionRes.body.session.id,
      expiresAt: new Date(sessionRes.body.session.expiresAt),
    };

    return {
      actor,
      session,
      email,
      password,
      cookieHeader: res.cookieHeader,
    };
  }

  async function dispose(): Promise<void> {
    let cleanupError: unknown;
    let poolCloseError: unknown;

    try {
      await tracker.cleanup();
    } catch (error) {
      cleanupError = error;
    } finally {
      try {
        await handle.pool.end();
      } catch (error) {
        poolCloseError = error;
      }
    }

    if (cleanupError && poolCloseError) {
      throw new AggregateError(
        [cleanupError, poolCloseError],
        "Integration cleanup and database pool closure both failed."
      );
    }
    if (cleanupError) {
      throw cleanupError;
    }
    if (poolCloseError) {
      throw poolCloseError;
    }
  }

  return {
    env,
    handle,
    db: handle.db,
    auth,
    tracker,
    authOrigin,
    authPost,
    authGet,
    registerSyntheticUser,
    dispose,
  };
}

export interface OriginCheckProbeInput {
  readonly baseURL: string;
  readonly trustedOrigins: readonly string[];
  readonly endpointPath: string;
  readonly requestOrigin: string;
  readonly cookieHeader: string;
  readonly timeoutMs?: number;
}

export interface OriginCheckProbeResult {
  readonly nodeEnv: string;
  readonly betterAuthIsTest: boolean;
  readonly status: number;
  readonly errorCode: string | null;
  readonly dbTouched: boolean;
}

const SAFE_CHILD_ENV_KEY_SET = new Set([
  "path",
  "systemroot",
  "comspec",
  "pathext",
  "temp",
  "tmp",
  "home",
  "userprofile",
  "node_extra_ca_certs",
]);

function buildMinimalNonTestChildEnv(): NodeJS.ProcessEnv {
  // Explicitly set NODE_ENV=development BEFORE the child Node process boots so
  // `@better-auth/core/env` captures `nodeENV === "development"` at import time.
  // No database URLs, auth secrets, Resend keys, TEST, or VITEST variables are forwarded.
  const minimal: Record<string, string> = {
    NODE_ENV: "development",
  };
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined && SAFE_CHILD_ENV_KEY_SET.has(key.toLowerCase())) {
      minimal[key] = value;
    }
  }
  return minimal as NodeJS.ProcessEnv;
}

function sanitizeSubprocessText(raw: string): string {
  return raw
    .replace(/postgresql:\/\/\S+/gi, "[redacted-url]")
    .replace(/organisasiku\.session_token=[^;\s]+/gi, "[redacted-cookie]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 500);
}

/**
 * Runs Better Auth's real production `createAuth()` factory inside a short-lived,
 * isolated Node.js child process booted with `NODE_ENV=development` (no `TEST`,
 * no forwarded `.env.local` secrets, and an inert fail-closed DB proxy).
 */
export async function runIsolatedOriginCheckProbe(
  input: OriginCheckProbeInput
): Promise<OriginCheckProbeResult> {
  const timeoutMs = input.timeoutMs ?? 15_000;
  const harnessDir = path.dirname(fileURLToPath(import.meta.url));
  const childScriptPath = path.resolve(harnessDir, "origin-check-child.mjs");

  return await new Promise<OriginCheckProbeResult>((resolve, reject) => {
    const child = spawn(
      process.execPath,
      ["--conditions=react-server", childScriptPath],
      {
        env: buildMinimalNonTestChildEnv(),
        stdio: ["pipe", "pipe", "pipe"],
        windowsHide: true,
      }
    );

    let settled = false;
    let stdout = "";
    let stderr = "";
    const MAX_CAPTURE_BYTES = 32_768;

    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn();
    };

    const timer = setTimeout(() => {
      try {
        child.kill("SIGKILL");
      } catch {
        // Ignore if child already exited
      }
      finish(() =>
        reject(
          new Error(
            `Isolated Origin check child process timed out after ${timeoutMs}ms.`
          )
        )
      );
    }, timeoutMs);

    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      if (stdout.length < MAX_CAPTURE_BYTES) {
        stdout += chunk.slice(0, MAX_CAPTURE_BYTES - stdout.length);
      }
    });

    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk: string) => {
      if (stderr.length < MAX_CAPTURE_BYTES) {
        stderr += chunk.slice(0, MAX_CAPTURE_BYTES - stderr.length);
      }
    });

    child.on("error", (err) => {
      finish(() =>
        reject(
          new Error(
            `Failed to spawn isolated Origin check child process: ${sanitizeSubprocessText(err.message)}`
          )
        )
      );
    });

    child.on("close", (code, signal) => {
      if (code !== 0) {
        const detail = sanitizeSubprocessText(stderr) || "no stderr output";
        finish(() =>
          reject(
            new Error(
              `Isolated Origin check child process exited with code ${String(code)} (signal ${String(signal)}): ${detail}`
            )
          )
        );
        return;
      }

      try {
        const lines = stdout
          .trim()
          .split(/\r?\n/)
          .filter((line) => line.trim().length > 0);
        const lastLine = lines[lines.length - 1];
        if (!lastLine) {
          throw new Error("Child process produced empty stdout.");
        }
        const parsed = JSON.parse(lastLine) as Partial<OriginCheckProbeResult>;
        const { nodeEnv, betterAuthIsTest, status, errorCode, dbTouched } =
          parsed;
        if (
          typeof nodeEnv !== "string" ||
          typeof betterAuthIsTest !== "boolean" ||
          typeof status !== "number" ||
          typeof dbTouched !== "boolean" ||
          (errorCode !== null && typeof errorCode !== "string")
        ) {
          throw new Error("Child process returned malformed JSON result.");
        }
        const validatedResult: OriginCheckProbeResult = {
          nodeEnv,
          betterAuthIsTest,
          status,
          errorCode,
          dbTouched,
        };
        finish(() => resolve(validatedResult));
      } catch (parseErr) {
        const detail =
          parseErr instanceof Error ? parseErr.message : String(parseErr);
        finish(() =>
          reject(
            new Error(
              `Failed to parse isolated Origin check output: ${sanitizeSubprocessText(detail)}`
            )
          )
        );
      }
    });

    const payload = JSON.stringify({
      baseURL: input.baseURL,
      trustedOrigins: input.trustedOrigins,
      endpointPath: input.endpointPath,
      requestOrigin: input.requestOrigin,
      cookieHeader: input.cookieHeader,
    });
    child.stdin.end(payload, "utf8");
  });
}
