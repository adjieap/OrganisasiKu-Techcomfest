"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  DOMAIN_ROLE_LABELS,
  useDemoWorkspace,
  type AuthActionResult,
} from "./demo-provider";
import {
  AlertIcon,
  BarChartIcon,
  BrandMarkIcon,
  CalendarIcon,
  CheckIcon,
  CheckSquareIcon,
  ChevronDownIcon,
  CloseIcon,
  DashboardIcon,
  FileTextIcon,
  FolderIcon,
  LogOutIcon,
  MenuIcon,
  PlusIcon,
  RefreshIcon,
  SettingsIcon,
  UsersIcon,
} from "./icons";

interface AppShellProps {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
}

function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export function resolveUnauthenticatedRedirectTarget(options: {
  readonly pathname: string | null;
  readonly sessionExpired: boolean;
  readonly isExplicitSignOut: boolean;
}): string | null {
  if (options.isExplicitSignOut) {
    return null;
  }
  const params = new URLSearchParams();
  if (options.pathname && options.pathname !== "/") {
    params.set("next", options.pathname);
  }
  if (options.sessionExpired) {
    params.set("reason", "expired");
  }
  const query = params.toString();
  return query ? `/login?${query}` : "/login";
}

export async function performSignOutNavigation(deps: {
  readonly closeMenus: () => void;
  readonly markExplicitSignOut: (active: boolean) => void;
  readonly signOut: () => Promise<AuthActionResult>;
  readonly router: {
    replace: (href: string) => void;
    refresh: () => void;
  };
}): Promise<AuthActionResult> {
  deps.closeMenus();
  deps.markExplicitSignOut(true);

  let result: AuthActionResult;
  try {
    result = await deps.signOut();
  } catch {
    deps.markExplicitSignOut(false);
    return {
      ok: false,
      error:
        "Gagal keluar dari akun. Sesi Anda mungkin masih aktif — coba kembali beberapa saat lagi.",
    };
  }

  if (!result.ok) {
    deps.markExplicitSignOut(false);
    return result;
  }

  deps.router.replace("/login");
  deps.router.refresh();
  return result;
}

