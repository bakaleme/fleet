# AGENTS.md — Prototype Package (`prototype/`)

Blood package (`package.blood`): `name: "fleet"`, `toolchain: "0.0.28"`, `src: "src"`, `entry: "fleet.web.main"`. Server-rendered HTML. Root `../AGENTS.md` owns shared rules (minimal §3.1, honesty §3.3, git/preview §4); `../DESIGN.md` owns tokens, views and chart math (§6.4).

## 1. Constraints

1. **Deps:** prefer Blood builtin packages where recommended (`blood guide packages` / `blood map --sig`). Current deps: `http`, `html`, `ui.tokens`, `svg`, and first-party `bsqlite` (caps `Clock`, `Fs`, `Random`, `Stdio`) in `package.blood` (`toolchain: "0.0.28"`). Add a dep only when it clearly fits.
3. **CSP `style-src 'self'`:** no inline `style="..."` or `<style>` tags; bar widths only `.bw-p0`–`.bw-p100` (`bw_pct(p)`).
   - `http.HtmlBuf` refuses `<script>`/`<style>` tags, `on*`, `srcdoc`/`srcset` attrs, non-token attr names and bad URL schemes (`src`/`href`/`action`/`formaction` allow relative + `http:`/`https:`/`mailto:`).
   - **`HtmlBuf` does NOT refuse `style="..."` attributes** — our CSP and tests do. Never emit inline styles.
4. **Escaping & closing tags:** build HTML via `b.open`/`b.close`/`b.elem` (3 args: tag, attrs, text)/`b.void_elem`/`b.text`; `b.raw` only for literal `"<!doctype html>"`. Never `void_elem` on SVG tags, `<defs>`/`<pattern>`/`<linearGradient>`/`<stop>` or `<option>` (unclosed tags swallow siblings).
5. **Store, persistence & trends:** `FleetStore` has two layers — `InMemory` (`std.sync.Shared<Mutex<...>>`, tests/Pages export) and `Sqlite(path)` (live server, default `FLEET_DB_PATH=data/fleet.db`; `data/` + `*.db*` gitignored). `Sqlite` persists `StoreState` plus rolling 7-day issue episode tables (`issue_open`, `issue_events`, `kv_state`): an alert continuously open across observations counts once, closed alerts end the episode, events older than `ISSUE_WINDOW_MIN` (7 days) prune so quiet servers drop from Top repeat issue servers. `/reset` restores the seed state and clears episode tables. Never read/write `config/*.toml` or contact Nagios. Trends come from `Fleet` `*_history` buffers via `record_fleet_sample` on mutations — never fabricate `current + k` offsets. Page functions in `ui` stay pure `(fleet, alerts, filter, ...) -> http.SafeHtml` (no store calls, no `http.Request`).
6. **Minimal UI (`../AGENTS.md` §3.1):** `/design` = one specimen per distinct variant, accurate captions (MiniBars are solid crimson full opacity, not opacity ramp). No unrequested routes or filler cards.
7. **Do it the recommended Blood way — load `blood` skill first.** Before writing/editing `.blood` code or decoding a Blood diagnostic, load the `blood` skill (`id: blood`) and verify signatures/idioms via `blood map --sig` / `blood show --docs` / `blood guide <topic>` (`style`, `ownership`, `effects`, `traps`, `naming`) — never from memory. Follow `blood guide style`: `pub`/`priv` exports, no `let mut`, one statement per line, `@derive(Copy)` for copied records, typed errors via `fails`/`catch`, and `*tests.blood` in the same package.
   - **One helper, pure views, subtract first:** extend the one shared helper (`keep_url` / `filter_url` / `build_href`) instead of per-file duplicate wrappers; never post-process/splice rendered HTML strings; never pack lists into delimiter-encoded `str` fields (use typed `Vec<str>`). Views stay pure `HtmlBuf` over domain data. Delete unused helpers, params, prototype variants and CSS in the same change (`dead: none`, `0` lint warnings). Keep patches small and single-concern.
   - **Inner loop vs finish gate:** inner loop runs `blood test [-k <term>]` (exits `2` on 0 matches; already checks what tests reach — skip repeated `check`/`lint`); run `script/gate.sh full` once at finish, never two `blood` processes concurrently on one checkout. Dev prototype variants stay in an **isolated prototype surface/route** behind the canonical picker — never branch production page renderers on variant params (see `prototype` skill Hard Rules 1 & 4); delete prototype surface on winner promotion.
