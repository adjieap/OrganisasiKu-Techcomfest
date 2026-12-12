# OrganisasiKu — Architecture Decisions & Feasibility Gate

**Status:** Pre-implementation planning baseline. **ADR-006 (Candidate C)** is proposed and gated behind a **Technical Feasibility Gate**. No dependencies are installed, no production schemas are created, and `PRODUCT.md` `## Stack` remains undecided until the feasibility gate passes and is approved.

---

## ADR-001: Architectural Scope & MVP Exclusions
- **Decision:** Keep the MVP strictly focused on core workspace, committee, task, metadata/link document, Event Health, Indonesian template, in-app reminder, and read-only archive workflows.
- **Explicitly Excluded from MVP Architecture:**
  - Direct binary file uploads, object storage buckets, upload quotas, and storage cost optimization (`Cloud Document` stores metadata, categories, and external URLs only).
  - All AI API integrations, AI SDKs, AI service workers, and `Smart AI-Assistant` scheduling logic.
  - Payment gateways, subscription checkout, billing state machines, pricing comparison pages, and package quota enforcement (`Free`, `Big`, `Max` are not enforced in code).
  - WhatsApp or third-party reminder/notification integrations (task reminders are in-app only; transactional auth and invitation emails remain conceptually separate).
  - Advanced post-event data export pipelines (deferred post-MVP).

## ADR-002: Conceptual Operational Hierarchy vs. Relational Data Model
- **Decision:** Adopt the product-owner-approved conceptual hierarchy without prematurely locking production SQL table designs before the Technical Feasibility Gate completes:
  - *Organization mode:* `Organization Workspace -> Program Kerja / Kegiatan -> Committee Configuration (Kepanitiaan: custom divisions, committee members, tasks, document links)` with optional `Periode` metadata/grouping.
  - *Independent committee mode:* `Independent Committee Workspace -> standalone committee and activity (custom divisions, members, tasks, document links)`.
- **Constraints for Future Schema Design:**
  - `Program Kerja` and `Kegiatan` map to one unified operational entity in MVP.
  - `Kepanitiaan` is a committee configuration rather than a mandatory extra parent container layer.
  - `Periode` must not be enforced as a mandatory parent hierarchy during workspace or program creation.

## ADR-003: Six-Role Authorization & Multi-Workspace Isolation Invariants
- **Decision:** All backend and database designs must enforce the 6 source-supported roles (`Admin/ketua organisasi`, `Ketua panitia`, `Koordinator divisi`, `Anggota internal`, `Panitia eksternal`, `Ketua panitia independen`) as non-negotiable server-side invariants:
  - `Admin/ketua organisasi` and `Ketua panitia` are separate authorization roles.
  - One organization workspace may have multiple authorized `Admin/ketua organisasi` users via explicit role grants.
  - All role grants are invitation- and admin-controlled; self-selected role switching during registration is prohibited.
  - `Panitia eksternal` access is isolated strictly to explicitly invited event(s) and permitted tasks/document links, with zero visibility into organization-level archives or unrelated events.
  - Archived programs and their child tasks/document links are read-only according to approved access policies.
  - Direct unscoped database queries from feature code are prohibited.

## ADR-004: Deterministic Event Health Model
- **Decision:** Implement `Event Health` using the approved deterministic initial model (flagged as an implementation recommendation extending Proposal 3.3):
  - `Completion = completed tasks / all non-cancelled tasks × 100%` (cancelled tasks excluded from denominator; overall progress derived from task totals rather than unweighted division averages).
  - Any overdue incomplete task triggers the `Perlu Perhatian` warning indicator.
  - Any program with zero non-cancelled tasks displays `Belum Ada Data`.
  - Keep completion percentage and warning indicator conceptually distinct.
- **Guardrail:** Do not introduce weighted health scores, arbitrary numeric thresholds, priority-based numerical penalties, predictive scoring, or an unvalidated `Kritis` state without explicit product-owner approval.

## ADR-005: Cost & Hosting Guardrails
- **Decision:** Evaluate infrastructure against realistic commercial production costs rather than free-tier prototypes (see [STACK_COMPARISON.md](STACK_COMPARISON.md)):
  - Vercel Hobby is disallowed for commercial production deployment due to non-commercial Terms of Service restrictions.
  - The proposal's `Rp150,000/month` figure (Proposal Table 6) is treated strictly as a business constraint to evaluate, not a guaranteed technical budget.
  - Neon Launch cost estimates must distinguish optimistic low usage from Neon's official typical-spend benchmark (`~$15/month` for intermittent load + 1 GB storage) and production history/snapshot costs.

## ADR-006: Recommended Primary Stack — Candidate C (Proposed, Gated by Feasibility Validation)
- **Status:** **Proposed** — awaiting product-owner approval to execute the Technical Feasibility Gate. `PRODUCT.md` `## Stack` will remain undecided until the gate is reviewed and approved.
- **Primary Architecture (Candidate C):**
  - **Framework & UI:** TanStack Start 1.x + React + TypeScript.
  - **Hosting & Build Tooling:** Cloudflare Workers Paid (`$5/mo`) + `@cloudflare/vite-plugin` + Wrangler (`nodejs_compat` enabled).
  - **Database & ORM:** Neon PostgreSQL + Drizzle ORM (`drizzle-kit` migrations).
  - **Database Connectivity on Workers:** Cloudflare Hyperdrive + `node-postgres` (`pg`) + `drizzle-orm/node-postgres` (preferred for global connection pooling and interactive RLS transactions), with `@neondatabase/serverless` WebSocket `Pool` as a tested alternative if needed during validation.
  - **Authentication:** Better Auth (`@better-auth/drizzle-adapter`) instantiated via a **per-request factory** (`createAuth(env)`) for identity, sessions, and email verification only.
  - **Transactional Email:** Resend (Free tier up to 100 emails/day, strictly for auth verification, password resets, and invitations—separate from in-app task reminders).
