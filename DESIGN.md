# DESIGN.md — Visual and UX Spec

Canonical for Fleet UI **tokens, shapes, components, views, filter UX and responsive rules** (prototype). Policy/threshold numbers live in `planning/ARCHITECTURE.md` (linked, not copied). Zero browser scripts: native links, `GET`/`POST` forms, `<details>` and `[popover]` only.

## 1. Principles

- **Signal first:** one section per fact; no duplicate alert blocks or filler cards. `/design`: one specimen per distinct variant.
- **Honest values:** missing → `—` (never `0`); offline/stale → `Last known` + `.is-stale` (never live load bars); means exclude unreachable hosts and state denominator. Priority ≠ severity.

## 2. Labels, Priorities and Status Shapes

- **Server status:** `online` → `Online`, `warning` → `Degraded` (`status=warning` URL param — never `status=degraded`), `offline` → `Offline`.
- **Service status:** `running`/`stopped`/`paused` → `Running`/`Stopped`/`Paused`. Target uses check states — never fake `Automatic`/`Manual` startup columns.
- **Priorities:** `P1` Critical, `P2` Medium, `P3` Low, `P4` Unknown (`resolve_priority` fallback `P4`). Stamps: `P1` `.pri-stamp` (crimson), `P2` `.pri-stamp dark` (charcoal), `P3` `.pri-plain.p3`, `P4` `.pri-plain.p4`, `title` = `P1 · Critical` etc.
- **Tags:** `#tag` on servers; group = `main_tag` (`tags[0]`, else `Untagged` with non-tag filter sentinel, never literal tag `Untagged`). Removing main promotes `tags[1]`. `/main-tag/set`: promote (`main_set`/`main_unchanged`) or insert at 0 (`main_added`) within 12-tag / 24-code-point limits.

| Shape | Meaning |
| --- | --- |
| Circle | OK / online / info |
| Square | Warning / degraded |
| Triangle | Critical / offline / stopped |
| Bold `?` | Unknown / unreachable |

Shape + visible text label on every status (never color alone).

## 3. Global Shell

- **Sidebar (`.sidebar`, `236px`, sticky full height):**
  - Brand `.brand-block` (`53px`): Focus Trace `.brand-mark` `25×25` (`viewBox="0 0 32 32"` brackets + pulse polyline, crimson `currentColor` stroke `2.5px`, square caps, no filter) + Anton `FLEET` `.brand-word` (`25px`, tracking `0.045em`, `var(--crimson)`, unfiltered) → Overview link keeping theme.
  - Nav `.nav-main`: `Overview`, `Servers`, `Groups`, `Services`, `Disks`, `Alerts` (icons + counts). Active `.is-active` = crimson-ink on 12% crimson tint, `box-shadow: none`.
  - Browser `.s-browser`: `Group | Priority | Tags` segmented control `.mini-switch` (`group` default omitted, sticky `filter_url`). `<details>` disclosures `.s-group`: auto-open ≤1 (first with active server, else first non-empty); active `.is-current` + `aria-current="page"`; `.s-name` ellipsis + `title`. Cap 25 rows/disclosure + `View all N →` link (bounds DOM).
  - Browser buckets: `Group` lists main-tag groups. `Priority` always lists all four `P1`–`P4` (`P4 · Unknown` included even when empty) and each summary shows open issue count `.s-group-open` (alerts matched by `priority`, `.has-open` when >0) beside member count. `Tags` lists cross-cutting tags only; tags equal to a server group main tag are omitted from the sidebar (group tags stay reachable via `/servers?tag=`).
  - Footer `.sidebar-foot`: `Design system` link (`.s-ds-link`, `palette` icon), `Sample data`/`Custom edits` status dot, `Reset` POST (`#reset-demo` → `/reset` with `return`) only when `has_custom`.