8. **Typed effects/capabilities, exhaustive matching & no-GC ownership:**
   - **Effects & capabilities (`needs` / `fails` / `provide`):** return type precedes `needs`/`fails` (`-> http.Response needs { std.sys.Fs, std.sys.Env }`, `fails { std.sys.IoError }`); wire capabilities via `layer` + `provide` at roots (`main`, tests: `provide { std.sys.Host, fleet.store.FleetStore.InMemory, fleet.web.FleetApp }`); non-`main` helpers using host services declare `needs` and do not self-wire `provide`. Keep `fleet.domain` functions and `fleet.ui` views **pure (no `needs`, no store calls, no `http.Request`)**. `main` returns `u8` exit code (never `std.os.exit`).
   - **Exhaustive matching & typed errors:** `match` is exhaustive — name every variant (`match move x { ... }` when consuming owned payloads, `if x is .Some(v)` or `let .Some(v) = x else { return }` for one case). Handle `fails` with `?` or typed `catch` naming variants (`E { .. }` / `|` joins) covering all failures or ending `_ => ?` (rethrow) / explicit value; never drop errors with `catch { _ => () }`/`""` (`SilentCatch`/`EmptyCatchSwallow`). No `as` — write `.to_u64()`. Prefer typed domain enums over bool/string mode flags (`Door.Open/Closed/Locked`, not `{ open: true, locked: true }`).
   - **No-GC ownership & clone ladder (zero hidden refcounts/CoW on `str`/`Vec`):** params borrow unless `mut`/`move`; views don't keep buffers alive. Apply clone ladder: **(1) borrow** (`v[i]`, `v.get_view(i)`, `v.view_of()`, `Map.get_view`), **(2) `move`** into single-owner sinks, **(3) `.clone()` / `.to_owned()` / `.to_vec()`** only when an owned copy is truly needed. Annotate slice locals `let tail: view str = s[a..b]` so they emit zero-alloc views (without `: view str` a slice can heap-allocate). Avoid silent-clone methods (`Vec.slice` allocates/clones items — use `v.view_of()[a..b]`; `Vec.get`/`Map.get` clone — use `get_view`/`v[i]`; `.filter()` clones kept items — use loop/`retain`). `.clone()` only at real ownership boundaries — never on literals or read-borrow args (`needless_clone` advice must stay 0); name locals `fl` never `fleet` (package root).

## 2. Domain Constants and Identifiers

- `main_tag(s)` = `tags[0]` else `"Untagged"`. `MAX_TAGS = 12`, `MAX_TAG_LEN = 24` code points (`char_count`, not byte `.len()`); server rejects, never truncates.
- Thresholds: `DISK_WARNING=85`, `DISK_CRITICAL=92`, `RESOURCE_WARNING=70`, `RESOURCE_CRITICAL=88`.
- Server `status` = `online`/`warning`/`offline` (`warning` labelled Degraded); service `status` = `running`/`stopped`/`paused`.
- `priority_name` = `P1 Critical` / `P2 Medium` / `P3 Low` / `P4 Unknown`; `resolve_priority` fallback `P4`.
- Icons: 21 SVGs in `static/icons/` at `/static/icons/{name}.svg` (`no-cache`, `safe_filename`). Allowlist `icon_names()` in `components.blood` is shared by `icon()`, tests and `site_gen` — update together. Render via `icon()` `<use>` (`currentColor`), never inline paths. `pin.svg` = **paper pushpin**.

## 3. Module Map

Namespaces: `src/domain/` → `fleet.domain`, `src/store/` → `fleet.store`, `src/ui/` → `fleet.ui`, `src/web/server.blood` → `fleet.web`, `src/web/web_tests.blood` → `fleet.web_tests`, `src/tools/theme_gen.blood` → `fleet.tools`, `src/tools/site_gen.blood` → `fleet.sitegen`.
Dependency graph is acyclic by namespace: `domain` ← `store`/`ui` ← `web`/`tools` (`fleet.ui` files share one namespace).

