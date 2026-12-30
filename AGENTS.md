# AGENTS.md — Working Agreement

**Fleet** (repo `bakaleme/fleet`) is a **read-only Windows server operations dashboard** for selected servers on **Nagios Core 4.4.6**.

## 0. Repo Map and Scope Boundary

| Path | What it is | Status |
| --- | --- | --- |
| `prototype/` | Fleet server and UI. Local store seeded with sample data (`data/fleet.db`; gitignored); never contacts Nagios or reads `config/`. | **Active code** |
| `site/` | Local static build output from `prototype/` (`build-site.sh`). | **Gitignored** on `main` |
| `gh-pages` branch | Root holds static HTML published by `build-site.sh --publish` for GitHub Pages. | **Pages source** (`gh-pages` `/`) |
| `config/*.toml` | Human-owned example policy files for future Nagios target. | **Future target** — code never reads or writes them |
| `planning/` | `ARCHITECTURE.md` and `DATA_INGESTION.md`: design for future Nagios 4.4.6 + TOML target. | **Future target spec — not implemented** |

Expected in prototype (avoid false positives): group = `main_tag` (`tags[0]`/`Untagged`); no `/scope`, `local-overrides.toml`, `ui.mode`, POST CSRF or ACK/MAINT/SOFT. Local SQLite store `POST` → `303` PRG; `/reset` restores seed; `data/` and `*.db*` are gitignored. Loopback `127.0.0.1` only (CSRF required before non-loopback).

## 1. Task Routing (Read Only What You Need)

| Task | Read |
| --- | --- |
| UI, components, CSS, charts, icons, themes, page/domain logic | `prototype/AGENTS.md` + `DESIGN.md` (+ this file) |
| Run prototype, publish Pages, check live vs Pages behavior | `prototype/README.md` (+ `prototype/AGENTS.md` for gates) |
| Build future Nagios ingestion / TOML policy / overrides | `planning/ARCHITECTURE.md` (and `planning/DATA_INGESTION.md` for sourcing) |

**Single source of truth:** one owner section per rule (§6). Link — never copy thresholds, token hexes, precedence chains or schemas into other docs.

## 2. Mission and Non-Goals

- Help operators triage **selected Windows servers** from Nagios 4.4.6 fast.
- Never edit Nagios config or call command endpoints (ack, downtime, recheck, restart); never mirror all of Nagios; never invent telemetry or history.

## 3. Non-Negotiable Rules

### 3.1 Minimal by Default
- **No duplicate UI:** one specimen per distinct variant/state. Never show two identical components with only sample data swapped (e.g. CPU + RAM MiniBars twins on `/design`).
- **No filler:** no captions/subtitles repeating the heading, adjacent counts or implementation trivia; no filler cards for grids. Keep page layout grids unchanged unless user asks.
- **No speculative code:** no unrequested routes, options, toggles, wrappers or deps "for later". Reuse existing components/tokens/helpers first.
- **Subtract first (no technical debt):** delete dead CSS, icons, copy and duplicate blocks instead of stacking overrides.

### 3.2 Security
- Escape all external/user strings; allow relative or `http(s)` links only; validate `return` (`safe_return`).
- Prefer native HTML controls (links, `GET`/`POST` + `303` PRG, `<details>`, `[popover]`) over custom client-side widgets.
- Target adds CSRF + same-origin checks on POST (`planning/ARCHITECTURE.md` §10.3).

### 3.3 Honest Data
- Missing telemetry → `—`, never `0`. Offline/stale values labelled `Last known`/stale, never drawn as live load bars. Means exclude unreachable hosts and state denominator.
- Displayed integer %, bar width and severity level always match (`planning/ARCHITECTURE.md` §8.4).
- **Priority (`P1`–`P4`) ≠ Severity** (`critical`/`warning`/`info`) — never derive one from the other.
- **Out of scope ≠ offline** — scope removal never counts as an outage.

### 3.4 Nagios and TOML Ownership
- Nagios calls (target) are `GET` only on `statusjson.cgi`, `status.cgi`, `objectjson.cgi`; credentials in env or `0600` files (never URLs, markup, args, logs). Contracts live only in `planning/ARCHITECTURE.md` §7.
- App code never writes, reformats or reorders `config/server-groups.toml` or `config/priority-tags.toml`. Overrides go only to `local-overrides.toml` per `ui.mode` (`planning/ARCHITECTURE.md` §4–§5).

## 4. Verify, Preview and Git

- **Finish gate (with evidence):** static analysis (`check`+lint, `0` warnings), unit/integration tests and dead-code check pass (commands: `prototype/AGENTS.md`); `scrollWidth <= clientWidth` at `1440`/`390`/`320px` (cross-browser testing); usability testing on running instance (popovers/forms/links work); owner doc updated in same change.
- **Cleanup:** kill Chrome/test servers you started, delete temp profiles, verify ports closed via `ss -ltn`. Never touch others' processes.
- **Live preview:** leave `http://127.0.0.1:8080/` running on **`main`** in clean Sample data (POST `/reset` `return=/overview` if mutated). Restart server **before** hard-reloading browser tab (`ignoreCache: true`) — never reload in parallel with a build.
- **Git:**
  - **Never commit, push, force-push or create branches unless user explicitly asks.** Leave changes uncommitted locally.
  - **Docs and scripts are tracked:** `README.md`, `AGENTS.md`, `DESIGN.md`, `planning/*.md`, `prototype/*.md`, and `script/` live in the repo — keep links in tracked docs valid on GitHub.
  - **`site/` is gitignored; `gh-pages` branch is Pages output** (`https://bakaleme.github.io/fleet/`). Run `./build-site.sh --publish` only when publishing is asked.
  - **`classic-yellow` branch** = yellow warning `#ebb432`; **`main`** = monochrome status (`DESIGN.md` §6.1). Don't mix.

## 5. Terms and Neutrality

- Keep root `AGENTS.md`, `DESIGN.md`, `README.md` (and `planning/*.md`) free of programming-language and library names ("browser scripts", not script-language names). `prototype/*.md` may use full toolchain identifiers.
- **Server group**: target `server-groups.toml` group vs prototype `main_tag`; distinct from **Nagios host group**. **Primary group** = lowest `order` (target). **Selected scope** vs **out of scope**. **Server** (UI) / **Host** (Nagios). **Priority** ≠ **Severity**.

## 6. Canonical Owners

| Decision | Owner |
| --- | --- |
| Minimal rule, prototype boundary, git/preview rules, routing | `AGENTS.md` §0–§4 |
| Prototype deps, module map, idioms, test/lint/build gates | `prototype/AGENTS.md` |
| Prototype run steps and live vs Pages feature matrix | `prototype/README.md` + root `README.md` |
| Visual tokens, shapes, brand, components, views, filters UX, responsive/a11y | `DESIGN.md` (§6 chart rules §6.4) |
| Future Nagios contracts, TOML schemas, precedence, tags, states, target alerts/security | `planning/ARCHITECTURE.md` |
| Future data-source options, capacity/lockout math, rollout proofs | `planning/DATA_INGESTION.md` |
