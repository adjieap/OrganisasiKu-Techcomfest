# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Undecided — open decision. Target architecture is a responsive web SaaS MVP supporting authentication, invitation handling, relational workspace and event data, server-side role-based access control (RBAC), and document metadata, category, and external-link management. Direct binary file uploads and cloud storage, AI APIs/SDKs, and payment or billing infrastructure are excluded from the MVP.

## Users

- **Initial Target Segment (Launch):** Student organizations at Universitas Diponegoro (UNDIP) — BEM, Senat Mahasiswa, Himpunan, UKM — and independent event committees (`panitia independen`).
- **Secondary / Expansion Segment (Post-Validation Only):** External communities and non-campus institutions, pursued only after service stability, retention, and unit economics are validated.
- **Buyers / Decision-Makers:** Organization chairs (`ketua`), core officers (`pengurus inti`), or treasurers (`bendahara`).
- **Daily Users & Authorized Roles (RBAC — Source-Supported 6-Role Model):**
  All membership and role grants are invitation- and admin-controlled, not self-selected during registration (superseding earlier Business Model Canvas self-service role/job-selection mockups). No additional business roles are introduced without source evidence and product-owner approval.
  - `Admin/ketua organisasi`: Workspace-wide authority to manage the organization workspace, events, users and role grants, archive, and all divisions. Multiple authorized `Admin/ketua organisasi` users may exist within one organization workspace via authorized role grants. Separate authorization role from `Ketua panitia`.
  - `Ketua panitia`: Event-scoped leadership role managing assigned `Program Kerja / Kegiatan` and their divisions; invites committee members according to workspace admin policy.
  - `Koordinator divisi`: Division-scoped role managing tasks and document metadata/links for assigned divisions and monitoring division progress.
  - `Anggota internal`: Accesses assigned events and tasks; submits and attaches external document links and metadata according to permissions.
  - `Panitia eksternal`: Restricted access solely to specifically invited event(s) and permitted tasks and document links; strictly blocked from accessing other organization events or archives.
  - `Ketua panitia independen`: Admin rights scoped exclusively to a standalone independent committee workspace (without a parent organization), including its divisions, members, tasks, document links, and archive.

## Product Purpose

Organisasiku is a responsive web-based SaaS workspace for Indonesian student organizations and event committees to manage work programs (`program kerja`), committees (`kepanitiaan`), custom divisions (`divisi kustom`), tasks, administrative documents, and event progress in one structured system.

It exists to resolve coordination fragmentation across chat groups (WhatsApp/Telegram), cloud folders (Google Drive), and manual spreadsheets—where instructions get buried in chats, documents scatter across accounts, cross-division progress is opaque until close to event day (`hari-H`), and archives are lost during leadership handovers (`pergantian pengurus`).

**Success Criteria (Targets, Not Actuals):**
- Month 4 MVP/validation targets: 20 active workspaces (at least 1 core activity within 7 days), 10 paying `Big` subscribers, >= 80% functional test scenario completion, >= 70% usability satisfaction (score 4–5 of 5), and 0 cross-workspace access failures.
- Long-term projection target (Months 12–24, conditional on conversion): 50 active workspaces.

## Positioning

- **Conceptual Operational Hierarchy:**
  - *Organization mode:* `Organization Workspace -> Program Kerja / Kegiatan (one operational unit) -> Committee Structure / Kepanitiaan (custom divisions, committee members, tasks, and document links)`.
  - *Independent committee mode:* `Independent Committee Workspace -> standalone operational committee and activity (custom divisions, members, tasks, and document links)`.
  - `Program Kerja` and `Kegiatan` represent the same operational unit for the initial MVP, `Kepanitiaan` represents the committee configuration rather than a mandatory additional hierarchy layer, and `Periode` is optional metadata or grouping for filtering and archiving rather than a mandatory parent container. (Specific database table relationships are established during technical architecture design.)
- **Flexible committee isolation & independent mode:** Unlike rigid org-wide tools, each event can define custom divisions, external committee members can be invited strictly to specific events without exposing broader organizational archives, and independent committees can operate standalone workspaces without a parent organization.
- **Pragmatic coexistence, not forced migration:** Designed as an operational hub linking external documents (such as Google Drive files) so teams do not have to abandon WhatsApp, Drive, or spreadsheets overnight.
- **Indonesian administrative fit:** Built around local student-organization workflows (`Proposal`, `Surat`, `Notulen`, `LPJ`) with a basic MVP library of Indonesian-language templates (reusable checklists, document outlines, and copyable text structures).
- **Future human-in-the-loop AI (Post-MVP):** `Smart AI-Assistant` is retained solely as a future capability for schedule and workload recommendations that use minimal necessary data, explain their recommendations clearly, and require human approval before applying changes—never active in the MVP.

## Operating Context