- **Topbar:** skip link; global search `GET /search` (`q`, `theme` hidden input if non-default); `Theme` disclosure (`?theme=` links, active `aria-current="true"`, keeps filters); `Summary JSON` pill (`/api/summary`).
- **Notices:** `?notice=` alert banner (icon+text); dismiss drops `notice`, keeps filters/theme. Tones (`notice_kind`): `ok` = `saved` `reset` `tag_added` `tag_removed` `main_set` `main_added`; `info` = `tag_duplicate` `main_unchanged`; `warn` = `tag_empty` `tag_limit` `tag_too_long` `tag_invalid`; `crit` = fallback (`not_found`).

## 4. Views

| Route | Layout |
| --- | --- |
| `/overview` (`/`) | Fixed grid: 1) head + **8 KPI tiles** (`.kpi-rail` order: `Servers reachable`, `Active alerts`, `Services running`, `Disks ≥85% full`, `Avg CPU load`, `Avg memory`, `Storage used`, `P1 alerts` — compact uniform-height row, value/denom, 2-line subline, full-width MiniBars, trend badge; zero-denominator ratios show `—` with honest sublines, e.g. `No disks monitored`) + `.kpi-rail-note`. 2) `.ov-triage`: **Active alerts** (up to 12 fresh-first, `Showing N of M · K critical`, capped scroll with soft fade + thin scrollbar on desktop and mobile so all alerts remain accessible without dominating the page) beside **Fleet issues breakdown** (§6.4). 3) **Group health** collapsed `<details class="ov-group-strip">` by default — State Matrix (pure-CSS `All groups`/`Issues` tabs, default **Issues**, fixed `Offline`/`Degraded`/`Online` columns of state blocks, worst-first, `All groups →`); zero slots show muted `—` (`.ghm-zero`). 4) **Top repeat issue servers** collapsed `<details class="ov-repeats">` by default — single-column ranked rows (top 2, rolling 7-day episode window, server link, count + summary + recency, prune footnote, empty message). 5) `.ov-charts` CPU/RAM area charts (`.chart-cols`). |
| `/groups` | Posture summary + 4 summary counters (`Server groups`, `Healthy groups`, `Degraded groups`, `With offline servers`), sort links (`Issues first`, `Name`, `Avg CPU`, `Open alerts`), sortable group infographic cards with state distribution bar, clickable state counts, reachable-only CPU/memory averages with 20-sample MiniBars trends (compact side-by-side on mobile), alert count and `Servers →`. Empty → message. |
| `/servers`, `/services`, `/disks` | `.browse-layout`: `<details class="filter-collapse">` collapsed by default (chevron points right; opens to `224px` sticky rail + results at `>=1280px`, while collapsed spans full content width; stacks above results below `1280px`). `GET` form (keepers preserve `q`/sort/other filters/`theme`; facet checkboxes), `[popover]` facet lists, `server_dd` `<details>` checklist (external `form`), `Apply filters` on top. Results: search toolbar, `Showing A–B of Y` when paginated, chips, `Clear all`, `<th scope="col">` `aria-sort`, priority popovers, **100-row pagination** (`?page=` links preserving filters/`theme`) plus a `Skip to pagination` skip link when a pager is present. Empty → `empty_state` instead of `<table>`. |
| `/servers/{id}` | 1) Hero card (`h1`, status, stamp, main-tag badge, offline bar, `.hero-kv-grid`: `Role`, `IP address`, `Location`, `OS`, `Uptime`, `Agent`, `Last check`, `Server ID`). 2) `.detail-actions-grid`: `Priority` (`pri_seg`) + `Tags` (`tag_editor_card`, `<datalist>`, main-tag pin controls, `#tags` return; input + Add disabled at 12 tags). 3) `Active alerts` (only when non-empty, count badge toned to max severity). 4) CPU/RAM `chart_card`s. 5) `#services` + `#disks` tables with `Filter in … →` links and **independent sort state** preserving `theme`/`group` and section fragment. Unknown id → HTTP `404` panel. |
| `/alerts` | Facets `Severity` (`status` = `critical`/`warning`/`info`), `Priority`, `Kind` (`kind`); collapsible filter rail collapsed by default; sort links `Priority`/`Severity`/`Longest active`/`Shortest active` (`age`)/`Server` + shape legend; 100-row pagination. `alert_banner` (`article.alert-box crit\|warn\|info`): severity shape, `pri_stamp`, `status_badge`, `.alert-title`, `.alert-desc` (`message`), short action link (`Open <server> →` on global page; `#services`/`#disks` jump on detail). Default sort bands `Priority P*`. |
| `/search` | Search form (`q` + hidden `theme`), single-line kind tabs with true match counts (`All`/`Servers`/`Services`/`Disks`), honest `Showing X of Y` copy + `View all in … →` link when capped, result rows with `title` and deep fragment links to matched rows, `Show all kinds` recovery. |
| `/design` | Sidebar-footer linked reference: Typography, Color tokens, Shape/stamps, Controls & MiniBars (**one** MiniBars specimen `max_val: 100`), Rules panel matching real CSS. Specimen buttons `type="button"`. |

