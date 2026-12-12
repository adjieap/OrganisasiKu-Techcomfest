# OrganisasiKu Design System

## Direction

**Mode:** Operate (Refined Organizational Operations Workspace)  
**Target Environment:** Responsive web SaaS for Indonesian student organizations (BEM, Himpunan, UKM, Senat) and independent event committees (`panitia independen`), used on laptops and phones under bright campus and meeting-room lighting.

### Visual Identity

- **Committed Shell Palette:** Deep forest green navigation rail (`#10281F`) anchoring a warm tinted off-white operational canvas (`#F5F6F2`) and crisp alabaster work surfaces (`#FFFFFF`).
- **Dominant Brand Accent:** Deep emerald/forest green (`#15543D`, hover `#10422F`, soft selection tint `#E6F2EC`) reserved exclusively for primary actions, active navigation/filter selection, and positive progress states.
- **Restrained Glass Utility:** Applied purposefully only to the sticky top utility header (`rgba(245, 246, 242, 0.86)` with `backdrop-filter: blur(12px)`) and modal overlay scrims—never decorative glass cards.
- **Signature Operational Pattern:** Split **Event Health** reporting that keeps task completion (`completed / all non-cancelled × 100%` with exact task fraction) visually and conceptually distinct from delay warnings (`Sesuai Jadwal`, `Perlu Perhatian`, `Belum Ada Data`, `Arsip · Hanya Baca`).

## Color Tokens

| Token | Value | Role |
|---|---|---|
| `--bg-canvas` | `#F5F6F2` | Main warm-tinted application ground |
| `--bg-surface` | `#FFFFFF` | Primary working panels, tables, forms |
| `--bg-subtle` | `#ECEFE8` | Secondary table headers, muted chips, hover fills |
| `--bg-sidebar` | `#10281F` | Persistent desktop forest navigation rail |
| `--bg-sidebar-hover` | `#18382C` | Sidebar item hover state |
| `--bg-sidebar-active` | `#1F4A3A` | Active navigation item surface |
| `--ink-primary` | `#111D18` | Primary headings, labels, body copy (≥ 14:1 on white) |
| `--ink-secondary` | `#46574F` | Supporting copy, metadata, table subtitles (≥ 6.8:1) |
| `--ink-muted` | `#5E7067` | Captions, placeholders, timestamps (≥ 4.9:1) |
| `--ink-on-forest` | `#F2F7F4` | Primary text on deep forest rail |
| `--ink-on-forest-muted` | `#A7C2B6` | Secondary labels on deep forest rail |
| `--accent-forest` | `#15543D` | Primary buttons, focus indicators, completion bar |
| `--accent-forest-hover` | `#10422F` | Primary button hover |
| `--accent-forest-soft` | `#E6F2EC` | Selected rows, active badges, positive tint |
| `--status-warn-text` | `#8F4F04` | `Perlu Perhatian` / overdue warning ink |
| `--status-warn-bg` | `#FEF4E5` | Warning badge and callout surface |
| `--status-warn-border` | `#E8C284` | Warning surface border |
| `--status-danger-text` | `#9E2525` | Destructive buttons and overdue alerts |
| `--status-danger-bg` | `#FDECEC` | Destructive soft tint |
| `--status-danger-border` | `#EBB4B4` | Destructive border |
| `--status-archive-text` | `#4B5852` | Archived / read-only / no-data ink |
| `--status-archive-bg` | `#ECEFE9` | Archived / no-data surface |
| `--border-subtle` | `#DCE2DA` | Standard 1px panel and row dividers |
| `--border-strong` | `#C3CEC4` | Input borders and emphasized hairlines |

## Typography & Density

- **Font Stack:** Local system humanist sans (`"Segoe UI Variable", "Segoe UI", -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif`) — zero remote font requests.
- **Fixed Scale (`rem`):**
  - Page title (`h1`): `1.375rem` (22px), weight `650`, tracking `-0.02em`, line-height `1.25`
  - Section title (`h2`): `1rem` (16px), weight `600`, tracking `-0.01em`, line-height `1.35`
  - Row / item title: `0.9375rem` (15px), weight `600`
  - Body / inputs: `0.875rem` (14px), line-height `1.5`
  - Metadata / table headers: `0.8125rem` (13px)
  - Badges / compact captions: `0.75rem` (12px)
- **Numerals:** `font-variant-numeric: tabular-nums` enforced on KPI figures, dates, completion percentages, and task ratios.
- **No decorative kickers/eyebrows** above headings; **no emoji icons** (uniform `1.5px` stroke custom SVG icons).

## Elevation & Geometry

- **Radii:** `6px` inputs/buttons, `8px` panels and dialogs, `9999px` status badges.
- **Borders & Shadows:** Hairline `1px` borders carry primary structure; soft offset shadows (`0 1px 2px rgba(16, 40, 31, 0.05)`) on panels and `0 18px 40px -12px rgba(16, 40, 31, 0.22)` on modal dialogs. No one-sided accent bars on rounded boxes.
- **Motion:** 150–200ms `cubic-bezier(0.16, 1, 0.3, 1)` strictly for hover, drawer slide, modal reveal, and progress bar updates.
