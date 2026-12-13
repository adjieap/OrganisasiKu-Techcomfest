"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  ACTIVE_WORKSPACE_HINT_KEY,
  DOMAIN_ROLE_LABELS,
  useAppSession,
} from "@/components/demo-provider";
import {
  AlertIcon,
  ArrowRightIcon,
  BrandMarkIcon,
  CheckIcon,
  LockIcon,
  LogOutIcon,
  MailIcon,
} from "@/components/icons";
import { apiAcceptInvitation, apiPreviewInvitation } from "@/lib/api/members";
import { ClientApiError } from "@/lib/auth/client";
import type { InvitationPreviewDTO } from "@/types/member";

interface InvitationAcceptViewProps {
  token: string;
}

function formatDateId(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
}

export default function InvitationAcceptView({
  token,
}: InvitationAcceptViewProps) {
  const router = useRouter();
  const {
    runtimeMode,
    sessionStatus,
    user,
    refreshSession,
    signOut,
  } = useAppSession();

  const [preview, setPreview] = useState<InvitationPreviewDTO | null>(null);
  const [loading, setLoading] = useState(runtimeMode !== "local_demo");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [accepting, setAccepting] = useState(false);
  const [switchingAccount, setSwitchingAccount] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [acceptedWorkspaceName, setAcceptedWorkspaceName] = useState<
    string | null
  >(null);

  const invitePath = `/undangan/${encodeURIComponent(token)}`;
  const loginHref = `/login?next=${encodeURIComponent(invitePath)}`;
  const registerHref = `/register?next=${encodeURIComponent(invitePath)}`;

  useEffect(() => {
    if (runtimeMode === "local_demo") {
      return;
    }

    const controller = new AbortController();
    let active = true;

    async function fetchPreview() {
      setLoading(true);
      setLoadError(null);
      try {
        const data = await apiPreviewInvitation(token, {
          signal: controller.signal,
        });
        if (!active || controller.signal.aborted) return;
        setPreview(data);
      } catch (error) {
        if (!active || controller.signal.aborted) return;
        setPreview(null);
        setLoadError(
          error instanceof ClientApiError
            ? error.message
            : "Tautan undangan tidak valid atau gagal dimuat."
        );
      } finally {
        if (active && !controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void fetchPreview();
    return () => {
      active = false;
      controller.abort();
    };
  }, [runtimeMode, token, sessionStatus, user?.userId]);

  const handleAccept = async () => {
    if (accepting) return;
    setActionError(null);
    setAccepting(true);
    try {
      const result = await apiAcceptInvitation(token);
      setAcceptedWorkspaceName(result.workspaceName);
      try {
        window.localStorage.setItem(
          ACTIVE_WORKSPACE_HINT_KEY,
          result.workspaceId
        );
      } catch {
        // Ignore storage restrictions; refreshSession still loads the new workspace.
      }
      await refreshSession();
      router.replace("/");
      router.refresh();
    } catch (error) {
      setActionError(
        error instanceof ClientApiError
          ? error.message
          : "Gagal menerima undangan ruang kerja."
      );
      setAccepting(false);
    }
  };

  const handleSwitchAccount = async () => {
    if (switchingAccount) return;
    setSwitchingAccount(true);
    setActionError(null);
    const result = await signOut();
    if (!result.ok) {
      setActionError(result.error);
      setSwitchingAccount(false);
      return;
    }
    router.replace(loginHref);
    router.refresh();
  };

  return (
    <div className="gate-screen">
      <main className="invite-accept-card" aria-labelledby="invite-page-title">
        <div className="brand-lockup">
          <span className="brand-mark">
            <BrandMarkIcon size={17} />
          </span>
          <span className="brand-text">
            <span className="brand-name">OrganisasiKu</span>
            <span className="brand-org">Undangan Ruang Kerja</span>
          </span>
        </div>

        {runtimeMode === "local_demo" ? (
          <>
            <h1 id="invite-page-title" className="auth-card-title">
              Undangan Ruang Kerja Memerlukan Mode Produksi
            </h1>
            <p className="auth-card-subtitle">
              Tautan undangan anggota diverifikasi di server menggunakan basis data
              PostgreSQL dan sesi Better Auth.
            </p>
            <Link href="/" className="btn btn-primary" style={{ justifyContent: "center" }}>
              Kembali ke Dashboard Demo
            </Link>
          </>
        ) : acceptedWorkspaceName ? (
          <>
            <div className="detail-banner" role="status">
              <CheckIcon
                size={16}
                style={{ flexShrink: 0, color: "var(--accent-forest)" }}
              />
              <span>
                Berhasil bergabung ke <strong>{acceptedWorkspaceName}</strong>!
                Mengalihkan ke Dashboard...
              </span>
            </div>
          </>
        ) : loading ? (
          <div role="status" aria-live="polite">
            <h1 id="invite-page-title" className="auth-card-title">
              Memeriksa Tautan Undangan...
            </h1>
            <p className="auth-card-subtitle">
              Mohon tunggu sebentar sementara sistem memverifikasi keabsahan undangan Anda.
            </p>
          </div>
        ) : loadError || !preview ? (
          <>
            <h1 id="invite-page-title" className="auth-card-title">
              Tautan Undangan Tidak Ditemukan
            </h1>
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
              <span>
                {loadError ??
                  "Tautan undangan tidak ditemukan atau mungkin sudah tidak valid."}
              </span>
            </div>
            <Link href="/login" className="btn btn-secondary" style={{ justifyContent: "center" }}>
              Ke Halaman Masuk
            </Link>
          </>
        ) : (
          <>
            <div>
              <h1 id="invite-page-title" className="auth-card-title">
                Undangan ke {preview.workspaceName}
              </h1>
              <p className="auth-card-subtitle">
                <strong>{preview.inviterName}</strong> mengundang Anda bergabung ke ruang
                kerja ini.
              </p>
            </div>

            <dl className="invite-accept-summary info-dl">
              <div className="info-dl-row">
                <dt>Ruang Kerja</dt>
                <dd>
                  {preview.workspaceName} (
                  {preview.workspaceMode === "independent"
                    ? "Kepanitiaan Independen"
                    : "Organisasi"}
                  )
                </dd>
              </div>
              <div className="info-dl-row">
                <dt>Peran yang Diberikan</dt>
                <dd>{DOMAIN_ROLE_LABELS[preview.role]}</dd>
              </div>
              <div className="info-dl-row">
                <dt>Email Penerima</dt>
                <dd>{preview.maskedEmail}</dd>
              </div>
              <div className="info-dl-row">
                <dt>Berlaku Hingga</dt>
                <dd>{formatDateId(preview.expiresAt)}</dd>
              </div>
            </dl>

            {actionError ? (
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
                <span>{actionError}</span>
              </div>
            ) : null}

            {preview.status !== "pending" ? (
              <div className="invite-accept-actions">
                <div className="detail-banner warn" role="status">
                  <LockIcon size={16} style={{ flexShrink: 0 }} />
                  <span>
                    {preview.status === "accepted"
                      ? "Undangan ini sudah pernah diterima dan tidak dapat digunakan kembali."
                      : preview.status === "revoked"
                        ? "Undangan ini telah dibatalkan oleh pengelola ruang kerja."
                        : "Undangan ini telah melewati masa berlaku. Minta pengelola ruang kerja membuat tautan undangan baru."}
                  </span>
                </div>
                <Link
                  href={sessionStatus === "authenticated" ? "/" : "/login"}
                  className="btn btn-secondary"
                  style={{ justifyContent: "center" }}
                >
                  {sessionStatus === "authenticated"
                    ? "Buka Dashboard"
                    : "Ke Halaman Masuk"}
                </Link>
              </div>
            ) : sessionStatus === "loading" ? (
              <p className="auth-card-subtitle" role="status">
                Memeriksa status sesi akun Anda...
              </p>
            ) : sessionStatus !== "authenticated" || !user ? (
              <div className="invite-accept-actions">
                <div className="detail-banner" role="status">
                  <MailIcon size={16} style={{ flexShrink: 0 }} />
                  <span>
                    Masuk atau daftar akun menggunakan alamat email{" "}
                    <strong>{preview.maskedEmail}</strong> untuk menerima undangan ini.
                  </span>
                </div>
                <Link
                  href={loginHref}
                  className="btn btn-primary"
                  style={{ justifyContent: "center" }}
                >
                  <span>Masuk untuk Menerima Undangan</span>
                  <ArrowRightIcon size={15} />
                </Link>
                <Link
                  href={registerHref}
                  className="btn btn-secondary"
                  style={{ justifyContent: "center" }}
                >
                  <span>Belum Punya Akun? Daftar Sekarang</span>
                </Link>
              </div>
            ) : preview.emailMatchesCurrentUser === false ? (
              <div className="invite-accept-actions">
                <div className="detail-banner warn" role="alert">
                  <AlertIcon size={16} style={{ flexShrink: 0 }} />
                  <span>
                    Anda sedang masuk sebagai <strong>{user.email}</strong>, namun
                    undangan ini ditujukan untuk{" "}
                    <strong>{preview.maskedEmail}</strong>. Keluar lalu masuk dengan
                    akun email yang sesuai.
                  </span>
                </div>
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ justifyContent: "center" }}
                  disabled={switchingAccount}
                  onClick={() => void handleSwitchAccount()}
                >
                  <LogOutIcon size={15} />
                  <span>
                    {switchingAccount
                      ? "Mengalihkan akun..."
                      : "Keluar & Masuk dengan Akun Lain"}
                  </span>
                </button>
                <Link
                  href="/"
                  className="btn btn-secondary"
                  style={{ justifyContent: "center" }}
                >
                  Kembali ke Ruang Kerja Saat Ini
                </Link>
              </div>
            ) : (
              <div className="invite-accept-actions">
                <p style={{ margin: 0, fontSize: "0.8125rem", color: "var(--ink-secondary)" }}>
                  Masuk sebagai <strong>{user.name}</strong> ({user.email}).
                </p>
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ justifyContent: "center" }}
                  disabled={accepting}
                  onClick={() => void handleAccept()}
                >
                  <CheckIcon size={15} />
                  <span>
                    {accepting
                      ? "Menambahkan ke ruang kerja..."
                      : "Terima Undangan & Gabung Ruang Kerja"}
                  </span>
                </button>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
