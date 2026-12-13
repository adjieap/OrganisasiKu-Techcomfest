"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, type FormEvent } from "react";
import { useAppSession } from "@/components/demo-provider";
import { AlertIcon, ArrowRightIcon, BrandMarkIcon } from "@/components/icons";
import { sanitizeRedirectPath } from "@/lib/auth/safe-redirect";

function RegisterPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = sanitizeRedirectPath(searchParams.get("next"), "/");

  const { runtimeMode, sessionStatus, configError, workspaces, signUp } =
    useAppSession();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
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

    if (name.trim().length < 2) {
      setErrorMessage("Nama lengkap minimal 2 karakter.");
      return;
    }
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes("@")) {
      setErrorMessage("Masukkan alamat email yang valid.");
      return;
    }
    if (password.length < 8) {
      setErrorMessage("Kata sandi minimal 8 karakter.");
      return;
    }
    if (password !== confirmPassword) {
      setErrorMessage("Konfirmasi kata sandi tidak sama.");
      return;
    }

    setSubmitting(true);
    try {
      const result = await signUp({
        name: name.trim(),
        email: trimmedEmail,
        password,
      });
      if (!result.ok) {
        setErrorMessage(result.error);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-layout">
      <aside className="auth-aside" aria-label="Tentang pendaftaran OrganisasiKu">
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

          <h1 className="auth-aside-title">
            Mulai ruang kerja organisasi atau kepanitiaan baru dalam satu langkah.
          </h1>
          <p className="auth-aside-copy">
            Setelah mendaftar, Anda akan diarahkan membuat ruang kerja pertama
            sebagai pengurus organisasi atau ketua panitia independen.
          </p>

          <ul className="auth-facts">
            <li>
              <span className="auth-fact-dot" aria-hidden="true" />
              <span>
                Peran awal ditetapkan otomatis oleh sistem sesuai mode ruang
                kerja yang Anda buat.
              </span>
            </li>
            <li>
              <span className="auth-fact-dot" aria-hidden="true" />
              <span>
                Satu akun dapat bergabung dan berpindah antar beberapa ruang
                kerja organisasi atau kepanitiaan.
              </span>
            </li>
          </ul>
        </div>

        <div className="auth-aside-footer">
          Verifikasi email transaksional belum diaktifkan pada tahap ini.
        </div>
      </aside>

      <main className="auth-main">
        <div className="auth-card">
          <div>
            <h2 className="auth-card-title">Buat Akun Baru</h2>
            <p className="auth-card-subtitle">
              {runtimeMode === "local_demo"
                ? "Akun demo disimpan lokal di browser untuk menguji alur pendaftaran hingga onboarding ruang kerja."
                : "Daftarkan akun OrganisasiKu Anda untuk membuat atau mengakses ruang kerja."}
            </p>
          </div>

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
              <label htmlFor="reg-name" className="field-label">
                Nama Lengkap
              </label>
              <input
                id="reg-name"
                type="text"
                autoComplete="name"
                className="input"
                placeholder="Contoh: Bagas Mahendra"
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={submitting || sessionStatus === "config_error"}
                required
                autoFocus
              />
            </div>

            <div className="field-group">
              <label htmlFor="reg-email" className="field-label">
                Alamat Email
              </label>
              <input
                id="reg-email"
                type="email"
                autoComplete="email"
                className="input"
                placeholder="nama@organisasi.ac.id"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={submitting || sessionStatus === "config_error"}
                required
              />
            </div>

            <div className="field-group">
              <label htmlFor="reg-password" className="field-label">
                Kata Sandi
              </label>
              <input
                id="reg-password"
                type="password"
                autoComplete="new-password"
                className="input"
                placeholder="Minimal 8 karakter"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={submitting || sessionStatus === "config_error"}
                required
              />
            </div>

            <div className="field-group">
              <label htmlFor="reg-confirm" className="field-label">
                Konfirmasi Kata Sandi
              </label>
              <input
                id="reg-confirm"
                type="password"
                autoComplete="new-password"
                className="input"
                placeholder="Ulangi kata sandi"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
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
              {submitting ? "Membuat akun..." : "Daftar & Lanjutkan"}
            </button>
          </form>

          <div className="demo-callout" aria-label="Coba mode demo tanpa mendaftar">
            <div>
              <strong>Ingin melihat-lihat dulu?</strong> Coba seluruh fitur
              OrganisasiKu secara interaktif tanpa mendaftar akun.
            </div>
            <div className="demo-callout-actions">
              <Link
                href="/demo"
                className="btn btn-secondary btn-sm"
                style={{ width: "100%", justifyContent: "center" }}
              >
                <span>Buka Mode Demo Tanpa Login</span>
                <ArrowRightIcon size={14} />
              </Link>
            </div>
          </div>

          <div className="auth-footer-link">
            Sudah memiliki akun?{" "}
            <Link
              href={
                nextPath !== "/"
                  ? `/login?next=${encodeURIComponent(nextPath)}`
                  : "/login"
              }
            >
              Masuk di sini
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}

export default function RegisterPage() {
  return (
    <Suspense
      fallback={
        <div className="gate-screen">
          <div className="gate-card">Memuat halaman pendaftaran...</div>
        </div>
      }
    >
      <RegisterPageContent />
    </Suspense>
  );
}
