# School ERP Design System (Phase 3, 2026-12-19)

Generator: UI UX Pro Max v2.15.0 — `design_system.py "school management SaaS dashboard ERP"`.
Reconciled with the Awais Rice Commission design language (dark premium charcoal,
emerald + gold, glass sidebar, Roman Urdu labels, smart login).

## Generator output (kept)
- **Pattern:** App Shell — Sidebar + KPI strip + data tables + detail panel; optimize
  for scan speed and keyboard navigation.
- **Typography:** Plus Jakarta Sans (already loaded); tabular numerals for money.
- **Effects:** clean 150–250 ms transitions, simple hover shifts, semantic status badges.
- **Checklist:** no emoji icons (Lucide SVG), visible focus, contrast 4.5:1,
  prefers-reduced-motion respected, responsive 375/768/1024/1440.

## Reconciled palette (Awais base wins over generator trust-blue)
| Token | Value | Use |
|---|---|---|
| `--awais-charcoal` | `#0b1411` | dark app background |
| `--awais-emerald` | `#10b981` | primary actions |
| `--awais-emerald-bright` | `#39ffc8` | dark-mode accents/glow |
| `--awais-gold` | `#d4af37` | premium accents, logo ring |
| `--awais-gold-bright` | `#f5c542` | active indicator gradient |
| `--awais-text-dark` | `#ecfdf5` | dark-mode primary text |
| `--awais-muted-dark` | `#a7c4b8` | dark-mode secondary text (≥4.5:1 on charcoal) |
| `--awais-ring` | `#34d399` | focus-visible ring |
| `--status-paid/partial/due` | `#059669 / #d97706 / #e11d48` | fee status semantics |

Dark is the default theme; light remains a user toggle with its existing AA overrides.

## Implemented in Phase 3
- Glass sidebar (backdrop-blur + charcoal/emerald gradient), gold-ringed logo,
  animated gold→emerald active pill, staggered nav-item entrance, aria-current.
- Smart login: big role cards (Admin / Faculty / Student-Parent), remembered
  role+username with "Welcome back" chip (password never stored), numeric PIN pad
  for student/teacher, caps-lock warning, single recovery link.
- Roman Urdu (`ru`) as a first-class language: login, sidebar, dashboard KPIs and
  the Roz ka Hisab strip; untranslated keys fall back to English.
- Dashboard: "Roz ka Hisab" daily strip (collected today, month collection,
  attendance rate, students with dues), StatCard count-up values with tabular
  numerals, keyboard-operable KPI cards.
- Global `:focus-visible` ring; reduced-motion disables entrance/pulse animations.

## Rules going forward
- No Three.js/3D in daily-use screens (low-end school PCs); micro-animations only.
- Every new screen: status colors from the semantic tokens, money in tabular-nums,
  labels via `t()` with a Roman Urdu entry.
