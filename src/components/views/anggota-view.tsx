"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type RefObject,
} from "react";
import { AppShell } from "@/components/app-shell";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DOMAIN_ROLE_LABELS, useDemoWorkspace } from "@/components/demo-provider";
import {
  AlertIcon,
  CheckIcon,
  CloseIcon,
  CopyIcon,
  LinkIcon,
  LockIcon,
  MailIcon,
  PlusIcon,
  RefreshIcon,
  SearchIcon,
  UsersIcon,
} from "@/components/icons";
import {
  apiCreateWorkspaceInvitation,
  apiListWorkspaceInvitations,
  apiListWorkspaceMembers,
  apiRevokeWorkspaceInvitation,
  apiUpdateWorkspaceMember,
} from "@/lib/api/members";
import { ClientApiError } from "@/lib/auth/client";
import type {
  InvitationStatus,
  MembershipStatus,
  WorkspaceMode,
  WorkspaceRole,
} from "@/types/domain";
import type {
  CreatedInvitationResultDTO,
  WorkspaceInvitationDTO,
  WorkspaceMemberDTO,
} from "@/types/member";

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  'input:not([disabled]):not([type="hidden"])',
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(", ");

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(
    container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
  ).filter((el) => el.offsetParent !== null || el === document.activeElement);
}

function useMemberModalAccessibility(
  panelRef: RefObject<HTMLDivElement | null>,
  onClose: () => void,
  submittingRef: RefObject<boolean>,
  initialFocusRef?: RefObject<HTMLElement | null>
) {
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const previouslyFocused =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const panel = panelRef.current;

    if (panel) {
      if (initialFocusRef?.current && panel.contains(initialFocusRef.current)) {
        initialFocusRef.current.focus();
      } else if (!panel.contains(document.activeElement)) {
        const focusables = getFocusableElements(panel);
        if (focusables.length > 0) {
          focusables[0]?.focus();
        } else {
          panel.focus();
        }
      }
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (!submittingRef.current) {
          event.preventDefault();
          onCloseRef.current();
        }
        return;
      }

      if (event.key === "Tab" && panel) {
        const focusables = getFocusableElements(panel);
        if (focusables.length === 0) {
          event.preventDefault();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement;

        if (event.shiftKey) {
          if (active === first || !panel.contains(active)) {
            event.preventDefault();
            last?.focus();
          }
        } else if (active === last || !panel.contains(active)) {
          event.preventDefault();
          first?.focus();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      if (previouslyFocused && document.contains(previouslyFocused)) {
        previouslyFocused.focus();
      }
    };
  }, [panelRef, submittingRef, initialFocusRef]);
}

function getInitials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || "?"
  );
}

function getCompatibleRolesForMode(mode: WorkspaceMode): readonly WorkspaceRole[] {
  return mode === "independent"
    ? (["anggota_internal", "ketua_panitia_independen"] as const)
    : (["anggota_internal", "admin_ketua_organisasi"] as const);
}

function normalizeDemoRoleLabel(role: string): string {
  const lower = role.toLowerCase();
  if (lower.includes("admin/ketua")) return "Admin / Ketua Organisasi";
  if (lower === "ketua panitia") return "Ketua Panitia";
  if (lower === "koordinator divisi") return "Koordinator Divisi";
  if (lower === "anggota internal") return "Anggota Internal";
  if (lower === "panitia eksternal") return "Panitia Eksternal";
  if (lower === "ketua panitia independen") return "Ketua Panitia Independen";
  return role;
}

const SIMPLE_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function isAdminWorkspaceRole(role: WorkspaceRole): boolean {
  return (
    role === "admin_ketua_organisasi" || role === "ketua_panitia_independen"
  );
}

