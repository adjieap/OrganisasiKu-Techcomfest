"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { useDemoWorkspace } from "@/components/demo-provider";
import { CheckIcon, CopyIcon, FileTextIcon } from "@/components/icons";
import {
  DOCUMENT_CATEGORY_LABELS,
  DOCUMENT_VISIBILITY_LABELS,
} from "@/lib/api/documents";
import { INDONESIAN_ADMIN_TEMPLATES } from "@/lib/templates/indonesian-admin-templates";
import { DOCUMENT_CATEGORIES, type DocumentCategory } from "@/types/domain";

function categoryBadgeClass(category: DocumentCategory): string {
  switch (category) {
    case "proposal":
      return "badge badge-info";
    case "surat":
      return "badge badge-warn";
    case "notulen":
      return "badge badge-ok";
    case "lpj":
      return "badge badge-archive";
  }
}

export default function TemplateView() {
  const { resolveHref } = useDemoWorkspace();
  const [categoryFilter, setCategoryFilter] = useState<"all" | DocumentCategory>(
    "all"
  );
  const [selectedId, setSelectedId] = useState<string>(
    INDONESIAN_ADMIN_TEMPLATES[0]!.id
  );
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copyError, setCopyError] = useState<string | null>(null);
  const [checkedSteps, setCheckedSteps] = useState<Record<string, boolean>>({});

  const filteredTemplates = useMemo(() => {
    if (categoryFilter === "all") return INDONESIAN_ADMIN_TEMPLATES;
    return INDONESIAN_ADMIN_TEMPLATES.filter(
      (tpl) => tpl.category === categoryFilter
    );
  }, [categoryFilter]);

  const activeTemplate = useMemo(() => {
    return (
      filteredTemplates.find((tpl) => tpl.id === selectedId) ??
      filteredTemplates[0] ??
      INDONESIAN_ADMIN_TEMPLATES[0]!
    );
  }, [filteredTemplates, selectedId]);

  const categoryCounts = useMemo(() => {
    const counts: Record<"all" | DocumentCategory, number> = {
      all: INDONESIAN_ADMIN_TEMPLATES.length,
      proposal: 0,
      surat: 0,
      notulen: 0,
      lpj: 0,
    };
    for (const tpl of INDONESIAN_ADMIN_TEMPLATES) {
      counts[tpl.category] += 1;
    }
    return counts;
  }, []);

  const handleCopy = async () => {
    setCopyError(null);
    try {
      await navigator.clipboard.writeText(activeTemplate.content);
      setCopiedId(activeTemplate.id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === activeTemplate.id ? null : prev));
      }, 2400);
    } catch {
      setCopyError(
        "Browser memblokir salin otomatis. Silakan blok dan salin teks struktur secara manual."
      );
    }
  };

  return (
    <AppShell
      title="Template Administrasi"
      subtitle="Pustaka kerangka teks & checklist administrasi organisasi mahasiswa Indonesia"
      actions={
        <Link href={resolveHref("/dokumen")} className="btn btn-secondary">
          <span>Buka Cloud Document</span>
        </Link>
      }
    >
      <section className="panel" aria-label="Filter kategori template">
        <div className="toolbar">
          <div
            className="filter-tabs"
            role="tablist"
            aria-label="Filter kategori template administrasi"
          >
            {(["all", ...DOCUMENT_CATEGORIES] as const).map((cat) => {
              const selected = categoryFilter === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  className={`filter-tab ${selected ? "active" : ""}`}
                  onClick={() => setCategoryFilter(cat)}
                >
                  <span>
                    {cat === "all" ? "Semua" : DOCUMENT_CATEGORY_LABELS[cat]}
                  </span>
                  <span className="filter-tab-count">{categoryCounts[cat]}</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      <div className="template-split">
        <section className="panel" aria-labelledby="template-list-heading">
          <div className="panel-header">
            <div>
              <h2 id="template-list-heading" className="panel-title">
                Daftar Template ({filteredTemplates.length})
              </h2>
              <p className="panel-subtitle">
                Pilih template untuk melihat struktur dokumen siap salin dan
                checklist kelengkapan.
              </p>
            </div>
          </div>

          <div>
            {filteredTemplates.map((tpl) => {
              const isSelected = tpl.id === activeTemplate.id;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  className={`template-card-btn ${isSelected ? "selected" : ""}`}
                  aria-pressed={isSelected}
                  onClick={() => {
                    setSelectedId(tpl.id);
                    setCopyError(null);
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 10,
                    }}
                  >
                    <span
                      style={{
                        fontSize: "0.9rem",
                        fontWeight: 600,
                        color: "var(--ink-primary)",
                      }}
                    >
                      {tpl.title}
                    </span>
                    <span className={categoryBadgeClass(tpl.category)}>
                      {DOCUMENT_CATEGORY_LABELS[tpl.category]}
                    </span>
                  </div>
                  <span
                    style={{
                      fontSize: "0.78rem",
                      color: "var(--ink-secondary)",
                      lineHeight: 1.45,
                    }}
                  >
                    {tpl.summary}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        <section className="panel" aria-labelledby="template-preview-heading">
          <div className="panel-header">
            <div>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  flexWrap: "wrap",
                  marginBottom: 4,
                }}
              >
                <FileTextIcon size={16} style={{ color: "var(--accent-forest)" }} />
                <h2 id="template-preview-heading" className="panel-title">
                  {activeTemplate.title}
                </h2>
              </div>
              <p className="panel-subtitle">
                Rekomendasi visibilitas Cloud Document:{" "}
                <strong>
                  {
                    DOCUMENT_VISIBILITY_LABELS[
                      activeTemplate.recommendedVisibility
                    ]
                  }
                </strong>
              </p>
            </div>

            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => void handleCopy()}
            >
              {copiedId === activeTemplate.id ? (
                <CheckIcon size={14} />
              ) : (
                <CopyIcon size={14} />
              )}
              <span>
                {copiedId === activeTemplate.id
                  ? "Struktur Tersalin!"
                  : "Salin Struktur Teks"}
              </span>
            </button>
          </div>

          <div
            style={{
              padding: "16px 18px",
              display: "flex",
              flexDirection: "column",
              gap: 16,
            }}
          >
            {copyError ? (
              <div className="field-error" role="alert">
                {copyError}
              </div>
            ) : null}

            <div>
              <h3
                style={{
                  margin: "0 0 8px 0",
                  fontSize: "0.82rem",
                  fontWeight: 650,
                  color: "var(--ink-primary)",
                }}
              >
                Kerangka Struktur Teks (Siap Tempel ke Google Docs / Word)
              </h3>
              <pre className="template-code-box" data-testid="template-content-preview">
                {activeTemplate.content}
              </pre>
            </div>

            <div>
              <h3
                style={{
                  margin: "0 0 8px 0",
                  fontSize: "0.82rem",
                  fontWeight: 650,
                  color: "var(--ink-primary)",
                }}
              >
                Checklist Kelengkapan Administrasi
              </h3>
              <ul className="template-checklist">
                {activeTemplate.checklist.map((step, idx) => {
                  const key = `${activeTemplate.id}:${idx}`;
                  const checked = Boolean(checkedSteps[key]);
                  return (
                    <li key={key}>
                      <label className="template-checklist-item">
                        <input
                          type="checkbox"
                          className="task-checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setCheckedSteps((prev) => ({
                              ...prev,
                              [key]: e.target.checked,
                            }))
                          }
                        />
                        <span
                          style={
                            checked
                              ? {
                                  textDecoration: "line-through",
                                  color: "var(--ink-muted)",
                                }
                              : undefined
                          }
                        >
                          {step}
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="detail-banner" role="note">
              <span>
                Setelah dokumen selesai disusun di Google Docs atau Word, simpan
                tautannya di <strong>Cloud Document</strong> agar tetap rapi saat
                estafet kepengurusan.
              </span>
            </div>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