- **Current Student-Org Workflow:** Teams coordinate daily in WhatsApp/Telegram (100% of exploratory survey respondents), store files in Google Drive (80%), and track rundowns/tasks in Sheets/Excel (80%), often running 3+ events per semester with rotating committees and annual leadership handovers.
- **Core User Flows:**
  1. **Organization flow:** Authorized `Admin/ketua organisasi` creates workspace -> creates `Program Kerja / Kegiatan` (with optional `Periode` metadata) -> configures custom divisions -> invites coordinators, internal members, and (where permitted) external committee members -> manages tasks and external document links -> monitors `Event Health` -> moves completed event to read-only in-app archive.
  2. **External committee flow:** Receives invitation -> signs in -> opens only permitted event(s) -> completes assigned tasks and attaches or views permitted external document links and metadata.
  3. **Independent committee flow:** `Ketua panitia independen` registers -> chooses independent committee mode -> creates custom divisions -> invites members -> manages event tasks and external document links -> moves completed event to read-only in-app archive (advanced data export deferred post-MVP).
- **Notifications Context (MVP):** Task notifications and reminders are in-app only, surfacing relevant deadline and overdue indicators. Transactional authentication and invitation emails are kept conceptually separate from task reminders; WhatsApp and external reminder integrations are excluded from the MVP.

## Capabilities and Constraints

- **Confirmed MVP Capabilities:**
  - **Workspace & Hierarchy Management:** Organization workspaces and standalone independent committee workspaces; unified `Program Kerja / Kegiatan` operational unit with committee configuration (`Kepanitiaan`) and optional `Periode` metadata/grouping for filtering and archiving.
  - **RBAC & Invitation-Controlled Membership:** Strict enforcement of the 6 source-supported roles (`Admin/ketua organisasi`, `Ketua panitia`, `Koordinator divisi`, `Anggota internal`, `Panitia eksternal`, `Ketua panitia independen`), supporting multiple authorized `Admin/ketua organisasi` users per organization workspace and zero cross-workspace or unauthorized external-member access.
  - `Task and Monitoring`: Tasks per custom division, PIC (`penanggung jawab`), deadline (`tenggat`), status, and in-app deadline and overdue indicators.
  - `Cloud Document` **(Metadata & External Links Only in MVP):** Document metadata, document categories (`Proposal`, `Surat`, `Notulen`, `LPJ`), external document links, search and categorization, and role-based document visibility.
  - `Event Health` **(Approved Initial Deterministic Model):** Progress dashboard and early-warning indicator. *Note: This calculation is an approved implementation recommendation extending the proposal's completion-percentage and delay-warning requirements, not an explicitly prescribed source formula:*
    - `Completion = completed tasks / all non-cancelled tasks × 100%` (overall progress derived from task totals, not an unweighted average of division percentages).
    - Cancelled tasks are excluded from the denominator.
    - An overdue incomplete task triggers `Perlu Perhatian`.
    - A program with no non-cancelled tasks displays `Belum Ada Data`.
    - Completion percentage and warning indicator remain conceptually distinct; no weighted health score, arbitrary thresholds, priority-based numerical penalties, predictive scoring, or unvalidated `Kritis` state are used.
  - **Indonesian Administration Templates (Basic MVP Library):** Reusable checklists, document outlines, and copyable text structures across `Proposal`, `Surat`, `Notulen`, and `LPJ` categories (AI-generated drafting and complex document editing excluded).
  - **In-App Archive (MVP):** Preserves program, task, and document-link records in-app as read-only records governed by approved access policies.
- **Explicitly Excluded from MVP (Deferred / Post-MVP):**
  - **Direct Binary File Uploads & Cloud Storage:** Direct binary uploads, cloud file storage, upload/storage quotas, and storage cost optimization are excluded from MVP.
  - `Smart AI-Assistant`: Excluded from MVP (no AI API integration, AI SDKs, AI service infrastructure, or AI scheduling). Retained as a future capability requiring minimal necessary data, clear recommendation explanations, and human approval before applying changes.
  - **Commercial Billing & Quota Enforcement:** No payment processing, subscription checkout, billing enforcement, pricing comparison pages, or package quota enforcement in MVP.
  - **Advanced Data Export:** Post-event data export formats and workflows are deferred post-MVP.
  - **External Notification Providers:** No WhatsApp reminders or external notification integrations in MVP (reminders are in-app only).
- **Confirmed Language & Terminology Rules:**
  - Product UI copy is in Indonesian, retaining English feature names (`Task and Monitoring`, `Cloud Document`, `Event Health`, `Smart AI`) as product terms.
- **Commercial Structure (Provisional Business Concepts Only — Not MVP Scope):**
  - `Free` (Rp0/bulan, 1–10 members), `Big` (Rp39.000/bulan or proposed Rp390.000/tahun, 11–80 members), and `Max` (Rp79.000/bulan or proposed Rp790.000/tahun, 81+ members) remain provisional business plans subject to validation interviews and payment commitment.
  - Proposed prices, member ranges, and quotas must not be treated as finalized business rules or enforced in the MVP.