| File under `src/` | Role |
| --- | --- |
| `domain/model.blood` | Structs (`Server`, `Service`, `Disk`, `Alert`, `Fleet` + `*_history`), tag/priority rules, `main_tag`, thresholds, `build_alerts`, `compute_stats`, `format_*`, `comma_u64`, `plural_word`, `char_count`, `url_encode`, `safe_return` |
| `domain/sample.blood` | Seed fleet fixtures + explicit history series |
| `domain/worstcase.blood` | Dev-only `break-ui` fixtures (`dev_data_mode`, `dev_fleet`) — used only when env `FLEET_DEV_DATA_SWITCH=1` |
| `domain/query.blood` | `Filter` (incl. `sgroups: Vec<str>`, `page`, disk sort `dsort`/`ddir`, `data_mode` default `""`), CSV/filter/query/sort/facets/search, `filter_pairs`, `fleet_series`/`group_series_for`/`group_health_list`/`group_summaries`, `append_window`/`record_fleet_sample`/`trend_delta`, `top_repeat_from_alerts` |
| `store/store.blood` | `FleetStore` service + pure state transitions; `InMemory` layer (tests/Pages) and `Sqlite` layer (`bsqlite`, persists `StoreState` + 7-day issue episode rows; `record_issue_observation(now_min)` / `repeat_issue_servers(now_min, limit)`); calls `record_fleet_sample` on real mutations |
| `store/store_tests.blood` | SQLite layer tests (`TempDir`, reopen persistence, reset, 7-day prune/reset, dedupe) |
| `ui/components.blood` | `icon`/`icon_names`, `ink_defs`, `shape_icon`/`status_label`/`status_badge`, `pri_*`, `trend_badge`, `mini_bars`, `sparkline`/`area_chart`/`chart_points`, `empty_state`, `checkbox_group`/`select_dd` (popover; `All` clears `""`), `server_dd` (`<details>` checklist, `fq` keepers, `Narrow`, `Apply`+`Done` above list, ≤100 boxes) |
| `ui/sidebar.blood` | Focus Trace lockup, nav, `Group \| Priority \| Tags` switch, `<details>` buckets (Priority always shows `P1`–`P4` + open issue counts; Tags omits main group tags), footer |
| `ui/layout.blood` | `parse_filter`, `build_href`/`filter_url`/`return_url`/`sort_url`/`sticky_href`, `keep_inputs`, notices, `shell` (topbar, drawer toggle, theme menu, sidebar, chips, optional dev `data-switch` nav when `f.data_mode != ""`) |
| `ui/theme.blood` | `normalize_theme`, `ThemeSpec` palettes, `theme_extras`, `theme_css` generator |
| `ui/pages_overview.blood` | `overview_page` + `kpi_tile`, `group_health_strip`, Stacks (`fleet_state_breakdown_card`) + `issue_repeat_block` (Top repeat issue servers, 7-day episode window), `active_alerts_card`, `page_head`, `chart_card` |
| `ui/pages_groups.blood` | `groups_page` (`/groups`) |
| `ui/pages_browse.blood` | `servers_page`/`services_page`/`disks_page`, filter form, toolbar, tables, `sort_th`, 100-row pagination (`pagination_bar`, `Skip to pagination` when paged) |
| `ui/pages_detail.blood` | `server_detail_page`, `tag_editor_card`, `alerts_page` (`status` = severity), `alert_banner`, `search_page`, `not_found_page` |
| `ui/pages_design.blood` | `design_system_page` (`/design`, specimen buttons `type="button"`) |
| `web/server.blood` | `FleetApp` routes, `with_security`, `safe_filename`, `redirect_with`, env-gated dev fixture swap (`FLEET_DEV_DATA_SWITCH=1` sets `f.data_mode` and replaces `fleet` before `build_alerts`; default off ignores `?data=`), `main` wiring `FleetStore.Sqlite(FLEET_DB_PATH ?? "data/fleet.db")`, records Overview issue observation + repeat rows |
| `web/web_tests.blood` | HTTP integration tests (socket-free `http.TestReq` + `http.call_req` via `get`/`post_form` in `provide` blocks) |
| `domain/model_tests.blood`, `ui/*_tests.blood` | Unit tests: domain rules, theme WCAG/drift, icon SVG raster (`svg.render`) |
| `tools/theme_gen.blood` | Writes `static/themes/<id>.css` |
| `tools/site_gen.blood` | Static Pages exporter into `SITE_OUT_DIR` (default `../docs`); relative URLs, safe GET forms, CSP meta, copies `static/` + `icon_names()` SVGs. `./build-site.sh` cleans and builds `../docs` (tracked on `main`, served by GitHub Pages `main` `/docs`) |

