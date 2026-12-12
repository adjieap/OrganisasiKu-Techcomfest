# OrganisasiKu — Full-Stack Web Architecture Comparison

**Status:** Revised technical evaluation recommending **Candidate C** as primary architecture, subject to a **Technical Feasibility Gate** before full scaffolding. No packages installed, no production schemas created, and `PRODUCT.md` `## Stack` remains undecided until feasibility validation passes.  
**Pricing & Currency Reference Date:** 12 December 2026 (USD-to-IDR exchange rate ~Rp18,400/USD as of December 2026).

---

## 1. Candidates Under Evaluation

1. **Candidate A:** Next.js App Router + Supabase (PostgreSQL, Supabase Auth, Row-Level Security / RLS)
2. **Candidate B (Fallback — Conventional Node.js Hosting):** Next.js App Router + Neon PostgreSQL + Drizzle ORM + Better Auth
3. **Candidate C (Recommended Primary):** TanStack Start 1.x + React + TypeScript + Neon PostgreSQL + Drizzle ORM + Better Auth + Cloudflare Workers Paid (`@cloudflare/vite-plugin` + Wrangler) + Resend

> **Why Next.js on Cloudflare Workers Is Not Recommended as Default:**  
> As of late 2026, Cloudflare recommends **`vinext`** (a Vite plugin reimplementing Next.js APIs natively on Vite) for new Next.js apps on Cloudflare Workers—however, **`vinext` is officially in beta**. The older OpenNext adapter (`@opennextjs/cloudflare`) is now positioned primarily as a maintenance fallback for existing Next.js apps rather than the preferred greenfield path. Adopting Next.js on Cloudflare therefore forces a new project into either a beta reimplementation or a legacy adapter. By contrast, **TanStack Start 1.x** (stable v1.0 released October 2026) integrates natively with Cloudflare Workers via `@cloudflare/vite-plugin` and Wrangler. Candidate B remains a clean fallback **if** the product owner chooses conventional Node.js hosting (e.g., Railway / VPS / Vercel Pro) and accepts the associated hosting cost.

> **Auth vs. Authorization Distinction (All Candidates):**  
> Neither Better Auth (including its `organization()` and `teams` plugins) nor Supabase Auth automatically implements OrganisasiKu's complete domain-specific authorization rules. OrganisasiKu requires 6 distinct roles (`Admin/ketua organisasi`, `Ketua panitia`, `Koordinator divisi`, `Anggota internal`, `Panitia eksternal`, `Ketua panitia independen`), multi-admin grants in organization mode, event-scoped `Ketua panitia` authority, division-scoped `Koordinator divisi` authority, strict `Panitia eksternal` event-only isolation (blocking organization archives), and read-only enforcement on archived programs. All candidates require explicit server-side domain authorization policies and scoped data-access layers.

---

## 2. Official Integration Verification (Candidate C Stack)