Offline/unavailable charts: `—` headline (`.is-stale`), `.legend.is-stale`, caption `Last known history · server offline` / `Unavailable · offline` / `No reachable servers` (Overview 0 reachable), `.chart-box.is-stale`, unavailable aria, last tick `last`.

## 5. Priority, Tag and Filter UX

- **Priority POST:** `/priorities/set` (`kind`, `id`, `server_id`, `priority`, `return`) matches on `(server_id, id)` for services/disks and updates at most one entity (no shared-ID fleet overwrites or duplicate popover `id`s). `303` to `return` + `notice=saved` (strips old `notice`). `safe_return` allows single leading `/`, rejects `//`, `\` and bytes `<=0x20`/`0x7f` (validates fallback).
- **Tag POSTs:** `/tags/add`, `/tags/remove`, `/main-tag/set` → `303` + notice. `normalize_tag` collapses whitespace and strips controls (stored tag survives HTML + form round-trip byte-identical). Reject `,` (CSV collision with `sgroup`) or `all`/`*` (`tag_invalid`), duplicates (case-insensitive), >24 code points, >12 tags. Server never truncates; **no `maxlength`** attribute on tag input so browser paste reaches `tag_too_long`.
- **Filter URLs:** links, forms and chips keep other active filters and non-default `theme` (`crimson-light`/`high-contrast`; default omitted) via `filter_url`/`build_href`/`sort_url` (percent-encoded; omit defaults `group=group`, `dir=asc`, empty and `notice`). `Clear all` and `Clear filters` blank filter fields while **keeping `theme`/`group`**. Per-route normalization strips non-applicable params and allowlists `sort`/enum tokens so badge counts, chips and `aria-sort` always match actual rows. `server` sort links carry `server_id` scope or per-table keys as needed.
- **Dropdowns:** `select_dd` "All" = clear (`""`). `server_dd`: balanced tags, hidden `server` keepers outside `fq` filter, `Narrow` submit for `fq`, `Apply selection` above list, `Done` close link; ≤100 checkboxes + narrow-list hint.

## 6. Visual Tokens and Components

### 6.1 Colour Tokens (`crimson-dark`)

External CSS only (`styles.css` + generated `themes/*.css` — never hand-edit generated files).

| Token | Value | Use |
| --- | --- | --- |
| `--bg` / `--sidebar` / `--card` | `#0a0a0a` / `#090909` / `#0c0c0c` | Canvas / rail / panel |
| `--surface-sunken` / `--secondary` | `#191919` / `#141414` | Hover wash / secondary buttons |
| `--crimson` / `--crimson-ink` | `#dc1f3a` / `#ff4258` | Crimson fill & MiniBars / crimson text (`--btn-primary-hover #b8162e`) |
| `--fg` / `--fg-soft` | `#ffffff` / `#e6e6e6` | Headings / body emphasis |
| `--kpi-ink` | `#fff3ec` | KPI values |
| `--muted-fg` / `--fg-subtle` | `#a2a2a2` / `#898989` | Secondary labels / captions |
| `--border` / `--border-subtle` / `--control-edge` | `#242428` / `#1a1a1a` / `#6e6e6e` | Panel / inner / control borders |
| `--sev-ok` / `--sev-warn` / `--sev-crit` | `#ffffff` / `#8a8a8a` / `#dc1f3a` | Status fills (`main` monochrome) |
| `--sev-ok-ink` / `--sev-warn-ink` / `--sev-crit-ink` | `#ffffff` / `#e6e6e6` / `#ff4258` | Status inks |
| `--sev-info` / `--sev-info-ink` / `--chart-2` | `#a2a2a2` / `#a2a2a2` / `#e6e6e6` | Info + RAM line |

Other themes keep legible hues (never white OK on light): `crimson-light` fills `#16a34a`/`#d97706`/`#2563eb` (inks `#166534`/`#92400e`/`#1d4ed8`), `high-contrast` fills `#4ade80`/`#fbd338`/`#38bdf8` (warn ink `#fbd338`). `main` = monochrome above; `classic-yellow` branch = yellow warn `#ebb432` (never mix onto `main`).

### 6.2 Typography

Local `/static/fonts/` only (no CDN): `Anton` wordmark (above); `OpenMono Kinky` UI (`12.5–14px` desktop, **`16px` min on coarse-pointer inputs**, `tabular-nums` on figures/counts).

### 6.3 Surfaces, Stamps, Bars, Charts, Motion and Icons

- **Panels & bars:** `--card` + `1px` `--border`, radii `4/6/8px`. `.bar-track` (`12px`) on `.bar-void` (`#202020` 45° hatch); widths **only** `.bw-p0`…`.bw-p100`. `.crit` crimson gradient+hatch, `.warn` `var(--sev-warn)`+hatch, `.gh-seg.ok` `var(--sev-ok)`+hatch; `.gh-seg` separated by `1px` `--card`. Stamps `.pri-stamp::before` use `--cut` (`#bs-stamp-ink`…`-4`, `.c2`–`.c4`) — never on brand.
- **MiniBars (`.kpi-bars`):** `<svg viewBox="0 0 100 100" preserveAspectRatio="none">` solid crimson at full opacity (no opacity ramp). `max_val > 0` scales to `max_val`, `0` to slice peak; `<2` values → nothing; `0` values skipped; nonzero min height `5%`; max last `28` bars; baseline `y+h=100`. `tip` → `aria-label` + `<title>`.
- **Area charts (`area_chart`):** `viewBox="0 0 660 206"`, `2.2px` crimson / `2px` `--chart-2` lines over hatch patterns `#bs-area-crimson` / `#bs-area-neutral` (no unused `<linearGradient>`), `88%` threshold line+label, ticks `-38m -28m -18m -8m now` (`last` offline). Draw area/line only for `>=2` points; `<2` → `"Collecting samples"` (+ single dot at `now` for 1 point, never a ramp triangle). Right-align partial histories to `now` on real `5m` step spacing (`cw/12` per sample step; ticks align with sample grid), never zero-fill missing buckets.
- **Motion & controls:** `--ease-out: cubic-bezier(0.23,1,0.32,1)` (`150ms`), `--ease-drawer: cubic-bezier(0.32,0.72,0,1)` (`240ms`); press scale `~0.97`; popovers opacity fade (no wrong-corner scale after flip). Hover gated `@media (hover: hover) and (pointer: fine)`; `prefers-reduced-motion` respected; coarse-pointer hit targets + focus rings; native scroll.
- **Icons:** 21 SVGs in `static/icons/` at `/static/icons/{name}.svg` (`no-cache`), allowlist `icon_names()`. Use `icon()` `<use href="/static/icons/${name}.svg">` (`currentColor`). `pin.svg` = **paper pushpin**. Status shapes = inline `shape_icon`.

### 6.4 Chart Math and Scale Rules

- **Fleet issues breakdown** (`.ov-breakdown`, **Stacks**): three part-to-whole 100% bars (`Servers` Offline/Degraded, `Services` Stopped/Paused, `Volumes` Critical/Warning) with quiet dark `var(--meter-track)` healthy remainder; subtitle `"Non-healthy % of group · track = remaining"`, group head shows title + `${total} total`; slices partitioned by domain `share_slots4` summing to exact `100` (or `0` when group total `0` → empty track) with nonzero slices floored to `>=1` (`crit` never trimmed below `1`); separated by `2px` flex gaps absorbed only by `rest` (`flex: 0 1 auto`), never eating slice fills. `Volumes` with `disks_unknown > 0` renders an extra hatched `unk` slice + `? Unknown` chip so unknown capacity never folds into healthy.
  - Each state has a legend chip (`a.ib-stack-chip`, zero-count = non-link `<span class="ib-stack-chip is-zero">`) with shape icon colored by slice fill (`crit` triangle `--crimson`, `warn` square `--sev-warn`, `unk` question `--muted-fg`, healthy `ok` circle muted), label, `<strong>` `%` (derived from slice width so label and width always match; `<1%` whenever nonzero count rounds below 1%) and `count`; `theme`/`data` preserved via `keep_url`. Healthy remainder is the third `ok` chip (`Online`/`Running`/`Healthy`), plus optional `Unknown`.
  - **Top repeat issue servers** lives in its own collapsed `<details class="ov-repeats">` panel below Group health (not inside the breakdown card): single-column ranked rows (top 2) linking to server detail while preserving `theme`/`data`; line 1 server name + integer episode count (`issue`/`issues`); line 2 summary (`1 service stopped, 2 volumes low`) + relative age of newest episode; heading `Top repeat issue servers`, caption `Servers with the most issues in the last 7 days`, footer `Servers with no issue for 7 days drop out of this list.`. Issue episodes are tracked by the live store across observations (a continuously open alert counts once; closed alerts end episodes; events older than `ISSUE_WINDOW_MIN` = 7 days are pruned so quiet servers drop out). Empty → `No server issues in the last 7 days`.
- **Group health** (`.ov-group-strip`, collapsed `<details>` by default): State Matrix from `group_health_list`, worst-first rows (`Group` | `Offline` | `Degraded` | `Online`). Pure-CSS `All groups` / `Issues` tabs via hidden radio inputs (`.ghm-in`, `:checked` siblings), **Issues checked by default** — zero JS. Non-zero states are drill links to `/servers?sgroup=<name>&status=offline|warning|online` with solid shapes (`triangle`, `square`, `circle`) and count text (`n offline`, `n degraded`, `online/total`), each with an `aria-label`; zero counts render a muted `—` (`.ghm-zero`, `aria-hidden`) with `sr-only` count text, never an ambiguous lone dot. Per-pane `.gh-foot` appears only when rows are truncated; no always-on duplicate counts. Mobile keeps 3-column order beneath the group name (no visual/DOM reorder).
- **KPI `max_val` & deltas:** `%` tiles `max_val: 100`; `/ N` count tiles `max_val: N`; `Active alerts` `max_val: 0` (window peak, in tooltip). Deltas from `trend_delta` on exact plotted slice (`<2` → `—`); label prototype click-driven windows `"Last N samples"` (never claim wall-clock 60 min without time sampling). Use `comma_u64` and `plural_word` (`1 server`, `Down 1 server`, complete `sr-only` phrase with `pp` on `pp` deltas).

## 7. Responsive, Accessibility and States

### 7.1 Breakpoints

| Media query | Change |
| --- | --- |
| `max-width: 1279px` | `.browse-layout` → 1 column (filter bar above results; expanded on desktop as `224px` rail) |
| `max-width: 1099px` | `.sidebar` → off-canvas drawer (`#nav-toggle` checkbox, topbar `<label>` toggle + in-drawer close `<label for="nav-toggle">`, dim backdrop, body scroll lock) |
| `max-width: 1100px` / `840px` | `.hero-kv-grid` → 4 / 2 cols |
| `max-width: 679px` | `.ov-triage`, `.chart-cols`, `.detail-actions-grid`, `.alerts-grid` → 1 col; Overview disclosures remain collapsed by default, Active alerts stay capped with scroll/fade |
| `max-width: 760px` / `480px` | Compact topbar/cells; compact filters/footer |

**Invariant:** `document.documentElement.scrollWidth <= clientWidth` from `320px` to `2560px` and `200%` zoom. Long names (`hero-title`, `alert-title`, `alert-desc`) get `min-width: 0; overflow-wrap: anywhere` (never `break-all`); tables scroll inside `.table-scroll` (thin visible horizontal scrollbar + fade mask on coarse/small screens so overflow is discoverable); KPI bars wrap/stack inside their own tile (`flex-wrap: wrap` on `.kpi-mid`) so counts never collide across tiles.

### 7.2 Accessibility

- Contrast `>=4.5:1`; keyboard focus ring; `Skip to pagination` link (`.skip-link.skip-pager`) appears before table content only when a pager renders. `<label>`/`sr-only` per field, `aria-label` icon buttons, `aria-current` active nav, `aria-pressed` = `.is-on`, `aria-sort` on sorted `<th scope="col">`, bands `<th scope="rowgroup">`.
- Unique `id`s; valid `popovertarget`s; no nested controls. Truncation always has `title` (middle-ellipsis/wrap for FQDNs); status labels never clip mid-glyph.

### 7.3 Empty, Stale and Error States

| Case | UI |
| --- | --- |
| Offline metrics / `<2` history points | `—` / `Last known` (excluded from means); `—` delta + `"Collecting samples"` or no MiniBars |
| Offline child rows (`/services`, `/disks`) | Host `offline` → disk `Usage` last-known `%` (muted), `Level` `Last known` (`?` icon when unknown cap), no `row-crit` live highlight, alerts suppressed except host-offline; services `Unreachable` + `was: ...` |
| Filtered empty (filters active) | `empty_state` + working `Clear filters` keeping `theme` (or `Clear search` clearing only `q` when only `q` set) |
| True empty (0 filters) | All-clear message (`No active alerts` / `No servers in fleet`), **no** `Clear filters` button and no `Showing 0 of 0` filler |
| Missing server or unknown GET route / `400`/`405` | Full security headers on **every** response; styled `404` page for missing server and unknown GET routes |
| Uptime / unknown capacity | Known `<1h` uptime → `<1h` (`—` only if unknown); offline `Uptime` cell → `Offline <duration>`. Unknown disk capacity (`total_gb=0`) → `—` + `Unknown` (`?` icon, `level=unknown` facet/filter), never `0% Healthy` |

## 8. Target-Only UX (Future Nagios Ingestion)

Rules owned by `planning/ARCHITECTURE.md`; UI deltas only:
- `/scope` status page + selected/total scope indicator (`§10.2`); out-of-scope never called offline.
- `ui.mode`: `policy_only` read-only badges + `Managed by policy files`; `local_override` provenance + `Reset to policy` (`§4–§5`).
- Flag labels `SOFT x/y`/`ACK`/`MAINT`/disabled/`PASSIVE`/`STALE`; `/alerts` `Scope` tabs and `show_suppressed=1` per `§9` scope rules; `View in Nagios ↗` server-built from `{base}` (`§7.4`).
- Banners: cold start `Connecting to Nagios…` (counts `—`), stale feed age/time, `programstatus` switch warnings (`§7.3`), policy reload failure (`§5.2`), upstream auth failure notice (never silently show sample rows).
