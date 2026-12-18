"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState, type FormEvent } from "react";
import { useAppSession } from "@/components/demo-provider";
import { AlertIcon, ArrowRightIcon, BrandMarkIcon } from "@/components/icons";
import { sanitizeRedirectPath } from "@/lib/auth/safe-redirect";

function LoginIntroVideo() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [muted, setMuted] = useState(true);
  const [volume, setVolume] = useState(1);

  const soundEnabled = !muted && volume > 0;

  const toggleSound = () => {
    const video = videoRef.current;
    if (!video) return;

    const shouldMute = !video.muted && video.volume > 0;
    if (!shouldMute && video.volume === 0) video.volume = 1;
    video.muted = shouldMute;
    setMuted(video.muted);
    setVolume(video.volume);

    if (!shouldMute && video.paused) {
      void video.play().catch(() => {
        // Native playback controls remain available if autoplay is restricted.
      });
    }
  };

  return (
    <figure
      aria-label="Video pengenalan OrganisasiKu dan SDG 3"
      style={{ margin: "0 0 28px", minWidth: 0 }}
    >
      <video
        ref={videoRef}
        src="/videos/intro.mp4"
        aria-label="Pengenalan fitur OrganisasiKu"
        autoPlay
        loop
        muted={muted}
        playsInline
        controls
        onVolumeChange={(event) => {
          setMuted(event.currentTarget.muted);
          setVolume(event.currentTarget.volume);
        }}
        style={{
          display: "block",
          width: "100%",
          height: "auto",
          aspectRatio: "16 / 9",
          objectFit: "contain",
          backgroundColor: "var(--bg-sidebar)",
          border: "1px solid var(--bg-sidebar-border)",
          borderRadius: "var(--radius-md)",
        }}
      >
        Browser Anda tidak mendukung pemutaran video.
      </video>
      <figcaption
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
          marginTop: 10,
          fontSize: "0.8125rem",
          color: "var(--ink-on-forest-muted)",
        }}
      >
        <span>Pengenalan OrganisasiKu · 50 detik</span>
        <button
          type="button"
          className="btn btn-sm"
          onClick={toggleSound}
          style={{
            minHeight: 44,
            backgroundColor: "transparent",
            border: "1px solid var(--bg-sidebar-border)",
            color: "var(--ink-on-forest)",
            borderRadius: "var(--radius-md)",
          }}
        >
          {soundEnabled ? "Matikan suara" : "Aktifkan suara"}
        </button>
      </figcaption>
    </figure>
  );
}

function LoginPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = sanitizeRedirectPath(searchParams.get("next"), "/");
  const isExpiredReason = searchParams.get("reason") === "expired";

  const {
    runtimeMode,
    sessionStatus,
    configError,
    workspaces,
    signIn,
    signInDemoQuick,
  } = useAppSession();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (sessionStatus === "authenticated") {
      if (nextPath.startsWith("/undangan/")) {
        router.replace(nextPath);
      } else if (workspaces.length === 0) {
        router.replace("/onboarding");
      } else {
        router.replace(nextPath);
      }
    }
  }, [sessionStatus, workspaces.length, nextPath, router]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setErrorMessage(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes("@")) {
      setErrorMessage("Masukkan alamat email yang valid.");
      return;
    }
    if (password.length < 8) {
      setErrorMessage("Kata sandi minimal 8 karakter.");
      return;
    }

    setSubmitting(true);
    try {
      const result = await signIn({ email: trimmedEmail, password });
      if (!result.ok) {
        setErrorMessage(result.error);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-layout">
      <aside className="auth-aside" aria-label="Tentang OrganisasiKu">
        <div>
          <div className="brand-lockup" style={{ marginBottom: 36 }}>
            <span className="brand-mark">
              <BrandMarkIcon size={24} />
            </span>
            <span className="brand-text">
              <span className="brand-name">OrganisasiKu</span>
              <span className="brand-org">Ruang Kerja Organisasi Mahasiswa</span>
            </span>
          </div>

          <LoginIntroVideo />

          <h1 className="auth-aside-title">
            Satu ruang kerja terstruktur untuk program kerja dan kepanitiaan.
          </h1>
          <p className="auth-aside-copy">
            Kelola ruang kerja organisasi maupun kepanitiaan independen, pantau
            progres tugas lintas divisi, dan jaga keteraturan tautan dokumen
            administrasi sejak awal hingga arsip.
          </p>

          <ul className="auth-facts">
            <li>
              <span className="auth-fact-dot" aria-hidden="true" />
              <span>
                Isolasi multi-ruang kerja untuk BEM, Himpunan, UKM, dan panitia
                independen.
              </span>
            </li>
            <li>
              <span className="auth-fact-dot" aria-hidden="true" />
              <span>
                Pemantauan Event Health deterministik untuk mendeteksi tugas
                terlambat sebelum hari-H.
              </span>
            </li>
            <li>
              <span className="auth-fact-dot" aria-hidden="true" />
              <span>
                Tautan terpusat untuk Proposal, Surat, Notulen, dan LPJ tanpa
                memaksa pindah dari Google Drive.
              </span>
            </li>
          </ul>
        </div>

        <div className="auth-aside-footer">
          {runtimeMode === "local_demo"
            ? "Berjalan pada Mode Demo Lokal — data dan sesi simulasi tersimpan di browser ini."
            : "Autentikasi berbasis sesi server menggunakan Better Auth dan PostgreSQL."}
        </div>
      </aside>

      <main className="auth-main">
        <div className="auth-card">
          <div>
            <h2 className="auth-card-title">Masuk ke OrganisasiKu</h2>
            <p className="auth-card-subtitle">
              Gunakan email dan kata sandi akun Anda untuk mengakses ruang kerja.
            </p>
          </div>

          {isExpiredReason ? (
            <div className="detail-banner warn" role="status">
              <AlertIcon size={16} style={{ flexShrink: 0 }} />
              <span>Sesi Anda telah berakhir. Silakan masuk kembali untuk melanjutkan.</span>
            </div>
          ) : null}

          {sessionStatus === "config_error" && configError ? (
            <div className="detail-banner warn" role="alert">
              <AlertIcon size={16} style={{ flexShrink: 0 }} />
              <span>{configError}</span>
            </div>
          ) : null}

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

          <form className="auth-form" onSubmit={(e) => void handleSubmit(e)} noValidate>
            <div className="field-group">
              <label htmlFor="login-email" className="field-label">
                Alamat Email
              </label>
              <input
                id="login-email"
                type="email"
                autoComplete="email"
                className="input"
                placeholder="nama@organisasi.ac.id"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={submitting || sessionStatus === "config_error"}
                required
                autoFocus
              />
            </div>

            <div className="field-group">
              <label htmlFor="login-password" className="field-label">
                Kata Sandi
              </label>
              <input
                id="login-password"
                type="password"
                autoComplete="current-password"
                className="input"
                placeholder="Minimal 8 karakter"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={submitting || sessionStatus === "config_error"}
                required
              />
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              style={{ width: "100%", marginTop: 4 }}
              disabled={submitting || sessionStatus === "config_error"}
            >
              {submitting ? "Memeriksa akun..." : "Masuk"}
            </button>
          </form>

          <div className="demo-callout" aria-label="Akses mode demo publik tanpa login">
            <div>
              <strong>Coba Tanpa Login</strong> — Jelajahi seluruh fitur
              OrganisasiKu langsung dengan data simulasi HMIF &amp; Panitia
              Independen di browser Anda, tanpa perlu membuat akun.
            </div>
            <div className="demo-callout-actions">
              <Link
                href="/demo"
                className="btn btn-secondary"
                style={{ width: "100%", justifyContent: "center" }}
              >
                <span>Buka Mode Demo Tanpa Login</span>
                <ArrowRightIcon size={15} />
              </Link>
              {runtimeMode === "local_demo" ? (
                <>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ width: "100%", justifyContent: "center" }}
                    onClick={() => signInDemoQuick("admin")}
                  >
                    Masuk Demo Lokal: Nadia Kusuma (Admin · 2 Ruang Kerja)
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ width: "100%", justifyContent: "center" }}
                    onClick={() => signInDemoQuick("member")}
                  >
                    Masuk Demo Lokal: Ilham Ramadhan (Anggota Internal)
                  </button>
                </>
              ) : null}
            </div>
          </div>

          <div className="auth-footer-link">
            Belum memiliki akun?{" "}
            <Link
              href={
                nextPath !== "/"
                  ? `/register?next=${encodeURIComponent(nextPath)}`
                  : "/register"
              }
            >
              Daftar sekarang
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="gate-screen">
          <div className="gate-card">Memuat halaman masuk...</div>
        </div>
      }
    >
      <LoginPageContent />
    </Suspense>
  );
}