| Integration Path | Official Compatibility & Required Configuration | Known Limitations / Guardrails |
|---|---|---|
| **TanStack Start 1.x + Cloudflare Workers** | Stable v1.0 (Oct 2026). Uses `@cloudflare/vite-plugin` in `vite.config.ts` and Wrangler (`wrangler.jsonc`) with `compatibility_flags: ["nodejs_compat"]` and current `compatibility_date`. | Must verify SSR streaming, server functions (`createServerFn`), and local Vite vs. `wrangler dev`/preview parity in the Feasibility Gate. |
| **Better Auth on Cloudflare Workers** | Supported with `nodejs_compat` (required for `node:crypto` and `AsyncLocalStorage`). Configure `ipAddressHeaders: ["cf-connecting-ip"]`. | **No module-scope DB/Auth singletons:** Cloudflare bindings (`env`) are request-scoped; instantiate Drizzle and Better Auth via a per-request factory (`createAuth(env)`). Password hashing CPU usage requires Workers Paid (not Workers Free's 10 ms CPU ceiling). |
| **Better Auth + Drizzle ORM** | Native `@better-auth/drizzle-adapter` with PostgreSQL provider (`provider: "pg"`). Schema generated via `npx auth@latest generate` and migrated via `drizzle-kit`. | Better Auth `organization()`/`teams` only cover base identity, sessions, and workspace membership—not 3-tier `Workspace -> Event -> Custom Division` permissions or `Panitia eksternal` isolation. Use dedicated domain membership tables and TypeScript policy guards. |
| **Neon PostgreSQL via Cloudflare Workers (Hyperdrive vs. Neon Serverless Driver)** | **Option 1 (Recommended for RLS & Pooling): Cloudflare Hyperdrive + `node-postgres` (`pg`) + `drizzle-orm/node-postgres`.** Included in Workers Paid (`$5/mo`); pools TCP connections globally and supports interactive SQL transactions.<br>**Option 2: `@neondatabase/serverless`.** HTTP mode (`neon-http`) is stateless per query; WebSocket `Pool` mode (`neon-serverless`) supports interactive transactions. | **Hyperdrive Transaction Pooling Rule:** Never execute bare session-level `SET` statements (they leak tenant context across recycled connections). Always wrap queries in `db.transaction()` with `SET LOCAL` or `SELECT set_config(..., true)`, close per-request pools (`pool.end()`), and use `pg` (avoid `postgres.js` prepared-statement issues under transaction pooling).<br>**Neon HTTP Limitation:** `neon-http` does **not** support multi-statement interactive `SET LOCAL` RLS transactions; use Hyperdrive + `pg` or WebSocket `Pool` when RLS is active. |
| **Resend Transactional Email** | Fully compatible with Cloudflare Workers via official `resend` SDK (with `nodejs_compat`) or standard Web `fetch` to `https://api.resend.com/emails`. Store API key via `wrangler secret put RESEND_API_KEY`. | Free tier enforces a hard cap of **100 emails/day** (3,000/month). Keep strictly scoped to transactional auth verification, password resets, and invitations—never in-app task reminders. |

---

## 3. Criterion-by-Criterion Technical Comparison

| Criterion | Candidate A: Next.js + Supabase (PG / Auth / RLS) | Candidate B (Fallback): Next.js + Neon + Drizzle + Better Auth (Node Host) | Candidate C (Primary): TanStack Start + Neon + Drizzle + Better Auth (Cloudflare Workers) |
|---|---|---|---|
| **Development Complexity** | Moderate. Fast initial setup, but splitting 6-role rules across TypeScript handlers and SQL RLS increases debugging overhead. | Moderate. Single TypeScript codebase; straightforward on conventional Node hosting (Railway/VPS/Vercel Pro), without Cloudflare adapter complexity. | Moderate. Native Vite + `@cloudflare/vite-plugin` + `createServerFn` keeps server/client boundaries explicit, with per-request Workers `env` factory discipline. |
| **Maintainability (Solo Dev)** | Moderate. Permission logic splits across SQL policies and app code; silent RLS `0 rows` failures are harder to debug. | High. Code-first Drizzle schema, Better Auth, and centralized TypeScript RBAC guards in one repo. | High. Explicit TypeScript server functions, Drizzle, and Better Auth without Next.js RSC/caching subtleties. |
| **TypeScript Integration** | Good (CLI-generated types via `supabase gen types`). | Excellent (code-first Drizzle + Better Auth inference). | Excellent (end-to-end Drizzle -> Better Auth -> `createServerFn` -> TanStack Router). |
| **Authentication & Invitations** | Supabase Auth (`@supabase/ssr`); custom domain invitation tables still required for event/division-scoped roles. | Better Auth + Resend; custom domain invitation tables required for event/division-scoped roles. | Better Auth (per-request factory) + Resend; custom domain invitation tables required for event/division-scoped roles. |
| **Six-Role Scoped Authorization** | Custom membership tables + server checks + SQL RLS policies. | Centralized TypeScript policy guards (`requireWorkspaceAdmin`, `requireEventChair`, `requireDivisionCoordinator`, `assertEventMutable`) + scoped Drizzle repositories. | Same centralized TypeScript policy guards + scoped Drizzle repositories + optional PostgreSQL RLS defense-in-depth via `SET LOCAL` transactions. |
| **Multi-Workspace & External Isolation** | Strongest native DB-layer RLS safety net when `service_role` is strictly isolated. | Enforced by banning unscoped DB queries outside repository helpers + automated negative tests (+ optional Postgres RLS). | Enforced by banning unscoped DB queries outside repository helpers + optional Postgres RLS via Hyperdrive `db.transaction` + `set_config(..., true)` + automated negative tests. |
| **Database & Migration Management** | SQL-first (`supabase migration` / CLI). | Schema-first TypeScript (`drizzle-kit generate/migrate`) + Neon branches. | Schema-first TypeScript (`drizzle-kit generate/migrate`) + Neon branches. |
| **Deployment** | Supabase Cloud + commercial Next.js host (Vercel Pro / Railway). | Conventional Node.js host (Railway / VPS / Vercel Pro; Vercel Hobby excluded). Avoids Cloudflare `vinext` beta / legacy OpenNext trade-off. | Native Cloudflare Workers Paid via `@cloudflare/vite-plugin` and Wrangler (no `vinext` beta or OpenNext bridge). |
| **Ecosystem & Documentation** | Very mature. | Very mature Next.js + Drizzle + Neon ecosystem. | TanStack Router/Query are mature; TanStack Start reached v1.0 in Oct 2026 (younger SaaS template ecosystem than Next.js). |
| **Operational Cost (Commercial)** | Highest (`$25/mo` Supabase Pro alone + hosting). | Higher hosting cost on Node (`~$15–$20/mo` Railway/Vercel Pro + Neon Launch). | Leanest commercial Workers hosting (`$5/mo` Workers Paid incl. Hyperdrive + Neon Launch). See Section 4. |

---

## 4. Defense-in-Depth Authorization & Tenant Context Propagation

All feature code is **prohibited from executing direct unscoped Drizzle queries**. Every data operation must pass through a scoped repository layer backed by two layers of protection:

1. **Mandatory Layer 1 — Server-Side TypeScript Authorization Policies & Scoped Repositories:**
   - Resolve authenticated `userId` from Better Auth session (`createAuth(env).api.getSession`).
   - Verify membership and scope explicitly (`Admin/ketua organisasi`, `Ketua panitia`, `Koordinator divisi`, `Anggota internal`, `Panitia eksternal`, `Ketua panitia independen`).
   - Reject `Panitia eksternal` on all organization-wide endpoints (`403`) and restrict reads strictly to explicitly invited `event_id` records.
   - Enforce `assertEventMutable(event)` on all write endpoints so archived programs and child records remain strictly read-only.
2. **Defense-in-Depth Layer 2 — PostgreSQL Row-Level Security (RLS) over Pooled Connections:**
   - Every tenant-scoped database operation executes inside an explicit Drizzle transaction (`db.transaction(async (tx) => { ... })`).
   - The first statement sets transaction-local context via parameterized `SELECT set_config('app.current_user_id', $1, true)` (and `app.current_workspace_id` / `app.current_event_id` where applicable).
   - Because the third argument `true` is equivalent to `SET LOCAL`, PostgreSQL automatically clears the context when the transaction commits or rolls back—preventing tenant leakage across Hyperdrive's transaction-pooled connections.
   - Never use bare session-level `SET` statements or `neon-http` for multi-statement RLS transactions.

---

## 5. Revised Monthly Infrastructure Cost Estimate (As of 12 December 2026)

*Exchange rate reference: ~Rp18,400 / 1 USD (December 2026).*  
*Business constraint reference: The PKM-K proposal budgets **Rp150,000/month** for cloud, domain, and storage (Proposal Table 6, PDF p.12 / doc p.9). This figure is evaluated strictly as a **business constraint**, not a guaranteed technical budget.*  
*Hosting policy note: **Vercel Hobby ($0) is restricted to non-commercial personal use** and is excluded from commercial production scenarios.*

### Component Pricing Basis (Official Sources, 12 December 2026)
- **Cloudflare Workers Paid:** **$5.00/mo** (~Rp92,000/mo) — includes 10M requests/mo, 30M CPU ms/mo, up to 5 min CPU/req, zero egress fees, and **Hyperdrive** access ([Cloudflare Workers Pricing](https://developers.cloudflare.com/workers/platform/pricing/)).
- **Neon PostgreSQL (Launch — Usage-Based, $0 minimum):**
  - Compute: **$0.106 / CU-hour**; Storage: **$0.35 / GB-month** ([Neon Pricing](https://neon.com/pricing)).
  - **Official Neon Typical-Spend Reference:** **~$15.00/mo** (~Rp276,000/mo) for intermittent load (~140 CU-hours @ `$0.106` = `$14.84`) + 1 GB storage (`$0.35`).
  - **History & Backups:** 7-day Instant Restore history window at **$0.20 / GB-month** + scheduled snapshots at **$0.09 / GB-month**.
- **Resend Transactional Email:** Free tier **$0/mo** (up to 3,000 emails/mo, **100 emails/day hard cap**); Pro **$20/mo** (~Rp368,000/mo) if >100/day is exceeded ([Resend Pricing](https://resend.com/pricing)).
- **Domain:** Cloudflare Registrar `.com` **$11.17/yr** (~$0.93/mo ≈ Rp17,100/mo amortized) or Indonesian `.id` **~Rp210,000–Rp300,000+/yr** (~Rp17,500–Rp25,000/mo amortized via PANDI registrars).
- **Conventional Node.js Fallback Hosting (Candidate B):** Railway Hobby (`$5/mo` base credit; always-on Node service realistically **~$15/mo** ≈ Rp276,000/mo) or Vercel Pro (**$20/seat/mo** ≈ Rp368,000/mo).
- **Supabase Pro (Candidate A Comparison):** **$25/mo** (~Rp460,000/mo) base (includes 7-day daily backups and $10 Micro compute credit).

### Separated Monthly Cost Scenarios (Candidate C — Primary)

| Scenario | Hosting (Cloudflare) | Database (Neon Launch) | Email (Resend) | Domain (`.com` amortized) | Estimated Monthly Total (USD / IDR) | Notes & Risk |
|---|---|---|---|---|---|---|
| **1. Local Dev / Internal Prototype** | Workers Free / Local (`$0`) | Neon Free (`$0`) | Resend Free (`$0`) | `$0` – `$0.93` | **$0 – $0.93/mo** *(Rp0 – Rp17,100)* | **Not production-safe:** Neon Free keeps only 6-hour history & auto-suspends; Workers Free caps CPU at 10 ms/req. |
| **2. Optimistic Low-Usage Commercial Estimate** *(Sparse pilot traffic, ~30–55 CU-hr, <1 GB — NOT guaranteed)* | Workers Paid (`$5.00`) | `~$3.50 – $6.00` *(compute + storage only)* | Resend Free (`$0`) | `$0.93` | **~$9.43 – $11.93/mo** *(~Rp173,500 – Rp219,500)* | **Unreliable assumption if used as a guarantee:** Active daytime student usage easily exceeds 55 CU-hr/mo, and omits snapshot/history buffer. |
| **3. Vendor Typical-Spend Reference** *(Neon's published Launch benchmark: ~140 CU-hr + 1 GB)* | Workers Paid (`$5.00`) | **`~$15.19`** *(~140 CU-hr + 1 GB)* | Resend Free (`$0`) | `$0.93` | **~$21.12/mo** *(~Rp388,600)* | Realistic planning baseline for intermittent SaaS load without over-optimism. |
| **4. Production with History Retention & Scheduled Snapshots** *(Recommended budgeting baseline)* | Workers Paid (`$5.00`) | **`~$15.50 – $17.00`** *(typical compute + 1–2 GB storage + 7-day history `$0.20/GB` + snapshots `$0.09/GB`)* | Resend Free (`$0` ≤100/day) | `$0.93` *(or `.id` ~Rp17.5k–25k)* | **~$21.43 – $22.93/mo** *(~Rp394,300 – Rp421,900)* | Safe commercial production baseline with backups, zero auto-pause, and Hyperdrive pooling. Exceeds Rp150,000/mo constraint by ~2.6×–2.8×; actual Neon CU-hr must be measured during pilot. |

### Fallback Cost Reference (Candidate B on Conventional Node Hosting)
- **Railway (~$15/mo) + Neon Launch Typical w/ Backups (~$16/mo) + Resend Free ($0) + `.com` ($0.93):** **~$31.93/mo (~Rp587,500/mo)**.
- **Vercel Pro ($20/mo) + Neon Launch Typical w/ Backups (~$16/mo) + Resend Free ($0) + `.com` ($0.93):** **~$36.93/mo (~Rp679,500/mo)**.
- **Candidate A (Cloudflare Paid $5 + Supabase Pro $25 + `.com` $0.93):** **~$30.93/mo (~Rp569,100/mo)** (or **~$45.93/mo ≈ Rp845,100/mo** with Vercel Pro).