- **Fallback Architecture (Candidate B):** Next.js App Router + Neon PostgreSQL + Drizzle ORM + Better Auth, **only** if the product owner elects conventional Node.js hosting (e.g., Railway / VPS / Vercel Pro) and accepts the higher hosting cost. Next.js on Cloudflare Workers is **not** recommended as the default path because Cloudflare's current recommended path (`vinext`) is in beta and `@opennextjs/cloudflare` is a legacy maintenance adapter.
- **Authorization & Database Defense-in-Depth:**
  - Better Auth handles authentication, sessions, and email verification only; its `organization()` / `teams` plugins are **not** assumed to cover OrganisasiKu's 6-role domain rules.
  - Domain membership tables and mandatory TypeScript authorization policies + scoped Drizzle repositories enforce all 6 roles, `Panitia eksternal` isolation, and read-only archives.
  - PostgreSQL RLS is evaluated as a defense-in-depth layer executed inside explicit `db.transaction()` blocks using transaction-local `SELECT set_config(..., true)` / `SET LOCAL` so tenant context never leaks across Hyperdrive's transaction-pooled connections.
- **Expected Commercial Production Cost (12 Dec 2026):** `~$21.43–$22.93/month` (~Rp394k–Rp422k/mo) using Neon's official typical-spend benchmark (`~$15/mo`) + 7-day history/snapshots + Cloudflare Workers Paid (`$5/mo`) + Resend Free (`$0`) + `.com` (`$0.93/mo` amortized), vs. `~$9.43–$11.93/mo` (~Rp174k–Rp220k/mo) under an optimistic low-usage assumption (not guaranteed).

---

## Technical Feasibility Gate Checklist (Required Before Full Scaffolding)

*Guardrails: Must not create production user data, must not commit to paid deployments without explicit approval, and must validate each component independently before full MVP scaffolding or updating `PRODUCT.md` `## Stack`.*

| Gate # | Validation Item | Verification Criteria (Pass Condition) |
|---:|---|---|
| **1** | **Minimal TanStack Start App** | Minimal TanStack Start 1.x + React + TypeScript app boots with one SSR route and one typed `createServerFn`. |
| **2** | **Local Development (Vite)** | Local Vite dev server starts cleanly with HMR and zero TypeScript/runtime errors. |
| **3** | **Cloudflare Workers Build & Preview** | Production bundle builds via `@cloudflare/vite-plugin` + `wrangler.jsonc` (`nodejs_compat`) and runs locally via Wrangler preview without Node-compat failures. |
| **4** | **Deployment Test (Explicit Approval Required)** | Only after explicit PO approval: deploy minimal Worker to a non-production/preview Workers URL and verify live SSR + server function response. |
| **5** | **Neon PostgreSQL Connection (Hyperdrive / Driver)** | Verify Worker connects reliably to a non-production Neon dev branch via Hyperdrive + `pg` (or tested WebSocket `Pool`) with clean per-request lifecycle cleanup (`pool.end()`). |
| **6** | **Drizzle Query & Migration Generation** | Verify `drizzle-kit generate` produces clean SQL migrations and executes a typed read/write query against the non-production dev branch. |
| **7** | **Better Auth Lifecycle on Workers** | Verify per-request `createAuth(env)` + `@better-auth/drizzle-adapter` handles registration, login, cookie session retrieval, and logout without CPU-limit or global-singleton errors. |
| **8** | **Transactional Email Test (Resend)** | Verify Resend SDK / `fetch` sends a test verification/invitation email from the Worker runtime using Wrangler secret binding (`RESEND_API_KEY`) to a developer test inbox. |
| **9** | **Tenant-Scoped Authorization & DB Policy Test** | Verify a scoped Drizzle repository + `db.transaction()` with `SELECT set_config('app.current_user_id', $1, true)` enforces isolation: User A sees Tenant A only; User B / simulated `Panitia eksternal` is denied Tenant A data, with zero context leakage across consecutive pooled requests. |
| **10** | **TypeScript & Production Build Verification** | `tsc --noEmit` and full production Workers build pass cleanly with zero type or bundling errors. |

---

## Remaining Open Decisions Register

| # | Decision Area | Type | Impact / Blocks |
|---|---|---|---|
| 1 | Final framework and backend approval (**ADR-006 / Feasibility Gate**) | Technical | Blocks updating `PRODUCT.md` `## Stack`, schema design, and full scaffolding |
| 2 | Hosting, deployment & budget alignment (vs. Rp150k/mo constraint & Neon typical `~$15/mo`) | Technical / Ops | Needed before commercial production provisioning |
| 3 | Exact task status lifecycle (canonical statuses & transition rules) | Product / Technical | Needed before finalizing task schema & Event Health status mapping |
| 4 | Detailed `Event Health` UI presentation (healthy-state label alongside `Perlu Perhatian` & `Belum Ada Data`) | Product / UX | Needed before UI shaping/design of event dashboard |
| 5 | Post-MVP export formats and scope | Product | Deferred post-MVP; no blocker for MVP |
| 6 | Exact Indonesian template contents (`Proposal`, `Surat`, `Notulen`, `LPJ` checklists/outlines/copy) | Product / Content | Needed before seeding MVP template library |
| 7 | Final pricing and capacity validation (Lampiran 4 interviews) | Business | Out of MVP code scope; no blocker for MVP |
| 8 | Future post-MVP `Smart AI-Assistant` rollout strategy | Product / Technical | Deferred post-MVP; no blocker for MVP |