function formatDateTimeId(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

function memberStatusLabel(status: MembershipStatus): {
  label: string;
  className: string;
} {
  switch (status) {
    case "active":
      return { label: "Aktif", className: "badge badge-ok" };
    case "inactive":
      return { label: "Nonaktif", className: "badge badge-warn" };
    case "revoked":
      return { label: "Dicabut", className: "badge badge-danger" };
  }
}

function invitationStatusLabel(status: InvitationStatus): {
  label: string;
  className: string;
} {
  switch (status) {
    case "pending":
      return { label: "Tertunda", className: "badge badge-warn" };
    case "accepted":
      return { label: "Diterima", className: "badge badge-ok" };
    case "revoked":
      return { label: "Dibatalkan", className: "badge badge-neutral" };
    case "expired":
      return { label: "Kedaluwarsa", className: "badge badge-danger" };
  }
}

interface InviteMemberModalProps {
  workspaceId: string;
  workspaceName: string;
  workspaceMode: WorkspaceMode;
  onClose: () => void;
  onCreated: () => Promise<void>;
}

function InviteMemberModal({
  workspaceId,
  workspaceName,
  workspaceMode,
  onClose,
  onCreated,
}: InviteMemberModalProps) {
  const compatibleRoles = useMemo(
    () => getCompatibleRolesForMode(workspaceMode),
    [workspaceMode]
  );

  const [email, setEmail] = useState("");
  const [role, setRole] = useState<WorkspaceRole>("anggota_internal");
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [createdResult, setCreatedResult] =
    useState<CreatedInvitationResultDTO | null>(null);
  const [copiedMode, setCopiedMode] = useState<"link" | "wa" | null>(null);

  const panelRef = useRef<HTMLDivElement | null>(null);
  const emailInputRef = useRef<HTMLInputElement | null>(null);
  const submittingRef = useRef(false);
  useEffect(() => {
    submittingRef.current = submitting;
  }, [submitting]);

  useMemberModalAccessibility(panelRef, onClose, submittingRef, emailInputRef);

  const fullInviteUrl = useMemo(() => {
    if (!createdResult) return "";
    if (typeof window === "undefined") return createdResult.invitePath;
    return `${window.location.origin}${createdResult.invitePath}`;
  }, [createdResult]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    setErrorMessage(null);

    const normalizedEmail = email.trim().toLowerCase();
    if (!SIMPLE_EMAIL_REGEX.test(normalizedEmail)) {
      setErrorMessage("Masukkan alamat email anggota yang valid (misal nama@organisasi.ac.id).");
      return;
    }

    setSubmitting(true);
    try {
      const result = await apiCreateWorkspaceInvitation(workspaceId, {
        email: normalizedEmail,
        role,
      });
      setCreatedResult(result);
      await onCreated();
    } catch (error) {
      setErrorMessage(
        error instanceof ClientApiError
          ? error.message
          : "Gagal membuat undangan anggota."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopy = async (mode: "link" | "wa") => {
    if (!createdResult || !fullInviteUrl) return;
    const textToCopy =
      mode === "link"
        ? fullInviteUrl
        : [
            `Halo! Kamu diundang bergabung ke ruang kerja *${workspaceName}* di OrganisasiKu sebagai *${DOMAIN_ROLE_LABELS[createdResult.invitation.role]}*.`,
            ``,
            `Buka tautan berikut menggunakan akun email ${createdResult.invitation.email}:`,
            fullInviteUrl,
            ``,
            `Tautan berlaku satu kali hingga ${formatDateTimeId(createdResult.invitation.expiresAt)}.`,
          ].join("\n");

    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopiedMode(mode);
      window.setTimeout(() => setCopiedMode(null), 2400);
    } catch {
      setErrorMessage(
        "Browser memblokir salin otomatis. Silakan blok dan salin tautan di kotak secara manual."
      );
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget && !submitting) {
          onClose();
        }
      }}
    >
      <div
        ref={panelRef}
        className="modal-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="invite-member-title"
        tabIndex={-1}
      >
        <div className="modal-header">
          <h2 id="invite-member-title" className="modal-title">
            {createdResult ? "Tautan Undangan Siap Dibagikan" : "Undang Anggota Baru"}
          </h2>
          <button
            type="button"
            className="icon-btn"
            onClick={() => {
              if (!submitting) onClose();
            }}
            aria-label="Tutup dialog undangan"
          >
            <CloseIcon size={16} />
          </button>
        </div>

        {createdResult ? (
          <>
            <div className="modal-body">
              <div className="detail-banner" role="status">
                <CheckIcon size={16} style={{ flexShrink: 0, color: "var(--accent-forest)" }} />
                <span>
                  Undangan untuk <strong>{createdResult.invitation.email}</strong> sebagai{" "}
                  <strong>{DOMAIN_ROLE_LABELS[createdResult.invitation.role]}</strong> berhasil dibuat.
                </span>
              </div>

              <div className="invite-link-box">
                <span className="field-label">
                  Tautan Undangan Sekali Pakai (berlaku hingga{" "}
                  {formatDateTimeId(createdResult.invitation.expiresAt)})
                </span>
                <div className="invite-link-url" data-testid="generated-invite-url">
                  {fullInviteUrl}
                </div>
                <div className="invite-link-actions">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => void handleCopy("link")}
                  >
                    {copiedMode === "link" ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
                    <span>{copiedMode === "link" ? "Tautan Tersalin" : "Salin Tautan"}</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => void handleCopy("wa")}
                  >
                    {copiedMode === "wa" ? <CheckIcon size={14} /> : <LinkIcon size={14} />}
                    <span>
                      {copiedMode === "wa" ? "Pesan Tersalin" : "Salin Pesan WhatsApp"}
                    </span>
                  </button>
                </div>
              </div>

              <p style={{ margin: 0, fontSize: "0.8125rem", color: "var(--ink-secondary)" }}>
                {createdResult.emailDelivery === "sent"
                  ? "Email undangan juga telah dikirim ke alamat penerima melalui Resend."
                  : createdResult.emailDelivery === "failed"
                    ? "Tautan berhasil dibuat, tetapi pengiriman email otomatis gagal. Silakan bagikan tautan di atas secara manual melalui WhatsApp atau email."
                    : "Pengiriman email otomatis belum dikonfigurasi. Bagikan tautan di atas secara langsung kepada anggota melalui WhatsApp, Telegram, atau email."}
              </p>

              <p style={{ margin: 0, fontSize: "0.78rem", color: "var(--ink-muted)" }}>
                Demi keamanan, tautan mentah ini hanya ditampilkan sekali. Jika hilang, batalkan
                undangan pada daftar lalu buat undangan baru.
              </p>
            </div>

            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setCreatedResult(null);
                  setEmail("");
                  setRole("anggota_internal");
                  setErrorMessage(null);
                  window.setTimeout(() => emailInputRef.current?.focus(), 0);
                }}
              >
                Undang Anggota Lain
              </button>
              <button type="button" className="btn btn-primary" onClick={onClose}>
                Selesai
              </button>
            </div>
          </>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} noValidate>
            <div className="modal-body">
              {errorMessage ? (
                <div
                  className="detail-banner"
                  role="alert"
                  style={{
                    borderColor: "var(--status-danger-border)",
                    backgroundColor: "var(--status-danger-bg)",
                    color: "var(--status-danger-text)",
                  }}
                >
                  <AlertIcon size={16} style={{ flexShrink: 0 }} />
                  <span>{errorMessage}</span>
                </div>
              ) : null}

              <div className="field-group">
                <label htmlFor="invite-email" className="field-label">
                  Alamat Email Anggota
                </label>
                <input
                  ref={emailInputRef}
                  id="invite-email"
                  type="email"
                  className="input"
                  placeholder="nama@organisasi.ac.id"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={submitting}
                  required
                />
                <span className="field-hint">
                  Penerima wajib masuk atau mendaftar menggunakan alamat email yang sama untuk
                  menerima undangan.
                </span>
              </div>

              <div className="field-group">
                <label htmlFor="invite-role" className="field-label">
                  Peran Ruang Kerja
                </label>
                <select
                  id="invite-role"
                  className="select"
                  value={role}
                  onChange={(e) => setRole(e.target.value as WorkspaceRole)}
                  disabled={submitting}
                >
                  {compatibleRoles.map((optionRole) => (
                    <option key={optionRole} value={optionRole}>
                      {DOMAIN_ROLE_LABELS[optionRole]}
                    </option>
                  ))}
                </select>
                <span className="field-hint">
                  {role === "anggota_internal"
                    ? "Dapat mengakses ruang kerja dan melihat daftar program kerja secara read-only."
                    : "Memiliki hak kelola penuh ruang kerja, kegiatan, dan keanggotaan."}
                </span>
              </div>
            </div>

            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={onClose}
                disabled={submitting}
              >
                Batal
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={submitting}
              >
                <MailIcon size={15} />
                <span>{submitting ? "Membuat undangan..." : "Buat Tautan Undangan"}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

export default function AnggotaView() {
  const { runtimeMode, activeWorkspace, data, refreshSession } = useDemoWorkspace();

  const [loadedWorkspaceId, setLoadedWorkspaceId] = useState<string | null>(
    null
  );
  const [members, setMembers] = useState<WorkspaceMemberDTO[]>([]);
  const [invitations, setInvitations] = useState<WorkspaceInvitationDTO[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [actionBanner, setActionBanner] = useState<{
    tone: "ok" | "error";
    text: string;
  } | null>(null);

  const [memberSearch, setMemberSearch] = useState("");
  const [memberStatusFilter, setMemberStatusFilter] = useState<"all" | MembershipStatus>("all");

  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [busyMemberId, setBusyMemberId] = useState<string | null>(null);
  const [confirmState, setConfirmState] = useState<
    | { kind: "deactivate_member"; member: WorkspaceMemberDTO }
    | { kind: "revoke_invitation"; invitation: WorkspaceInvitationDTO }
    | { kind: "change_admin_role"; member: WorkspaceMemberDTO; nextRole: WorkspaceRole }
    | null
  >(null);
  const [confirmSubmitting, setConfirmSubmitting] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const canManageMembers = Boolean(
    runtimeMode === "production_auth" && activeWorkspace?.canManageSettings
  );

  const activeWorkspaceId =
    runtimeMode === "production_auth" ? (activeWorkspace?.id ?? null) : null;
  const workspaceCanManage = Boolean(activeWorkspace?.canManageSettings);

  const reloadData = useCallback(async () => {
    setReloadNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    if (!activeWorkspaceId) {
      return;
    }

    const controller = new AbortController();
    let active = true;

    async function fetchDirectory() {
      setLoading(true);
      setErrorMessage(null);
      try {
        const [fetchedMembers, fetchedInvitations] = await Promise.all([
          apiListWorkspaceMembers(activeWorkspaceId!, {
            signal: controller.signal,
          }),
          workspaceCanManage
            ? apiListWorkspaceInvitations(activeWorkspaceId!, {
                signal: controller.signal,
              })
            : Promise.resolve<WorkspaceInvitationDTO[]>([]),
        ]);

        if (!active || controller.signal.aborted) return;
        setMembers(fetchedMembers);
        setInvitations(fetchedInvitations);
        setLoadedWorkspaceId(activeWorkspaceId);
      } catch (error) {
        if (!active || controller.signal.aborted) return;
        setErrorMessage(
          error instanceof ClientApiError
            ? error.message
            : "Gagal memuat data anggota ruang kerja."
        );
      } finally {
        if (active && !controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void fetchDirectory();
    return () => {
      active = false;
      controller.abort();
    };
  }, [activeWorkspaceId, workspaceCanManage, reloadNonce]);

  const visibleMembers = useMemo(
    () => (loadedWorkspaceId === activeWorkspaceId ? members : []),
    [loadedWorkspaceId, activeWorkspaceId, members]
  );
  const visibleInvitations = useMemo(
    () => (loadedWorkspaceId === activeWorkspaceId ? invitations : []),
    [loadedWorkspaceId, activeWorkspaceId, invitations]
  );

  const activeMembersCount = useMemo(
    () => visibleMembers.filter((m) => m.status === "active").length,
    [visibleMembers]
  );
  const activeAdminsCount = useMemo(
    () =>
      visibleMembers.filter(
        (m) => m.status === "active" && isAdminWorkspaceRole(m.role)
      ).length,
    [visibleMembers]
  );
  const pendingInvitationsCount = useMemo(
    () => visibleInvitations.filter((inv) => inv.status === "pending").length,
    [visibleInvitations]
  );

  const compatibleRoles = useMemo(
    () =>
      activeWorkspace
        ? getCompatibleRolesForMode(activeWorkspace.mode)
        : (["anggota_internal"] as const),
    [activeWorkspace]
  );

  const filteredProdMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    return visibleMembers.filter((m) => {
      if (memberStatusFilter !== "all" && m.status !== memberStatusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q) ||
        DOMAIN_ROLE_LABELS[m.role].toLowerCase().includes(q)
      );
    });
  }, [visibleMembers, memberSearch, memberStatusFilter]);

  const filteredDemoMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    if (!q) return data.members;
    return data.members.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.department.toLowerCase().includes(q) ||
        normalizeDemoRoleLabel(m.role).toLowerCase().includes(q)
    );
  }, [data.members, memberSearch]);

  const commitRoleChange = async (
    member: WorkspaceMemberDTO,
    nextRole: WorkspaceRole
  ): Promise<boolean> => {
    if (!activeWorkspace || nextRole === member.role || busyMemberId) return false;
    setActionBanner(null);
    setBusyMemberId(member.id);
    try {
      const updated = await apiUpdateWorkspaceMember(
        activeWorkspace.id,
        member.id,
        { role: nextRole }
      );
      setMembers((prev) =>
        prev.map((row) => (row.id === updated.id ? updated : row))
      );
      setActionBanner({
        tone: "ok",
        text: `Peran ${updated.name} berhasil diubah menjadi ${DOMAIN_ROLE_LABELS[updated.role]}.`,
      });
      return true;
    } catch (error) {
      const msg =
        error instanceof ClientApiError
          ? error.message
          : "Gagal memperbarui peran anggota.";
      setConfirmError(msg);
      setActionBanner({
        tone: "error",
        text: msg,
      });
      return false;
    } finally {
      setBusyMemberId(null);
    }
  };

  const handleRoleChange = async (
    member: WorkspaceMemberDTO,
    nextRole: WorkspaceRole
  ) => {
    if (!activeWorkspace || nextRole === member.role || busyMemberId) return;
    if (isAdminWorkspaceRole(member.role) || isAdminWorkspaceRole(nextRole)) {
      setConfirmError(null);
      setConfirmState({
        kind: "change_admin_role",
        member,
        nextRole,
      });
      return;
    }
    await commitRoleChange(member, nextRole);
  };

  const handleReactivateMember = async (member: WorkspaceMemberDTO) => {
    if (!activeWorkspace || busyMemberId) return;
    setActionBanner(null);
    setBusyMemberId(member.id);
    try {
      const updated = await apiUpdateWorkspaceMember(
        activeWorkspace.id,
        member.id,
        { status: "active" }
      );
      setMembers((prev) =>
        prev.map((row) => (row.id === updated.id ? updated : row))
      );
      setActionBanner({
        tone: "ok",
        text: `Keanggotaan ${updated.name} berhasil diaktifkan kembali.`,
      });
      await refreshSession();
    } catch (error) {
      setActionBanner({
        tone: "error",
        text:
          error instanceof ClientApiError
            ? error.message
            : "Gagal mengaktifkan kembali anggota.",
      });
    } finally {
      setBusyMemberId(null);
    }
  };

  const handleConfirmAction = async () => {
    if (!activeWorkspace || !confirmState || confirmSubmitting) return;
    setConfirmSubmitting(true);
    setConfirmError(null);
    setActionBanner(null);
    try {
      if (confirmState.kind === "change_admin_role") {
        const ok = await commitRoleChange(
          confirmState.member,
          confirmState.nextRole
        );
        if (ok) {
          setConfirmState(null);
        }
        return;
      }

      if (confirmState.kind === "deactivate_member") {
        const updated = await apiUpdateWorkspaceMember(
          activeWorkspace.id,
          confirmState.member.id,
          { status: "revoked" }
        );
        setMembers((prev) =>
          prev.map((row) => (row.id === updated.id ? updated : row))
        );
        setActionBanner({
          tone: "ok",
          text: `Akses ${updated.name} pada ruang kerja ini telah dicabut.`,
        });
        await refreshSession();
      } else {
        const revoked = await apiRevokeWorkspaceInvitation(
          activeWorkspace.id,
          confirmState.invitation.id
        );
        setInvitations((prev) =>
          prev.map((row) => (row.id === revoked.id ? revoked : row))
        );
        setActionBanner({
          tone: "ok",
          text: `Undangan untuk ${revoked.email} berhasil dibatalkan.`,
        });
      }
      setConfirmState(null);
    } catch (error) {
      setConfirmError(
        error instanceof ClientApiError
          ? error.message
          : "Gagal memproses perubahan."
      );
    } finally {
      setConfirmSubmitting(false);
    }
  };

  return (
    <AppShell
      title="Anggota & Peran"
      subtitle={
        activeWorkspace
          ? `${activeWorkspace.name} · Manajemen keanggotaan tingkat ruang kerja`
          : "Manajemen keanggotaan ruang kerja"
      }
      actions={
        canManageMembers ? (
          <button
            type="button"
            className="btn btn-sand"
            onClick={() => setInviteModalOpen(true)}
          >
            <PlusIcon size={15} />
            <span>Undang Anggota</span>
          </button>
        ) : undefined
      }
    >
      {runtimeMode === "local_demo" ? (
        <div className="member-stack">
          <div className="detail-banner warn" role="status">
            <LockIcon size={16} style={{ flexShrink: 0 }} />
            <span>
              Mode Demo menampilkan daftar anggota contoh. Pengiriman tautan
              undangan sekali pakai dan pembaruan peran aktif pada akun terdaftar.
            </span>
          </div>

          <section className="panel" aria-labelledby="demo-members-heading">
            <div className="panel-header">
              <div>
                <h2 id="demo-members-heading" className="panel-title">
                  Daftar Anggota Simulasi ({filteredDemoMembers.length})
                </h2>
                <p className="panel-subtitle">
                  Data contoh pengurus &amp; panitia untuk pratinjau ruang kerja.
                </p>
              </div>
              <div className="search-box" style={{ maxWidth: 280 }}>
                <span className="search-icon" aria-hidden="true">
                  <SearchIcon size={15} />
                </span>
                <label htmlFor="search-demo-members" className="sr-only">
                  Cari anggota simulasi
                </label>
                <input
                  id="search-demo-members"
                  type="search"
                  className="input search-input"
                  placeholder="Cari nama, bidang, atau peran..."
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                />
              </div>
            </div>
            {filteredDemoMembers.length === 0 ? (
              <div className="empty-state">
                <h3 className="empty-title">Anggota tidak ditemukan</h3>
                <p className="empty-desc">
                  Coba kata kunci nama, bidang, atau peran lain.
                </p>
              </div>
            ) : (
              <div>
                {filteredDemoMembers.map((demoMember) => {
                  const formattedRole = normalizeDemoRoleLabel(demoMember.role);
                  return (
                    <div key={demoMember.id} className="member-directory-row">
                      <div className="member-identity">
                        <span className="member-avatar" aria-hidden="true">
                          {getInitials(demoMember.name)}
                        </span>
                        <div className="member-info">
                          <div className="member-name-row">
                            <span className="member-name">{demoMember.name}</span>
                            {demoMember.isExternal ? (
                              <span className="badge badge-warn">Eksternal</span>
                            ) : null}
                          </div>
                          <span className="member-email">
                            {demoMember.department}
                          </span>
                        </div>
                      </div>
                      <div className="member-directory-meta-col">
                        <span className="badge badge-neutral">
                          {formattedRole}
                        </span>
                        <span className="badge badge-ok">Aktif</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      ) : (
        <div className="member-stack">
          {!canManageMembers ? (
            <div className="detail-banner" role="status">
              <LockIcon size={16} style={{ flexShrink: 0 }} />
              <span>
                Anda masuk sebagai{" "}
                <strong>
                  {activeWorkspace
                    ? DOMAIN_ROLE_LABELS[activeWorkspace.role]
                    : "Anggota"}
                </strong>
                . Daftar anggota aktif ditampilkan dalam mode baca saja. Hanya{" "}
                {activeWorkspace?.mode === "independent"
                  ? "Ketua Panitia Independen"
                  : "Admin / Ketua Organisasi"}{" "}
                yang dapat mengundang anggota atau mengubah peran.
              </span>
            </div>
          ) : null}

          {actionBanner ? (
            <div
              className={`info-callout ${actionBanner.tone === "error" ? "danger" : "ok"}`}
              role={actionBanner.tone === "error" ? "alert" : "status"}
            >
              {actionBanner.tone === "error" ? (
                <AlertIcon size={16} style={{ flexShrink: 0 }} />
              ) : (
                <CheckIcon
                  size={16}
                  style={{ flexShrink: 0, color: "var(--accent-forest)" }}
                />
              )}
              <span>{actionBanner.text}</span>
            </div>
          ) : null}

          <section
            className="member-kpi-strip"
            aria-label="Ringkasan keanggotaan ruang kerja"
          >
            <div className="kpi-cell">
              <span className="kpi-label">Anggota Aktif</span>
              <div className="kpi-value-row">
                <span className="kpi-value">
                  {loading && visibleMembers.length === 0
                    ? "—"
                    : activeMembersCount}
                </span>
              </div>
              <span className="kpi-meta">Memiliki akses aktif ke ruang kerja</span>
            </div>

            <div className="kpi-cell">
              <span className="kpi-label">Pengelola Ruang Kerja</span>
              <div className="kpi-value-row">
                <span className="kpi-value">
                  {loading && visibleMembers.length === 0 ? "—" : activeAdminsCount}
                </span>
              </div>
              <span className="kpi-meta">
                {activeWorkspace?.mode === "independent"
                  ? "Ketua Panitia Independen aktif"
                  : "Admin / Ketua Organisasi aktif"}
              </span>
            </div>

            <div className="kpi-cell">
              <span className="kpi-label">Undangan Tertunda</span>
              <div className="kpi-value-row">
                <span className="kpi-value">
                  {!canManageMembers
                    ? "—"
                    : loading && visibleInvitations.length === 0
                      ? "0"
                      : pendingInvitationsCount}
                </span>
              </div>
              <span className="kpi-meta">
                {canManageMembers
                  ? "Menunggu konfirmasi penerima"
                  : "Khusus pengelola ruang kerja"}
              </span>
            </div>
          </section>

          <section className="panel" aria-labelledby="members-directory-heading">
            <div className="panel-header">
              <div>
                <h2 id="members-directory-heading" className="panel-title">
                  Daftar Anggota Ruang Kerja ({filteredProdMembers.length})
                </h2>
                <p className="panel-subtitle">
                  Peran tingkat ruang kerja menentukan hak akses dasar pengelolaan organisasi.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => void reloadData()}
                disabled={loading}
              >
                <RefreshIcon size={14} />
                <span>Muat Ulang</span>
              </button>
            </div>

            {visibleMembers.length > 0 ? (
              <div
                style={{
                  padding: "12px 18px",
                  borderBottom: "1px solid var(--border-subtle)",
                  backgroundColor: "var(--bg-subtle)",
                }}
              >
                <div className="toolbar-row">
                  <div className="search-box">
                    <span className="search-icon" aria-hidden="true">
                      <SearchIcon size={15} />
                    </span>
                    <label htmlFor="search-prod-members" className="sr-only">
                      Cari anggota ruang kerja
                    </label>
                    <input
                      id="search-prod-members"
                      type="search"
                      className="input search-input"
                      placeholder="Cari nama, email, atau peran..."
                      value={memberSearch}
                      onChange={(e) => setMemberSearch(e.target.value)}
                    />
                  </div>
                  <div className="filter-tabs" role="group" aria-label="Filter status anggota">
                    {(
                      [
                        { id: "all", label: "Semua" },
                        { id: "active", label: "Aktif" },
                        { id: "revoked", label: "Dicabut" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={memberStatusFilter === opt.id}
                        className={`filter-tab ${memberStatusFilter === opt.id ? "active" : ""}`}
                        onClick={() => setMemberStatusFilter(opt.id)}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : null}

            {errorMessage ? (
              <div className="empty-state" role="alert">
                <AlertIcon
                  size={22}
                  style={{ color: "var(--status-danger-text)" }}
                />
                <h3 className="empty-title">Gagal memuat daftar anggota</h3>
                <p className="empty-desc">{errorMessage}</p>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => void reloadData()}
                >
                  Coba Lagi
                </button>
              </div>
            ) : loading && visibleMembers.length === 0 ? (
              <div
                className="skeleton-list"
                role="status"
                aria-live="polite"
                aria-label="Memuat daftar anggota"
              >
                {[0, 1, 2].map((idx) => (
                  <div key={idx} className="skeleton-row">
                    <div className="skeleton-line lg w-40" />
                    <div className="skeleton-line w-60" />
                  </div>
                ))}
              </div>
            ) : filteredProdMembers.length === 0 ? (
              <div className="empty-state">
                <UsersIcon size={24} style={{ color: "var(--ink-muted)" }} />
                <h3 className="empty-title">
                  {visibleMembers.length === 0
                    ? "Belum ada anggota terdaftar"
                    : "Tidak ada anggota sesuai filter"}
                </h3>
                <p className="empty-desc">
                  {visibleMembers.length === 0
                    ? "Undang pengurus lain untuk mulai berkolaborasi dalam ruang kerja ini."
                    : "Ubah kata kunci pencarian atau pilih status lain."}
                </p>
                {visibleMembers.length > 0 ? (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ marginTop: 6 }}
                    onClick={() => {
                      setMemberSearch("");
                      setMemberStatusFilter("all");
                    }}
                  >
                    Atur Ulang Filter
                  </button>
                ) : null}
              </div>
            ) : (
              <div>
                {filteredProdMembers.map((member) => {
                  const statusMeta = memberStatusLabel(member.status);
                  const isBusy = busyMemberId === member.id;
                  return (
                    <div
                      key={member.id}
                      className="member-directory-row"
                      data-testid={`member-row-${member.email}`}
                    >
                      <div className="member-identity">
                        <span className="member-avatar" aria-hidden="true">
                          {getInitials(member.name)}
                        </span>
                        <div className="member-info">
                          <div className="member-name-row">
                            <span className="member-name">{member.name}</span>
                            {member.isCurrentUser ? (
                              <span className="badge badge-neutral">Anda</span>
                            ) : null}
                            <span className={statusMeta.className}>
                              {statusMeta.label}
                            </span>
                          </div>
                          <span className="member-email">{member.email}</span>
                          <div className="member-submeta">
                            <span>{DOMAIN_ROLE_LABELS[member.role]}</span>
                            <span>·</span>
                            <span>
                              Bergabung {formatDateTimeId(member.createdAt)}
                            </span>
                            {member.invitedByName ? (
                              <>
                                <span>·</span>
                                <span>Diundang oleh {member.invitedByName}</span>
                              </>
                            ) : null}
                          </div>
                        </div>
                      </div>

                      {canManageMembers && !member.isCurrentUser ? (
                        <div className="member-controls">
                          <select
                            aria-label={`Ubah peran untuk ${member.name}`}
                            className="select member-role-select"
                            value={member.role}
                            disabled={isBusy || member.status !== "active"}
                            onChange={(e) =>
                              void handleRoleChange(
                                member,
                                e.target.value as WorkspaceRole
                              )
                            }
                          >
                            {compatibleRoles.map((optionRole) => (
                              <option key={optionRole} value={optionRole}>
                                {DOMAIN_ROLE_LABELS[optionRole]}
                              </option>
                            ))}
                          </select>

                          {member.status === "active" ? (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              disabled={isBusy}
                              onClick={() =>
                                setConfirmState({
                                  kind: "deactivate_member",
                                  member,
                                })
                              }
                            >
                              Cabut Akses
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              disabled={isBusy}
                              onClick={() => void handleReactivateMember(member)}
                            >
                              Aktifkan Kembali
                            </button>
                          )}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {canManageMembers ? (
            <section
              className="panel"
              aria-labelledby="workspace-invitations-heading"
            >
              <div className="panel-header">
                <div>
                  <h2
                    id="workspace-invitations-heading"
                    className="panel-title"
                  >
                    Riwayat Undangan Ruang Kerja
                  </h2>
                  <p className="panel-subtitle">
                    Setiap tautan undangan terikat ke satu email dan hanya berlaku
                    satu kali selama 7 hari.
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setInviteModalOpen(true)}
                >
                  <PlusIcon size={14} />
                  <span>Buat Undangan</span>
                </button>
              </div>

              {loading && visibleInvitations.length === 0 ? (
                <div className="skeleton-list" role="status" aria-label="Memuat daftar undangan">
                  {[0, 1].map((idx) => (
                    <div key={idx} className="skeleton-row">
                      <div className="skeleton-line w-60" />
                      <div className="skeleton-line w-40" />
                    </div>
                  ))}
                </div>
              ) : visibleInvitations.length === 0 ? (
                <div className="empty-state">
                  <MailIcon size={24} style={{ color: "var(--ink-muted)" }} />
                  <h3 className="empty-title">Belum ada undangan dikirim</h3>
                  <p className="empty-desc">
                    Buat tautan undangan untuk menambahkan pengurus atau anggota
                    internal baru ke ruang kerja ini.
                  </p>
                </div>
              ) : (
                <div>
                  {visibleInvitations.map((inv) => {
                    const statusMeta = invitationStatusLabel(inv.status);
                    return (
                      <div
                        key={inv.id}
                        className="invitation-row"
                        data-testid={`invitation-row-${inv.email}`}
                      >
                        <div className="member-info">
                          <div className="member-name-row">
                            <span className="member-name">{inv.email}</span>
                            <span className={statusMeta.className}>
                              {statusMeta.label}
                            </span>
                          </div>
                          <div className="member-submeta">
                            <span>{DOMAIN_ROLE_LABELS[inv.role]}</span>
                            <span>·</span>
                            <span>Diundang oleh {inv.invitedByName}</span>
                            <span>·</span>
                            <span>
                              Berakhir {formatDateTimeId(inv.expiresAt)}
                            </span>
                          </div>
                        </div>

                        {inv.status === "pending" ? (
                          <div className="invitation-controls">
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() =>
                                setConfirmState({
                                  kind: "revoke_invitation",
                                  invitation: inv,
                                })
                              }
                            >
                              Batalkan Undangan
                            </button>
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          ) : null}
        </div>
      )}

      {inviteModalOpen && activeWorkspace ? (
        <InviteMemberModal
          workspaceId={activeWorkspace.id}
          workspaceName={activeWorkspace.name}
          workspaceMode={activeWorkspace.mode}
          onClose={() => setInviteModalOpen(false)}
          onCreated={reloadData}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(confirmState)}
        title={
          confirmState?.kind === "deactivate_member"
            ? "Cabut Akses Anggota?"
            : confirmState?.kind === "change_admin_role"
              ? "Konfirmasi Perubahan Hak Admin?"
              : "Batalkan Undangan?"
        }
        description={
          confirmState?.kind === "deactivate_member"
            ? `${confirmState.member.name} (${confirmState.member.email}) akan langsung kehilangan akses ke ruang kerja ini. Anda masih dapat mengaktifkannya kembali kapan saja.`
            : confirmState?.kind === "change_admin_role"
              ? isAdminWorkspaceRole(confirmState.nextRole)
                ? `${confirmState.member.name} akan dipromosikan menjadi ${DOMAIN_ROLE_LABELS[confirmState.nextRole]} dengan hak kelola penuh atas ruang kerja, kegiatan, arsip, dan anggota. Lanjutkan?`
                : `${confirmState.member.name} akan diturunkan dari peran pengelola menjadi ${DOMAIN_ROLE_LABELS[confirmState.nextRole]}. Lanjutkan?`
              : `Tautan undangan untuk ${confirmState?.invitation.email ?? ""} tidak akan bisa digunakan lagi setelah dibatalkan.`
        }
        confirmLabel={
          confirmState?.kind === "deactivate_member"
            ? "Ya, Cabut Akses"
            : confirmState?.kind === "change_admin_role"
              ? "Ya, Ubah Peran"
              : "Ya, Batalkan Undangan"
        }
        danger={confirmState?.kind !== "change_admin_role"}
        loading={confirmSubmitting}
        error={confirmError}
        onClose={() => {
          if (!confirmSubmitting) {
            setConfirmState(null);
            setConfirmError(null);
          }
        }}
        onConfirm={() => void handleConfirmAction()}
      />
    </AppShell>
  );
}
