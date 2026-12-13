"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState, type FormEvent } from "react";
import { useAppSession, type AuthActionResult } from "@/components/demo-provider";
import { AlertIcon, BrandMarkIcon, LogOutIcon } from "@/components/icons";
import {
  createWorkspaceSchema,
  slugifyWorkspaceName,
} from "@/lib/validation/workspace";
import type { WorkspaceMode } from "@/types/domain";

export function shouldRedirectOnboardingUnauthenticated(options: {
  readonly sessionStatus: string;
  readonly isExplicitSignOut: boolean;
}): boolean {
  return (
    options.sessionStatus === "unauthenticated" && !options.isExplicitSignOut
  );
}

export async function executeOnboardingSignOut(deps: {
  readonly explicitSignOutRef: { current: boolean };
  readonly signOut: () => Promise<AuthActionResult>;
  readonly router: {
    replace: (href: string) => void;
    refresh: () => void;
  };
}): Promise<AuthActionResult | null> {
  if (deps.explicitSignOutRef.current) {
    return null;
  }
  deps.explicitSignOutRef.current = true;

  let result: AuthActionResult;
  try {
    result = await deps.signOut();
  } catch {
    deps.explicitSignOutRef.current = false;
    return {
      ok: false,
      error:
        "Gagal keluar dari akun. Sesi Anda mungkin masih aktif — coba kembali beberapa saat lagi.",
    };
  }

  if (!result.ok) {
    deps.explicitSignOutRef.current = false;
    return result;
  }

  deps.router.replace("/login");
  deps.router.refresh();
  return result;
}

function OnboardingPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const allowAdditionalCreate = searchParams.get("create") === "1";

  const {
    runtimeMode,
    isPublicDemo,
    resolveHref,
    sessionStatus,
    user,
    workspaces,
    createWorkspace,
    signOut,
  } = useAppSession();

  const [mode, setMode] = useState<WorkspaceMode>("organization");
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [activePeriod, setActivePeriod] = useState("2026/2027");
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const explicitSignOutRef = useRef(false);

  useEffect(() => {
    if (
      shouldRedirectOnboardingUnauthenticated({
        sessionStatus,
        isExplicitSignOut: explicitSignOutRef.current,
      })
    ) {
      router.replace("/login?next=/onboarding");
      return;
    }
    if (
      sessionStatus === "authenticated" &&
      workspaces.length > 0 &&
      !allowAdditionalCreate
    ) {
      router.replace(resolveHref("/"));
    }
  }, [sessionStatus, workspaces.length, allowAdditionalCreate, router, resolveHref]);

  if (sessionStatus !== "authenticated" || !user) {
    return (
      <div className="gate-screen">
        <div className="gate-card">Menyiapkan halaman onboarding...</div>
      </div>
    );
  }

  const handleNameChange = (value: string) => {
    setName(value);
    if (!slugTouched) {
      setSlug(slugifyWorkspaceName(value));
    }
  };

  const handleSlugChange = (value: string) => {
    setSlugTouched(true);
    setSlug(value.toLowerCase().replace(/[^a-z0-9-]/g, ""));
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setErrorMessage(null);
    setFieldErrors({});

    const parsed = createWorkspaceSchema.safeParse({
      name,
      slug,
      mode,
      description,
      activePeriod,
    });
    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "form");
        if (!nextErrors[key]) nextErrors[key] = issue.message;
      }
      setFieldErrors(nextErrors);
      setErrorMessage(
        parsed.error.issues[0]?.message ?? "Periksa kembali data ruang kerja."
      );
      return;
    }

    setSubmitting(true);
    try {
      const result = await createWorkspace(parsed.data);
      if (!result.ok) {
        setErrorMessage(result.error);
        return;
      }
      router.push(resolveHref("/"));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    if (isPublicDemo) {
      router.push("/landing");
      return;
    }
    await executeOnboardingSignOut({
      explicitSignOutRef,
      signOut,
      router,
    });
  };

  return (
    <div className="onboarding-page">
      <header className="onboarding-header">
        <div className="brand-lockup">
          <span className="brand-mark">
            <BrandMarkIcon size={24} />
          </span>
          <span className="brand-text">
            <span className="brand-name" style={{ color: "var(--ink-primary)" }}>
              OrganisasiKu
            </span>
            <span className="brand-org" style={{ color: "var(--ink-secondary)" }}>
              {user.name} · {user.email}
            </span>
          </span>
        </div>

        <div className="onboarding-header-actions">
          {runtimeMode === "local_demo" ? (
            <span className="demo-indicator">
              <span className="demo-dot" aria-hidden="true" />
              <span>Mode Demo</span>
            </span>
          ) : null}
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            {workspaces.length > 0 ? (
              <Link href={resolveHref("/")} className="btn btn-secondary btn-sm">
                Dashboard
              </Link>
            ) : null}
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => void handleSignOut()}
            >
              <LogOutIcon size={14} />
              <span>Keluar</span>
            </button>
          </div>
        </div>
      </header>

      <main className="onboarding-body">
        <div>
          <h1 className="detail-title">
            {workspaces.length === 0
              ? "Siapkan Ruang Kerja Pertama Anda"
              : "Buat Ruang Kerja Baru"}
          </h1>
          <p className="detail-description">
            {workspaces.length === 0
              ? "Pilih mode organisasi atau kepanitiaan independen untuk mulai menyusun program kerja, divisi, dan dokumen."
              : "Tambahkan ruang kerja organisasi atau kepanitiaan baru yang terpisah dari ruang kerja Anda lainnya."}
          </p>
        </div>

        {workspaces.length === 0 ? (
          <div className="info-callout" role="note">
            <span>
              <strong>Menerima undangan dari ketua atau pengurus?</strong> Anda
              tidak perlu membuat ruang kerja baru di sini — cukup buka kembali
              tautan undangan yang dikirim melalui WhatsApp atau email agar
              langsung terhubung ke organisasi Anda.
            </span>
          </div>
        ) : null}

        <section className="panel">
          <form onSubmit={(e) => void handleSubmit(e)} noValidate>
            <div className="panel-body" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              {errorMessage ? (
                <div className="info-callout danger" role="alert">
                  <AlertIcon size={16} style={{ flexShrink: 0 }} />
                  <span>{errorMessage}</span>
                </div>
              ) : null}

              <div className="field-group">
                <span className="field-label">Mode Ruang Kerja</span>
                <div className="mode-grid" role="radiogroup" aria-label="Pilih mode ruang kerja">
                  <button
                    type="button"
                    role="radio"
                    aria-checked={mode === "organization"}
                    className={`mode-option ${mode === "organization" ? "selected" : ""}`}
                    onClick={() => setMode("organization")}
                  >
                    <span className="mode-option-title">Organisasi Mahasiswa</span>
                    <span className="mode-option-desc">
                      Untuk BEM, Senat, Himpunan, atau UKM dengan banyak program
                      kerja dan arsip lintas periode.
                    </span>
                    <span className="mode-option-role">
                      Peran awal: Admin / Ketua Organisasi
                    </span>
                  </button>

                  <button
                    type="button"
                    role="radio"
                    aria-checked={mode === "independent"}
                    className={`mode-option ${mode === "independent" ? "selected" : ""}`}
                    onClick={() => setMode("independent")}
                  >
                    <span className="mode-option-title">Kepanitiaan Independen</span>
                    <span className="mode-option-desc">
                      Ruang kerja mandiri untuk satu kepanitiaan atau acara
                      tanpa organisasi induk.
                    </span>
                    <span className="mode-option-role">
                      Peran awal: Ketua Panitia Independen
                    </span>
                  </button>
                </div>
              </div>

              <div className="field-group">
                <label htmlFor="ws-name" className="field-label">
                  Nama Ruang Kerja
                </label>
                <input
                  id="ws-name"
                  type="text"
                  className="input"
                  placeholder={
                    mode === "organization"
                      ? "Contoh: BEM FSM UNDIP"
                      : "Contoh: Panitia Seminar Nasional AI 2026"
                  }
                  value={name}
                  onChange={(e) => handleNameChange(e.target.value)}
                  disabled={submitting}
                  aria-invalid={Boolean(fieldErrors.name)}
                  aria-describedby={fieldErrors.name ? "ws-name-err" : undefined}
                  required
                  autoFocus
                />
                {fieldErrors.name ? (
                  <span id="ws-name-err" className="field-error">
                    {fieldErrors.name}
                  </span>
                ) : null}
              </div>

              <div className="form-grid-2">
                <div className="field-group">
                  <label htmlFor="ws-slug" className="field-label">
                    Alamat Tautan Ruang Kerja
                  </label>
                  <div className="slug-input-wrap">
                    <span className="slug-prefix">organisasiku.id/</span>
                    <input
                      id="ws-slug"
                      type="text"
                      className="input"
                      placeholder="bem-fsm-undip"
                      value={slug}
                      onChange={(e) => handleSlugChange(e.target.value)}
                      disabled={submitting}
                      aria-invalid={Boolean(fieldErrors.slug)}
                      aria-describedby={
                        fieldErrors.slug ? "ws-slug-err" : undefined
                      }
                      required
                    />
                  </div>
                  {fieldErrors.slug ? (
                    <span id="ws-slug-err" className="field-error">
                      {fieldErrors.slug}
                    </span>
                  ) : (
                    <span className="field-hint">
                      Huruf kecil, angka, dan tanda hubung. Harus unik.
                    </span>
                  )}
                </div>

                <div className="field-group">
                  <label htmlFor="ws-period" className="field-label">
                    Periode Aktif (Opsional)
                  </label>
                  <input
                    id="ws-period"
                    type="text"
                    className="input"
                    placeholder="Contoh: 2026/2027"
                    value={activePeriod}
                    onChange={(e) => setActivePeriod(e.target.value)}
                    disabled={submitting}
                    aria-invalid={Boolean(fieldErrors.activePeriod)}
                  />
                  <span className="field-hint">
                    Label opsional untuk pengelompokan &amp; arsip lintas periode.
                  </span>
                </div>
              </div>

              <div className="field-group">
                <label htmlFor="ws-desc" className="field-label">
                  Deskripsi Singkat (Opsional)
                </label>
                <textarea
                  id="ws-desc"
                  className="textarea"
                  rows={3}
                  placeholder="Jelaskan lingkup organisasi atau kegiatan utama pada ruang kerja ini..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  disabled={submitting}
                  aria-invalid={Boolean(fieldErrors.description)}
                />
              </div>
            </div>

            <div className="panel-footer">
              {workspaces.length > 0 ? (
                <Link href={resolveHref("/")} className="btn btn-secondary">
                  Batal
                </Link>
              ) : null}
              <button
                type="submit"
                className="btn btn-sand"
                disabled={submitting}
              >
                {submitting ? "Membuat ruang kerja..." : "Buat Ruang Kerja"}
              </button>
            </div>
          </form>
        </section>
      </main>
    </div>
  );
}

export default function OnboardingPage() {
  return (
    <Suspense
      fallback={
        <div className="gate-screen">
          <div className="gate-card">Memuat halaman onboarding...</div>
        </div>
      }
    >
      <OnboardingPageContent />
    </Suspense>
  );
}