**Dev fixture switch (`break-ui`):** run server with `FLEET_DEV_DATA_SWITCH=1` to show bottom-center `Demo data / Worst case / Empty / One / 1,000 rows` links (`?data=demo|worst|empty|one|many`, persisted via `filter_pairs` `data` param, `"demo"` omitted from URLs). Only Demo data is mutable and shows `Tick`; worst/one/many/empty are static fixtures with self-consistent histories. Without env var, toggle is never rendered and `?data=` is ignored (Pages export runs without it). Keep fixtures for regression tests after fixes.

## 4. Blood Idioms (per `blood guide style/ownership/effects/traps`)

- **Names/vis:** local `fl` (never `fleet`); `pub` exports, `priv` helpers/fields.
- **Bindings/ownership:** `let` only (no `let mut`); params borrow by default (`mut`/`move`). Clone when returning owned from borrowed or storing borrowed index/loop value.
- **Values:** `"$x ${e}"` (`$$` literal), no `+` strings, `.to_u64()` not `as`, no `?:`/`'str'`/`/* */`; parenthesize `(a ?? b) == c`.
- **Collections:** borrow first (`v[i]`/`get_view`/`view_of`), `move` into sink, `.clone()` only at ownership boundary; inline closures only.
- **Forms:** `http.Form.get_cloned(...)`; repeated names via `join_repeated`.

## 5. Commands and Gate (inside `prototype/`)

Reusable repo scripts: `script/gate.sh [quick|full]`, `script/preview.sh` (restart `8080` clean Sample), `node script/verify_preview.mjs [baseUrl]` (Chrome math/layout/CSP checks). Prefer running them over retyping inline commands.

```sh
export PATH="$HOME/.blood/bin:$PATH"
blood check
blood test                                  # full suite; inner loop: blood test -k <term> (must match >=1 test)
blood lint src/domain/*.blood src/store/*.blood src/ui/*.blood src/web/*.blood src/tools/*.blood
blood lint --dead --entry fleet.web.main --entry fleet.tools.main --entry fleet.sitegen.main \
  src/domain/*.blood src/store/*.blood src/ui/*.blood src/web/*.blood src/tools/*.blood
blood build fleet.web.main -o ./fleet
blood run fleet.tools.main && chmod 644 static/themes/*.css   # only after theme.blood edits
```

- `blood lint` needs explicit project paths (bare lints deps). Gate: **0 warnings**, **`dead: none`**.
- Binary output = **`./fleet`** (gitignored `/fleet`, `prototype/fleet`); package name, `fleet.*` namespaces and `./fleet` binary all use `fleet`. Never hand-edit generated `static/themes/*.css` (byte drift test).
- Navigation: `blood map 'fleet*' --sig`, `blood show <sym> --sig --callers`.

## 6. Preview and Verification

- Run: `./run.sh` or `PORT=8080 FLEET_STATIC_DIR="$PWD/static" ./fleet` (`127.0.0.1`).
- **Restart `8080` safely:** PID from `ss -ltnp` → `kill` → wait until `ss -ltn` shows port closed → start `PORT=8080 FLEET_STATIC_DIR="$PWD/static" FLEET_DEV_DATA_SWITCH=1 nohup ./fleet > /tmp/opencode/fleet-preview.log 2>&1 < /dev/null &` (dev toggle available locally, default `Demo data`; SQLite store at `data/fleet.db`) → `curl` smoke check → POST `/reset` (`return=/overview`) if store mutated → hard-reload browser (`ignoreCache: true`). Keep `8080` on `main` in clean Sample data.
- **DOM/usability checks:** `0` `<script>`/`[style]`/`on*`; `<use>` icons `200`; security headers; `scrollWidth <= clientWidth` at `1440`/`390`/`320`; popovers in viewport + Escape close; form values via `form.elements`. Clean up test Chrome/profiles/ports (`ss -ltn`). No commit/push or `docs/` rebuild for publish unless asked.
