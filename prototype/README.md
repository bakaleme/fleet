# Fleet — Prototype (`prototype/`)

Server-rendered **Fleet** Windows fleet dashboard in **Blood** (`http`, `ui.tokens`, `svg`, `bsqlite`; zero browser JavaScript; CSP `script-src 'none'; style-src 'self'`). Sample data lives in a local SQLite store (`FLEET_DB_PATH`, default `data/fleet.db`; gitignored) — never contacts Nagios, never touches `../config/`. Future Nagios target spec is in `../planning/`.

## Run

From `prototype/`:

```sh
./run.sh                                      # blood run (PORT default 8080, FLEET_STATIC_DIR set)
blood build fleet.web.main -o ./fleet      # native binary
PORT=8080 FLEET_STATIC_DIR="$PWD/static" ./fleet
```

Open `http://127.0.0.1:8080` (`127.0.0.1` only). Stop by PID; confirm port closed with `ss -ltn`.

## Test

```sh
blood check && blood test
blood lint src/domain/*.blood src/store/*.blood src/ui/*.blood src/web/*.blood src/tools/*.blood
```

Full gate (dead lint, theme CSS regen) and module map: [AGENTS.md](AGENTS.md).

## Features

- **Overview (`/overview`):** uniform 8 KPI tiles (full-width MiniBars + sample-window deltas, `—` for zero-denominator ratios with honest sublines), `Active alerts` scrolling inside the height of `Fleet issues breakdown` on desktop and wrapping fully on mobile, collapsed `<details>` panels for `Group health` and `Top repeat issue servers` (rolling 7-day episode window, separate panel below Group health, top 2), CPU/RAM area charts. With `FLEET_DEV_DATA_SWITCH=1` the bottom dataset switch toggles `?data=demo|worst|empty|one|many` fixtures. Browse and alert lists paginate at 100 rows (`?page=`, with `Skip to pagination`).
- **Themes:** Crimson Dark (`main` monochrome status), Paper Light, High Contrast via `?theme=` links (sticky).
- **Groups (`/groups`):** Posture summary with 4 overlapping summary counters, sort links, sortable group infographic cards with state distribution bar, clickable state counts, reachable-only CPU/memory averages with MiniBars trends, alert count and `Servers →`. Group = main tag (`tags[0]` in sample).
- **Browse (`/servers`, `/services`, `/disks`):** collapsible filter rail collapsed by default (expands to `224px` rail at desktop, full-width bar when collapsed; `[popover]` facets + `<details>` server checklist), chips, search, sortable tables, priority popovers. 21 external SVG icons (`pin` = paper pushpin).
- **Detail, alerts, search:** `/servers/{id}` (facts, priority + tag/main-tag editor, charts, services/disks; offline `Last known`; missing id `404`), `/alerts` (severity/priority/kind facets + shape legend), `/search`, JSON `/api/summary` and `/api/search`.
- **Design reference (`/design`):** tokens and component specimens.

## Publish on GitHub Pages (`gh-pages` branch)

```sh
./build-site.sh             # clean static build into ../site (gitignored on main)
./build-site.sh --publish   # also push ../site contents to gh-pages branch root
```
Pages settings: deploy from branch `gh-pages`, folder `/` → `https://<owner>.github.io/<repo>/`. `docs/` on `main` is removed. Only publish when user asks.

Exporter (`src/tools/site_gen.blood`, pure Blood via `http.TestReq` + `http.call_req`, no sockets) runs the real app in-process, writes main pages, theme variants, all server pages, top filter links, `404.html`, `.nojekyll`, `api/summary.json` and `static/` assets (incl. `icon_names()` SVGs), rewrites URLs relative, converts POST forms to safe non-submitting GET forms, adds CSP meta and ships zero `<script>`.

| Feature | Pages (`gh-pages`) | Live server |
| --- | --- | --- |
| Navigation, detail pages, pre-rendered filter/theme links | Yes | Yes |
| `<details>`, `[popover]`, drawer | Yes | Yes |
| JSON summary | Static snapshot | Live |
| Arbitrary search/filter submit | Pre-rendered base page (query strings ignored) | Full server filtering |
| Priority/tag edits, reset | Disabled safely | Local SQLite-backed `303` updates (`/reset` restores seed) |

Re-run `./build-site.sh --publish` when publishing UI changes.
