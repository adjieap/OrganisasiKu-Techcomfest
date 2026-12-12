import "server-only";
import { requireServerSession, type ServerSessionResult } from "@/lib/auth/session";
import { getDb, type DatabaseClient } from "@/lib/db";
import { ValidationError } from "@/lib/errors/app-error";
import {
  createWorkspaceSchema,
  updateWorkspaceSettingsSchema,
} from "@/lib/validation/workspace";
import {
  authorizeWorkspaceAdminWrite,
  authorizeWorkspaceRead,
  type WorkspaceAuthorizerDeps,
} from "@/server/policies/workspace-auth";
import {
  createWorkspaceWithInitialMember,
  getWorkspaceByAuthorizedContext,
  listWorkspacesForActor,
  updateWorkspaceSettingsByAuthorizedContext,
  type WorkspaceSummaryDTO,
} from "@/server/repositories/workspace.repository";

export interface WorkspaceServiceDeps extends WorkspaceAuthorizerDeps {
  readonly requireSession?: () => Promise<ServerSessionResult>;
  readonly getDatabase?: () => DatabaseClient;
}

export async function listUserWorkspaces(
  deps: WorkspaceServiceDeps = {}
): Promise<WorkspaceSummaryDTO[]> {
  const session = await (deps.requireSession ?? requireServerSession)();
  const db = (deps.getDatabase ?? getDb)();
  return listWorkspacesForActor(db, session.actor);
}

export async function createUserWorkspace(
  rawInput: unknown,
  deps: WorkspaceServiceDeps = {}
): Promise<WorkspaceSummaryDTO> {
  const session = await (deps.requireSession ?? requireServerSession)();
  const parsed = createWorkspaceSchema.safeParse(rawInput);
  if (!parsed.success) {
    const firstMessage =
      parsed.error.issues[0]?.message ?? "Data ruang kerja tidak valid.";
    throw new ValidationError(firstMessage);
  }
  const db = (deps.getDatabase ?? getDb)();
  return createWorkspaceWithInitialMember(db, session.actor, parsed.data);
}

export async function getAuthorizedWorkspace(
  workspaceId: string,
  deps: WorkspaceServiceDeps = {}
): Promise<WorkspaceSummaryDTO> {
  const ctx = await authorizeWorkspaceRead(workspaceId, deps);
  return getWorkspaceByAuthorizedContext(ctx);
}

export async function updateAuthorizedWorkspaceSettings(
  workspaceId: string,
  rawInput: unknown,
  deps: WorkspaceServiceDeps = {}
): Promise<WorkspaceSummaryDTO> {
  const parsed = updateWorkspaceSettingsSchema.safeParse(rawInput);
  if (!parsed.success) {
    const firstMessage =
      parsed.error.issues[0]?.message ?? "Data pengaturan ruang kerja tidak valid.";
    throw new ValidationError(firstMessage);
  }
  const ctx = await authorizeWorkspaceAdminWrite(workspaceId, deps);
  return updateWorkspaceSettingsByAuthorizedContext(ctx, parsed.data);
}
