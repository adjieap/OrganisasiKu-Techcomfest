import "server-only";
import { redirect } from "next/navigation";
import { sanitizeRedirectPath } from "@/lib/auth/safe-redirect";
import { getServerSession, type ServerSessionResult } from "@/lib/auth/session";
import {
  resolveAppRuntimeMode,
  type AppRuntimeMode,
} from "@/lib/env/runtime-mode";
import { logServerError } from "@/lib/logging/logger";
import { listUserWorkspaces } from "@/server/services/workspace.service";
import type { WorkspaceSummaryDTO } from "@/types/workspace";

export interface RouteAccessOptions {
  readonly pathname: string;
  readonly requireWorkspace?: boolean;
  readonly allowWhenHasWorkspaces?: boolean;
}

export interface ServerGuardDeps {
  readonly resolveMode?: () => AppRuntimeMode;
  readonly getSession?: () => Promise<ServerSessionResult | null>;
  readonly listWorkspaces?: (
    session: ServerSessionResult
  ) => Promise<WorkspaceSummaryDTO[]>;
  readonly redirectFn?: (destination: string) => never;
}

export type RouteAccessResult =
  | { readonly mode: "local_demo" }
  | { readonly mode: "production_auth"; readonly configError: true }
  | {
      readonly mode: "production_auth";
      readonly configError: false;
      readonly session: ServerSessionResult;
      readonly workspaces: WorkspaceSummaryDTO[];
    };

export function buildSafeLoginRedirectUrl(pathname: string): string {
  const safeNext = sanitizeRedirectPath(pathname, "/");
  if (safeNext === "/") {
    return "/login";
  }
  return `/login?next=${encodeURIComponent(safeNext)}`;
}

/**
 * Server-side route protection for App Router pages in `production_auth` mode.
 *
 * - In `local_demo` mode: yields cleanly without redirecting so browser-local
 *   demo auth continues working without Neon credentials.
 * - In `production_auth` mode:
 *   - Unauthenticated requests trigger a Next.js server-side `redirect()` to
 *     `/login` (with sanitized `?next=`) before any protected UI renders.
 *   - Authenticated users with 0 workspaces are redirected server-side to
 *     `/onboarding` when `requireWorkspace` is true (default).
 *   - Authenticated users with >= 1 workspace visiting `/onboarding` without
 *     `?create=1` are redirected server-side to `/`.
 *   - Server configuration/database errors never silently fall back to demo
 *     mode and never trigger a redirect loop.
 */
export async function enforceProductionRouteAccess(
  options: RouteAccessOptions,
  deps: ServerGuardDeps = {}
): Promise<RouteAccessResult> {
  const mode = (deps.resolveMode ?? resolveAppRuntimeMode)();
  if (mode === "local_demo") {
    return { mode: "local_demo" };
  }

  const getSession = deps.getSession ?? getServerSession;
  const redirectFn = deps.redirectFn ?? redirect;

  let session: ServerSessionResult | null;
  try {
    session = await getSession();
  } catch (error) {
    logServerError("server_guard.session.error", error, {
      pathname: options.pathname,
    });
    return { mode: "production_auth", configError: true };
  }

  if (!session) {
    return redirectFn(buildSafeLoginRedirectUrl(options.pathname));
  }

  const listWorkspaces =
    deps.listWorkspaces ??
    ((verifiedSession: ServerSessionResult) =>
      listUserWorkspaces({ requireSession: async () => verifiedSession }));

  let workspaces: WorkspaceSummaryDTO[];
  try {
    workspaces = await listWorkspaces(session);
  } catch (error) {
    logServerError("server_guard.workspaces.error", error, {
      pathname: options.pathname,
    });
    return { mode: "production_auth", configError: true };
  }

  const requireWorkspace = options.requireWorkspace ?? true;
  if (requireWorkspace && workspaces.length === 0) {
    return redirectFn("/onboarding");
  }

  if (
    !requireWorkspace &&
    options.pathname === "/onboarding" &&
    !options.allowWhenHasWorkspaces &&
    workspaces.length > 0
  ) {
    return redirectFn("/");
  }

  return {
    mode: "production_auth",
    configError: false,
    session,
    workspaces,
  };
}
