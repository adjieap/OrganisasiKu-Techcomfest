"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { useDemoWorkspace } from "@/components/demo-provider";
import {
  CheckIcon,
  CopyIcon,
  FileTextIcon,
  RefreshIcon,
  SearchIcon,
} from "@/components/icons";
import { DocumentCategoryBadge } from "@/components/status-badges";
import {
  DOCUMENT_CATEGORY_LABELS,
  DOCUMENT_VISIBILITY_LABELS,
} from "@/lib/api/documents";
import { INDONESIAN_ADMIN_TEMPLATES } from "@/lib/templates/indonesian-admin-templates";
import { DOCUMENT_CATEGORIES, type DocumentCategory } from "@/types/domain";

const CHECKLIST_STORAGE_PREFIX = "organisasiku:template-checklist:v1:";

export default function TemplateView() {
  const { resolveHref, activeWorkspace } = useDemoWorkspace();
  const [categoryFilter, setCategoryFilter] = useState<"all" | DocumentCategory>(
    "all"
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string>(
    INDONESIAN_ADMIN_TEMPLATES[0]!.id
  );
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copyError, setCopyError] = useState<string | null>(null);
  const [checkedSteps, setCheckedSteps] = useState<Record<string, boolean>>({});
  const previewPanelRef = useRef<HTMLElement | null>(null);

  const storageKey = `${CHECKLIST_STORAGE_PREFIX}${activeWorkspace?.id ?? "default"}`;

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (!raw) {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setCheckedSteps({});
        return;
      }
      const parsed: unknown = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        setCheckedSteps(parsed as Record<string, boolean>);
      }
    } catch {
      setCheckedSteps({});
    }
  }, [storageKey]);

  const updateCheckedStep = (key: string, value: boolean) => {
    setCheckedSteps((prev) => {
      const next = { ...prev, [key]: value };
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        // Ignore storage write errors
      }
      return next;
    });
  };

  const resetActiveChecklist = (templateId: string) => {
    setCheckedSteps((prev) => {
      const next: Record<string, boolean> = {};
      for (const [k, v] of Object.entries(prev)) {
        if (!k.startsWith(`${templateId}:`)) {
          next[k] = v;
        }
      }
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        // Ignore storage write errors
      }
      return next;
    });
  };

  const filteredTemplates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return INDONESIAN_ADMIN_TEMPLATES.filter((tpl) => {
      if (categoryFilter !== "all" && tpl.category !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        tpl.title.toLowerCase().includes(q) ||
        tpl.summary.toLowerCase().includes(q)
      );
    });
  }, [categoryFilter, searchQuery]);

  const activeTemplate = useMemo(() => {
    return (
      filteredTemplates.find((tpl) => tpl.id === selectedId) ??
      filteredTemplates[0] ??
      INDONESIAN_ADMIN_TEMPLATES[0]!
    );
  }, [filteredTemplates, selectedId]);

  const activeCheckedCount = useMemo(() => {
    return activeTemplate.checklist.filter((_, idx) =>
      Boolean(checkedSteps[`${activeTemplate.id}:${idx}`])
    ).length;
  }, [activeTemplate, checkedSteps]);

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

  const handleSelectTemplate = (templateId: string) => {
    setSelectedId(templateId);
    setCopyError(null);
    if (typeof window !== "undefined" && window.innerWidth <= 920) {
      window.requestAnimationFrame(() => {
        previewPanelRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      });
    }
  };

  return (
    <AppShell
      title="Template Administrasi"
      subtitle="Pustaka kerangka teks & checklist administrasi organisasi mahasiswa Indonesia"
      actions={
        <Link href={resolveHref("/dokumen")} className="btn btn-secondary btn-sm">
          <span>Cloud Document</span>
        </Link>
      }
    >
      <section className="panel" aria-label="Pencarian dan filter kategori template">
        <div
          className="panel-body"
          style={{ display: "flex", flexDirection: "column", gap: 14 }}
        >
          <div className="toolbar-row">
            <div className="search-box">
              <span className="search-icon" aria-hidden="true">
                <SearchIcon size={15} />
              </span>
              <label htmlFor="search-templates" className="sr-only">
                Cari template administrasi
              </label>
              <input
                id="search-templates"
                type="search"
                className="input search-input"
                placeholder="Cari template Proposal, Surat, Notulen, atau LPJ..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>

            <div
              className="filter-tabs"
              role="group"
              aria-label="Filter kategori template administrasi"
            >
              {(["all", ...DOCUMENT_CATEGORIES] as const).map((cat) => {
                const selected = categoryFilter === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    aria-pressed={selected}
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

          {filteredTemplates.length === 0 ? (
            <div className="empty-state">
              <h3 className="empty-title">Template tidak ditemukan</h3>
              <p className="empty-desc">
                Ubah kata kunci pencarian atau pilih kategori lain.
              </p>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ marginTop: 6 }}
                onClick={() => {
                  setSearchQuery("");
                  setCategoryFilter("all");
                }}
              >
                Atur Ulang Filter
              </button>
            </div>
          ) : (
            <div>
              {filteredTemplates.map((tpl) => {
                const isSelected = tpl.id === activeTemplate.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    className={`template-card-btn ${isSelected ? "selected" : ""}`}
                    aria-pressed={isSelected}
                    onClick={() => handleSelectTemplate(tpl.id)}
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
                      <DocumentCategoryBadge category={tpl.category} />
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
          )}
        </section>

        <section
          ref={previewPanelRef}
          className="panel"
          aria-labelledby="template-preview-heading"
        >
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
              className="btn btn-sand btn-sm"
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
                  : "Salin Struktur"}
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
              <pre
                className="template-code-box"
                data-testid="template-content-preview"
              >
                {activeTemplate.content}
              </pre>
            </div>

            <div>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 10,
                  marginBottom: 8,
                  flexWrap: "wrap",
                }}
              >
                <h3
                  style={{
                    margin: 0,
                    fontSize: "0.82rem",
                    fontWeight: 650,
                    color: "var(--ink-primary)",
                  }}
                >
                  Checklist Kelengkapan Administrasi{" "}
                  <span
                    className="tabular-nums"
                    style={{ color: "var(--ink-muted)", fontWeight: 500 }}
                  >
                    ({activeCheckedCount}/{activeTemplate.checklist.length})
                  </span>
                </h3>
                {activeCheckedCount > 0 ? (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => resetActiveChecklist(activeTemplate.id)}
                  >
                    <RefreshIcon size={13} />
                    <span>Reset Checklist</span>
                  </button>
                ) : null}
              </div>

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
                            updateCheckedStep(key, e.target.checked)
                          }
                        />
                        <span>
                          <span
                            className={`template-checklist-text ${
                              checked ? "done" : ""
                            }`}
                          >
                            {step}
                          </span>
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