export function AppShell({ title, subtitle, actions, children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    runtimeMode,
    isPublicDemo,
    resolveHref,
    sessionStatus,
    configError,
    sessionExpired,
    user,
    workspaces,
    activeWorkspace,
    selectWorkspace,
    signOut,
    signInDemoQuick,
    data,
    resetDemoData,
  } = useDemoWorkspace();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const switcherRef = useRef<HTMLDivElement | null>(null);
  const explicitSignOutRef = useRef(false);

  // Redirect unauthenticated users safely to /login and workspace-less users to /onboarding
  useEffect(() => {
    if (sessionStatus === "unauthenticated") {
      const target = resolveUnauthenticatedRedirectTarget({
        pathname,
        sessionExpired,
        isExplicitSignOut: explicitSignOutRef.current,
      });
      if (target) {
        router.replace(target);
      }
      return;
    }

    if (sessionStatus === "authenticated" && workspaces.length === 0) {
      router.replace(resolveHref("/onboarding"));
    }
  }, [sessionStatus, sessionExpired, workspaces.length, pathname, router, resolveHref]);

  useEffect(() => {
    if (!mobileMenuOpen && !switcherOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileMenuOpen(false);
        setSwitcherOpen(false);
      }
    };
    const onClickOutside = (event: MouseEvent) => {
      if (
        switcherOpen &&
        switcherRef.current &&
        !switcherRef.current.contains(event.target as Node)
      ) {
        setSwitcherOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("mousedown", onClickOutside);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("mousedown", onClickOutside);
    };
  }, [mobileMenuOpen, switcherOpen]);

  if (sessionStatus === "config_error") {
    return (
      <div className="gate-screen">
        <div className="gate-card" role="alert">
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <AlertIcon size={20} style={{ color: "var(--status-danger-text)" }} />
            <h1 className="panel-title">Konfigurasi Server Diperlukan</h1>
          </div>
          <p style={{ margin: 0, fontSize: "0.875rem", color: "var(--ink-secondary)" }}>
            {configError ??
              "Mode autentikasi produksi aktif, tetapi konfigurasi basis data atau Better Auth belum tersedia."}
          </p>
          <p style={{ margin: 0, fontSize: "0.8125rem", color: "var(--ink-muted)" }}>
            Untuk keamanan, mode autentikasi produksi tidak pernah beralih otomatis ke mode demo lokal.
          </p>
        </div>
      </div>
    );
  }

  if (sessionStatus === "loading" || sessionStatus === "unauthenticated" || !user || !activeWorkspace) {
    return (
      <div className="gate-screen">
        <div className="gate-card" role="status" aria-live="polite">
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span className="brand-mark">
              <BrandMarkIcon size={24} />
            </span>
            <span style={{ fontWeight: 650, fontSize: "0.9375rem" }}>OrganisasiKu</span>
          </div>
          <p style={{ margin: 0, fontSize: "0.875rem", color: "var(--ink-secondary)" }}>
            {sessionStatus === "unauthenticated"
              ? "Mengalihkan ke halaman masuk..."
              : sessionStatus === "authenticated"
                ? "Menyiapkan ruang kerja Anda..."
                : "Memeriksa sesi autentikasi..."}
          </p>
        </div>
      </div>
    );
  }

  const activeActivities = data.activities.filter((a) => a.status === "active");
  const totalActivitiesCount = data.activities.length;

  const dashboardHref = resolveHref("/");
  const myTasksHref = resolveHref("/tugas-saya");
  const workloadHref = resolveHref("/beban-kerja");
  const kegiatanHref = resolveHref("/kegiatan");
  const membersHref = resolveHref("/anggota");
  const documentsHref = resolveHref("/dokumen");
  const templatesHref = resolveHref("/template");
  const settingsHref = resolveHref("/pengaturan");

  const isDashboard = pathname === dashboardHref;
  const isMyTasks = pathname === myTasksHref;
  const isWorkload = pathname === workloadHref;
  const isKegiatanList = pathname === kegiatanHref;
  const isMembers = pathname === membersHref;
  const isDocuments = pathname === documentsHref;
  const isTemplates = pathname === templatesHref;
  const isSettings = pathname === settingsHref;

  const handleWorkspaceSwitch = (targetId: string) => {
    setSwitcherOpen(false);
    setMobileMenuOpen(false);
    if (targetId === activeWorkspace.id) return;
    selectWorkspace(targetId);
    // If user is currently viewing an activity detail from another workspace, navigate cleanly to dashboard
    if (pathname.startsWith(`${kegiatanHref}/`)) {
      router.push(dashboardHref);
    }
  };

  const handleSignOut = async () => {
    if (isPublicDemo) {
      setMobileMenuOpen(false);
      setSwitcherOpen(false);
      router.push("/landing");
      return;
    }
    if (explicitSignOutRef.current) return;
    await performSignOutNavigation({
      closeMenus: () => {
        setMobileMenuOpen(false);
        setSwitcherOpen(false);
      },
      markExplicitSignOut: (active) => {
        explicitSignOutRef.current = active;
      },
      signOut,
      router,
    });
  };

  return (
    <div className="app-shell">
      <div
        className={`sidebar-backdrop ${mobileMenuOpen ? "open" : ""}`}
        onClick={() => setMobileMenuOpen(false)}
        aria-hidden="true"
      />

      <aside
        className={`sidebar ${mobileMenuOpen ? "open" : ""}`}
        aria-label="Navigasi utama"
      >
        <div className="sidebar-brand">
          <Link
            href={dashboardHref}
            className="brand-lockup"
            onClick={() => setMobileMenuOpen(false)}
          >
            <span className="brand-mark">
              <BrandMarkIcon size={24} />
            </span>
            <span className="brand-text">
              <span className="brand-name">OrganisasiKu</span>
              <span className="brand-org">
                {isPublicDemo
                  ? "Mode Demo Publik"
                  : runtimeMode === "local_demo"
                    ? "Mode Demo Lokal"
                    : "Ruang Kerja"}
              </span>
            </span>
          </Link>

          <button
            type="button"
            className="sidebar-close-btn"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Tutup menu navigasi"
          >
            <CloseIcon size={16} />
          </button>
        </div>

        <div className="ws-switcher-wrap" ref={switcherRef}>
          <button
            type="button"
            className="ws-switcher-btn"
            onClick={() => setSwitcherOpen((prev) => !prev)}
            aria-expanded={switcherOpen}
            aria-haspopup="listbox"
            aria-label="Pilih atau pindah ruang kerja"
          >
            <span className="ws-switcher-meta">
              <span className="ws-switcher-name">{activeWorkspace.name}</span>
              <span className="ws-switcher-sub">
                {activeWorkspace.mode === "independent"
                  ? "Kepanitiaan Independen"
                  : "Organisasi"}{" "}
                · /{activeWorkspace.slug}
              </span>
            </span>
            <ChevronDownIcon size={15} style={{ flexShrink: 0, opacity: 0.85 }} />
          </button>

          {switcherOpen ? (
            <div className="ws-menu" role="listbox" aria-label="Daftar ruang kerja Anda">
              <div className="ws-menu-label">Ruang Kerja Anda ({workspaces.length})</div>
              {workspaces.map((ws) => {
                const isSelected = ws.id === activeWorkspace.id;
                return (
                  <button
                    key={ws.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    className={`ws-menu-item ${isSelected ? "active" : ""}`}
                    onClick={() => handleWorkspaceSwitch(ws.id)}
                  >
                    <span className="ws-menu-item-meta">
                      <span className="ws-menu-item-name">{ws.name}</span>
                      <span className="ws-menu-item-mode">
                        {ws.mode === "independent" ? "Independen" : "Organisasi"} ·{" "}
                        {DOMAIN_ROLE_LABELS[ws.role]}
                      </span>
                    </span>
                    {isSelected ? <CheckIcon size={15} style={{ flexShrink: 0 }} /> : null}
                  </button>
                );
              })}
              <div className="ws-menu-divider" />
              <Link
                href={resolveHref("/onboarding?create=1")}
                className="ws-menu-action"
                onClick={() => {
                  setSwitcherOpen(false);
                  setMobileMenuOpen(false);
                }}
              >
                <PlusIcon size={14} />
                <span>Buat Ruang Kerja Baru</span>
              </Link>
            </div>
          ) : null}
        </div>

        <nav className="sidebar-nav">
          <div className="nav-section-label">Operasional</div>
          <Link
            href={dashboardHref}
            className={`nav-link ${isDashboard ? "active" : ""}`}
            aria-current={isDashboard ? "page" : undefined}
            onClick={() => setMobileMenuOpen(false)}
          >
            <span className="nav-link-left">
              <DashboardIcon size={16} />
              <span>Dashboard</span>
            </span>
          </Link>

          <Link
            href={myTasksHref}
            className={`nav-link ${isMyTasks ? "active" : ""}`}
            aria-current={isMyTasks ? "page" : undefined}
            onClick={() => setMobileMenuOpen(false)}
          >
            <span className="nav-link-left">
              <CheckSquareIcon size={16} />
              <span>Tugas Saya</span>
            </span>
          </Link>

          <Link
            href={workloadHref}
            className={`nav-link ${isWorkload ? "active" : ""}`}
            aria-current={isWorkload ? "page" : undefined}
            onClick={() => setMobileMenuOpen(false)}
          >
            <span className="nav-link-left">
              <BarChartIcon size={16} />
              <span>Pantauan Beban</span>
            </span>
          </Link>

          <Link
            href={kegiatanHref}
            className={`nav-link ${isKegiatanList ? "active" : ""}`}
            aria-current={isKegiatanList ? "page" : undefined}
            onClick={() => setMobileMenuOpen(false)}
          >
            <span className="nav-link-left">
              <CalendarIcon size={16} />
              <span>Program &amp; Kegiatan</span>
            </span>
            <span className="nav-count">{totalActivitiesCount}</span>
          </Link>

          <Link
            href={documentsHref}
            className={`nav-link ${isDocuments ? "active" : ""}`}
            aria-current={isDocuments ? "page" : undefined}
            onClick={() => setMobileMenuOpen(false)}
          >
            <span className="nav-link-left">
              <FolderIcon size={16} />
              <span>Cloud Document</span>
            </span>
          </Link>

          <Link
            href={templatesHref}
            className={`nav-link ${isTemplates ? "active" : ""}`}
            aria-current={isTemplates ? "page" : undefined}
            onClick={() => setMobileMenuOpen(false)}
          >
            <span className="nav-link-left">
              <FileTextIcon size={16} />
              <span>Template Administrasi</span>
            </span>
          </Link>

          <div className="nav-section-label" style={{ marginTop: 10 }}>
            Organisasi
          </div>

          <Link
            href={membersHref}
            className={`nav-link ${isMembers ? "active" : ""}`}
            aria-current={isMembers ? "page" : undefined}
            onClick={() => setMobileMenuOpen(false)}
          >
            <span className="nav-link-left">
              <UsersIcon size={16} />
              <span>Anggota &amp; Peran</span>
            </span>
            <span className="nav-count">{activeWorkspace.activeMemberCount}</span>
          </Link>

          <Link
            href={settingsHref}
            className={`nav-link ${isSettings ? "active" : ""}`}
            aria-current={isSettings ? "page" : undefined}
            onClick={() => setMobileMenuOpen(false)}
          >
            <span className="nav-link-left">
              <SettingsIcon size={16} />
              <span>Pengaturan Ruang Kerja</span>
            </span>
          </Link>

          {activeActivities.length > 0 ? (
            <>
              <div className="nav-section-label" style={{ marginTop: 12 }}>
                Kegiatan Aktif
              </div>
              {activeActivities.slice(0, 4).map((activity) => {
                const href = resolveHref(`/kegiatan/${activity.id}`);
                const isActive = pathname === href;
                return (
                  <Link
                    key={activity.id}
                    href={href}
                    className={`nav-link ${isActive ? "active" : ""}`}
                    aria-current={isActive ? "page" : undefined}
                    onClick={() => setMobileMenuOpen(false)}
                    title={activity.title}
                  >
                    <span
                      style={{
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                    >
                      {activity.title}
                    </span>
                  </Link>
                );
              })}
            </>
          ) : null}
        </nav>

        {runtimeMode === "local_demo" ? (
          <div className="sidebar-demo-box">
            <div className="sidebar-demo-head">
              <span className="demo-pill-dark">
                <span className="demo-dot" aria-hidden="true" />
                {isPublicDemo ? "Simulasi Demo" : "Demo Lokal"}
              </span>
              <button
                type="button"
                className="sidebar-logout-btn"
                style={{ minHeight: 26, padding: "0 7px", fontSize: "0.7rem" }}
                onClick={() => {
                  resetDemoData();
                  setMobileMenuOpen(false);
                }}
                title="Reset Data Demo ke kondisi awal"
              >
                <RefreshIcon size={12} />
                <span>Reset</span>
              </button>
            </div>
            {isPublicDemo ? (
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: 6,
                }}
              >
                <button
                  type="button"
                  className="sidebar-reset-btn"
                  style={
                    activeWorkspace.canManageSettings
                      ? {
                          backgroundColor: "var(--accent-sand)",
                          color: "var(--bg-sidebar)",
                          borderColor: "var(--accent-sand)",
                          fontWeight: 650,
                        }
                      : undefined
                  }
                  onClick={() => {
                    signInDemoQuick("admin");
                    setMobileMenuOpen(false);
                  }}
                >
                  <span>Admin</span>
                </button>
                <button
                  type="button"
                  className="sidebar-reset-btn"
                  style={
                    !activeWorkspace.canManageSettings
                      ? {
                          backgroundColor: "var(--accent-sand)",
                          color: "var(--bg-sidebar)",
                          borderColor: "var(--accent-sand)",
                          fontWeight: 650,
                        }
                      : undefined
                  }
                  onClick={() => {
                    signInDemoQuick("member");
                    setMobileMenuOpen(false);
                  }}
                >
                  <span>Anggota</span>
                </button>
              </div>
            ) : (
              <p className="sidebar-demo-copy">
                Data contoh disimpan lokal di browser Anda.
              </p>
            )}
          </div>
        ) : null}

        <div className="sidebar-profile-row">
          <div className="sidebar-profile-info">
            <span className="profile-avatar" aria-hidden="true">
              {getInitials(user.name)}
            </span>
            <div className="profile-meta">
              <span className="profile-name">{user.name}</span>
              <span className="profile-role">
                {DOMAIN_ROLE_LABELS[activeWorkspace.role]}
              </span>
            </div>
          </div>

          <button
            type="button"
            className="sidebar-logout-btn"
            onClick={() => void handleSignOut()}
            aria-label={
              isPublicDemo
                ? "Keluar dari Mode Demo ke Landing Page"
                : "Keluar dari akun"
            }
            title={
              isPublicDemo
                ? "Keluar Mode Demo (Kembali ke Beranda)"
                : "Keluar"
            }
          >
            <LogOutIcon size={14} />
            <span>Keluar</span>
          </button>
        </div>
      </aside>

      <div className="app-main">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="menu-toggle-btn"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Buka menu navigasi"
              aria-expanded={mobileMenuOpen}
            >
              <MenuIcon size={18} />
            </button>
            <div className="topbar-title-group">
              <h1 className="topbar-title">{title}</h1>
              {subtitle ? <p className="topbar-subtitle">{subtitle}</p> : null}
            </div>
          </div>

          <div className="topbar-actions">
            {runtimeMode === "local_demo" ? (
              <span
                className="demo-indicator"
                title="Simulasi data lokal di browser, bukan data produksi"
              >
                <span className="demo-dot" aria-hidden="true" />
                <span>Mode Demo</span>
                <span className="demo-indicator-text-full">
                  {isPublicDemo ? "· Tanpa Login" : "· Data Lokal"}
                </span>
              </span>
            ) : null}
            {isPublicDemo ? (
              <Link href="/login" className="btn btn-secondary btn-sm">
                Masuk / Daftar
              </Link>
            ) : null}
            {actions}
          </div>
        </header>

        <main className="page-content">{children}</main>
      </div>
    </div>
  );
}