- **Security & Data Constraints:**
  - Strict server-side authorization and multi-workspace isolation (zero cross-workspace leaks; external committee isolation restricted strictly to invited events).
  - Read-only enforcement on archived records according to approved access policies.
  - Transactional authentication and invitation emails kept separate from in-app task reminders.
  - *(Future Post-MVP Constraint)* When `Smart AI-Assistant` is introduced later, restrict inputs to minimal necessary schedule/workload data with clear explanations and mandatory human approval.
- **Explicitly Undecided / Open Decisions:**
  - Final framework and backend (`## Stack`).
  - Hosting and deployment target.
  - Exact task status lifecycle.
  - Detailed `Event Health` UI presentation.
  - Post-MVP export formats and scope.
  - Exact Indonesian administration template contents.
  - Final pricing and capacity validation (pending semi-structured interviews and payment commitment).
  - Future post-MVP `Smart AI-Assistant` rollout strategy.

## Brand Commitments

- **Product Name:** `Organisasiku`
- **Domain Voice:** Clear, structured, practical Indonesian student-organization and committee management terminology (`program kerja`, `kepanitiaan`, `divisi`, `notulen`, `LPJ`, `tenggat`, `penanggung jawab`).
- **Precedence Rule:** The revised PKM-K proposal ([Proposal_KWU_Organisasiku_Hitam_Putih.pdf](docs/references/Proposal_KWU_Organisasiku_Hitam_Putih.pdf)) takes precedence over the earlier Business Model Canvas deck ([rancangan organisasiku.pdf](docs/references/rancangan%20organisasiku.pdf)) wherever requirements conflict.
- **Unconfirmed / Non-Binding Early Concepts:** Taglines (`"Bersama, Lebih Terarah"`, `"Satu platform, semua kebutuhan organisasi."`, `"Kolaborasi hari ini, dampak untuk esok"`, `"From idea to structure"`) and early mockup visuals in the BMC deck (dark dashboard concept and green mobile mockups) are reference artifacts only, not verified Figma screens or binding brand rules.

## Evidence on Hand

- **Revised PKM-K Proposal:** [Proposal_KWU_Organisasiku_Hitam_Putih.pdf](docs/references/Proposal_KWU_Organisasiku_Hitam_Putih.pdf) — authoritative source for product scope, 6-role RBAC matrix (Tabel L4, doc p.15 / PDF p.18), user flows (Lampiran 2, doc p.13 / PDF p.16), financial assumptions, and tentative pricing. *Note:* Approved MVP boundaries defer direct binary uploads, `Alur 3` data export, `Smart AI-Assistant`, and commercial package/billing flows to post-MVP.
- **Earlier Business Model Canvas & Concept Mockups:** [rancangan organisasiku.pdf](docs/references/rancangan%20organisasiku.pdf) — earlier presentation deck; superseded by the revised proposal on conflicts (notably mobile vs. responsive web, overlapping `80+` Max range vs. `81+`, self-selected signup role/job switching vs. invitation-controlled RBAC, and `Ketua Organisasi / Panitia` merge vs. separate roles).
- **Exploratory Survey (3–10 Dec 2026, n=15):** Internal survey of 14 student-org members (including HMIF, Senat Mahasiswa FSM, BEM UNDIP, BEM FSM, Pojok Statistik UNDIP) and 1 external org member (Forum of Semarang Health Science Researcher), summarized in Proposal Lampiran 1 (doc pp.11–12 / PDF pp.14–15). Key signals: 86.7% rated high need (4–5) for Task & Monitoring, Cloud Document, and Indonesian templates; 80.0% for Event Health and late-awareness pain; 66.7% for Smart AI. *Caveat:* Exploratory perception sample only, not a unique-organization count, population demand estimate, or purchase proof.
- **Absences / Not Yet Available (Do Not Fabricate):**
  - Clickable Figma prototype link (`[Tempel tautan Figma di sini]` in Proposal 3.2, doc p.7 / PDF p.10).
  - Semi-structured pricing/cash interviews with 5–10 chairs/treasurers (instrument in Lampiran 4, doc p.15 / PDF p.18, marked *"belum dilaksanakan"*).
  - Real customer testimonials, active production usage metrics, or signed partner contracts.

## Product Principles

1. **Structure around events, not just static org charts:** Every work program can shape its own divisions and committee roster without breaking organization-wide continuity or historical archives.
2. **Isolate external access by default:** External committee members see only the event, tasks, and documents they were invited to—never unrelated organization archives.
3. **Complement existing habits before replacing them:** Connect tasks, deadlines, and document links into one source of truth without forcing an all-or-nothing exit from WhatsApp or Google Drive.
4. **Surface risk early:** Use clear completion and overdue signals (`Event Health`) so delays are caught well before `hari-H`.
5. **AI advises, officers decide:** Keep future AI recommendations transparent, minimal-data, and explicitly subject to human approval.
