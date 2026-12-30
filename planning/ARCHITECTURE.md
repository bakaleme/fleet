# ARCHITECTURE.md — System and Nagios 4.4.6 Target Architecture

> **Target spec — not implemented in `prototype/`.** Prototype uses in-memory sample data and never contacts Nagios or reads `config/` (`../AGENTS.md` §0). §7 contracts verified against Nagios 4.4.6 source (`cgi/statusjson.c`, `cgi/jsonutils.c`, `cgi/status.c`, `include/statusdata.h`, `include/cgiutils.h`).

Canonical for policy schemas, precedence, tag limits, thresholds, overrides/hot reload, scope gate, Nagios contracts, health/perfdata, target alerts/routes/security/ops and acceptance tests. Link here; do not copy.

## 1. Policy Planes

Target Fleet is a **read-only overlay on Nagios Core 4.4.6 for selected servers only**: HTTPS `GET` with CA verification to Nagios, never command CGIs or config writes.

| Plane | File | Location | Written by | Content |
| --- | --- | --- | --- | --- |
| Curated scope | `server-groups.toml` | `config/` | Humans / Git only | Groups, selectors, selected scope |
| Curated policy | `priority-tags.toml` | `config/` | Humans / Git only | Priority/tag rules, thresholds, `[ui]` mode |
| Runtime overrides | `local-overrides.toml` | `state.data_dir` (`0700`) | App only | Priority/tag overrides, disk-low timers |

Why `TOML`: typed tables, comments, clean Git diffs, no implicit type coercion. **App never writes/reformats/reorders `config/*.toml`**, even on reset.

## 2. Flow and Components

```text
Nagios CGIs ─GET─► Fetcher ─► Validator ─► Scope Gate ─► Normalizer ─► Alert Engine
Curated TOML pair ─► Policy Loader (atomic pair validation) ─► Policy Store ─┤
local-overrides.toml ─► Override Store (locked atomic writes) ───────────────┤
Snapshot Store (immutable swap) + History Sampler (bounded ring buffers) → in-memory readers
```

| Component | Hard rule (responsibility in brief) |
| --- | --- |
| Policy Loader | Cross-validate both TOML files; invalid pair never replaces last good policy |
| Upstream Fetcher | Bounded HTTP `GET`; single-flight cycles and max in-flight cap |
| Response Validator | Full pipeline §7.2 — HTTP `200` alone ≠ success (HTML login trap) |
| Scope Gate | Compute `selected_set` (§3); only selected records normalize (§6) |
| Normalizer / Alert Engine | Never invent telemetry; stable finding IDs and deterministic sort (§8–§9) |
| History Sampler | Real snapshot samples into bounded ring buffers; no backfill; 0 extra requests |
| Snapshot / Override Stores | Readers see one immutable snapshot; corrupt runtime files recover from `.bak` |

## 3. `server-groups.toml` Schema and Scope

Example: [`config/server-groups.toml`](../config/server-groups.toml). Place standalone `[table]` sections **above** first `[[group]]` (or keys attach to last group).

| Key | Type (default) | Rule |
| --- | --- | --- |
| `version` | int (`1`) | Must be `1` |
| `[scope].max_selected_hosts` | int ≥1 (`200`) | Selection ceiling — exceeding fails validation |
| `[scope].excluded_hosts` / `excluded_patterns` | string[] (`[]`) | Global exact / anchored-regex exclusions (beat all groups) |
| `[validation].strict_overlap` | bool (`false`) | `true`: multi-group match fails; `false`: lowest `order` wins + warning |
| `[validation].fail_on_missing_explicit_hosts` | bool (`false`) | `true`: missing explicit `hosts` fails; `false`: warning |
| `[[group]].name` | slug | Unique `^[a-z0-9][a-z0-9-]*$` |
| `[[group]].label` / `description` | string / string (opt) | Display name / text |
| `[[group]].enabled` | bool (`true`) | `false` selects nothing |
| `[[group]].order` | positive int | Unique; lowest wins overlap (`primary_group`) |
| `[[group]].hosts` / `host_groups` / `name_patterns` | string[] (`[]`) | Positive selectors: exact hosts / Nagios host groups / regexes |
| `[[group]].exclude_hosts` / `exclude_patterns` | string[] (`[]`) | Group-level negative selectors |

**Resolution:** patterns are **anchored full-string regexes** (case-sensitive unless `(?i)`; invalid fails). Host `H` matches enabled `G` iff ≥1 positive selector matches and no group exclusion matches; then apply global `scope` exclusions. `primary_group` = lowest `order` match; `selected_set` = inventory hosts in ≥1 enabled group after exclusions, capped by `max_selected_hosts` (missing explicit `hosts` warn unless flag above).

## 4. `priority-tags.toml` Schema, Precedence and Tags

Example: [`config/priority-tags.toml`](../config/priority-tags.toml).

### 4.1 Schema

| Key | Type (default) | Rule |
| --- | --- | --- |
| `version` | int (`1`) | Must be `1` |
| `[defaults].priority` | `P1`–`P4` (`P4`) | Fallback priority (`P4` = Unknown) |
| `[defaults].disk_warning_pct` / `disk_critical_pct` | int `1..98` (`85`) / `2..99` (`92`) | Default integer-% disk thresholds (`warning < critical`) |
| `[ui].mode` | `local_override` or `policy_only` (`local_override`) | `local_override`: UI edits persist and beat policy. `policy_only`: read-only UI, overrides ignored on disk (kept) |
| `[ui].show_provenance` | bool (`true`) | Source labels (`manual`/`rule`/`group`/`default`) |
| `[tag_aliases]` `"<hg>" = "<tag>"` | map (`{}`) | Rename imported Nagios host groups to tags (valid per §4.4) |
| `[[group_policy]].group` | slug | Exists in `server-groups.toml`; unique per file |
| `[[group_policy]].priority` / `service_priority` / `disk_priority` | `P1`–`P4` (opt) | Baseline for `primary_group` servers / services / disks |
| `[[group_policy]].tags` / `import_host_groups` | string[] (`[]`) / bool (`false`) | Base tags / import host groups as tags via `tag_aliases` |
| `[[server_rule]].pattern` / `hosts` / `groups` | opt selectors | All present non-empty selectors match (`pattern` on host, `groups` on `primary_group`); ≥1 required |
| `[[server_rule]].priority` | `P1`–`P4` (opt) | Rule priority |
| `[[server_rule]].add_tags` / `remove_tags` | string[] (`[]`) | Applied from all matching rules |
| `[[service_rule]]` | `pattern` (req), `groups` (`[]`), `priority` (req `P1`–`P4`) | `pattern` on `description`; `groups` must exist; first match wins |
| `[[disk_rule]]` | `pattern` (req), `groups` (`[]`), `priority` (req `P1`–`P4`) | `pattern` on drive letter (`C`) / volume key; `groups` must exist |
| `[[disk_rule]].warning_pct` / `critical_pct` | int (opt, **both or neither**) | First rule declaring both overrides; `0 < warning < critical < 100` |

### 4.2 Rule Ordering

Arrays evaluate top-to-bottom: `service_rule`/`disk_rule` first match wins; `server_rule` first `priority` match wins priority while tags combine across all matches (§4.4). File order: `[table]` sections → `[[group_policy]]`/`[[server_rule]]` adjacent → `[[service_rule]]` → `[[disk_rule]]`.

### 4.3 Priority Precedence (Canonical)

First non-empty wins (manual override column applies **only** in `local_override`; in `policy_only` overrides are ignored on disk, controls read-only, POSTs change zero state):

| Target | 1. Override tuple | 2. Rule | 3. Baseline (`primary_group`) | 4. Default |
| --- | --- | --- | --- | --- |
| Server | `priority_override` `(server, host)` | `server_rule` | `group_policy.priority` | `[defaults].priority` (`P4`) |
| Service | `(service, host, service)` | `service_rule` | `service_priority` | same |
| Disk | `(disk, host, volume)` | `disk_rule` | `disk_priority` | same |

### 4.4 Tag Pipeline and Limits (servers only)

Per server: 1) base `group_policy.tags` + (`import_host_groups` → host groups via `tag_aliases`); 2) all matching `remove_tags` (case-insensitive); 3) all matching `add_tags` (case-insensitive dedup, existing casing wins); 4) in `local_override`, `tag_override.remove` then `add` (`add`/`remove` kept disjoint).

**Limits (TOML = POST):** collapse whitespace, strip controls; non-empty; **≤24 characters** (reject, never truncate); **≤12 tags** (TOML fails validation; UI `tag_limit`); case-insensitive matching.

### 4.5 Cross-File Validation

Require `version == 1`; **reject unknown keys** in every table (catches misplaced sections); unique group names/`order`; valid unique `group_policy.group` and rule `groups` refs; valid priorities, `ui.mode`, thresholds, regexes, tags; scope checks pass (`max_selected_hosts`, `strict_overlap`, `fail_on_missing_explicit_hosts`).

## 5. `local-overrides.toml` and Hot Reload

### 5.1 Schema (record arrays only, never host-derived dotted keys)

| Key | Type / rule |
| --- | --- |
| `version` (`1`), `updated_at_epoch` | ints (schema version; last write epoch s) |
| `[[priority_override]]` | `kind` (`server`/`service`/`disk`), `host`, `service`, `volume` (non-empty `service` only for service, `volume` only for disk; tuple `(kind, host, service, volume)` unique), `priority` (`P1`–`P4`) |
| `[[tag_override]]` | `host` (unique per host), `add` / `remove` (disjoint string[]) |
| `[[disk_low_timer]]` | `host`, `volume` (unique pair), `since_epoch` (int epoch s first in warning/critical) |

**Persistence:** single write lock around read-modify-write; temp file → fsync → atomic rename; `.bak` backup; `0600` files in `0700` dir. Corrupt main file on startup moved aside with timestamp, recovered from `.bak`.

### 5.2 Hot Reload

- **Triggers:** mtime/size check per `policy.watch_interval` (`15s`), CSRF `POST /admin/config/reload`, offline `validate` CLI (non-zero exit; CI `strict_overlap`). Validate pair together (§4.5).
- **Success:** atomic swap, re-apply priority/tags/alerts to cached snapshot (0 extra Nagios calls), keep overrides; log `scope_changed`; drop out-of-scope disk timers (keep overrides).
- **Failure:** keep last good policy; `/readyz` stays `200` if snapshot valid; non-blocking banner `Policy reload failed — using policy from HH:MM:SS` → `/scope`; log file/line; `policy_reload_total{result="failed"}`.

## 6. Scope Gate, Snapshots and Freshness

1. **Cold start:** fetch `objectjson.cgi` inventory before first status sync (needed for `host_groups`/`import_host_groups`/`address`). On failure with no prior snapshot, use `hosts`/`name_patterns` and flag `host-group selectors temporarily unresolved`.
2. **Boundary gate:** keep hosts with `name ∈ selected_set` (§3); walk `data.servicelist` **only for outer keys in `selected_set`** and verify inner `host_name` matches; discard other services before building objects. Out-of-scope items never reach storage, snapshots, counts, alerts, search or JSON.
3. **Scope gauges (never alert inputs):** `nagios_total_hosts_seen`, `selected_hosts`, `out_of_scope_hosts_excluded`, `out_of_scope_services_dropped`.
4. **Scope removal ≠ outage:** drop records/findings, log `scope_changed` (added/removed), emit **no** offline alert; keep dormant overrides.
5. **Limits:** single-flight; `poll.max_in_flight` (`2`); connect `3s`/total `15s` timeouts; body cap `32 MiB`; no cross-origin redirects. Retry ≤`2`/cycle only on timeout/reset/`502`/`503`/`504` (`0.5s`, `1.5s` + jitter); never retry `400`/`401`/`403`/option errors in-cycle; after 3 failed cycles → `max(status_interval, 60s)`. `program_start` mismatch mid-cycle → discard and retry once.
6. **Publish:** candidate → scope gate → policy → alerts → sanity gate (**reject unexpected drop to `0` hosts** unless all groups `enabled=false` → `All server groups disabled`) → atomic pointer swap under lock. One snapshot per request.
7. **Freshness:** `last_successful_sync`; failure keeps last good, `stale` when `now - last_successful_sync > poll.stale_after` (`120s`); check `result.last_data_update` for stalled data.

## 7. Nagios 4.4.6 Verified Contracts

`{base}` = CGI base (e.g. `https://nagios.example.internal/nagios/cgi-bin`); `GET` only.

### 7.1 `statusjson.cgi` Queries

One `query` per call; always `formatoptions=enumerate` and `details=true` on lists.

| `query` | Params | `data` shape |
| --- | --- | --- |
| `programstatus` | — | `programstatus` object |
| `hostlist` | `details=true` | `hostlist`: map `host_name → object` (without `details`, scalars) |
| `servicelist` | `details=true` (opt `hostname`) | `servicelist`: **two-level** `host_name → description → object` |
| `host` / `service` | `hostname` / `hostname` + **`servicedescription`** | `data.host` / `data.service` object |
| `hostcount` / `servicecount` | opt filters | count summaries (compare to `selected_set` only if upstream filter matches it) |

Never use `servicename` or `query=services`; `count` must be int `> 0` (`count=0` errors — omit `start`/`count` for all); never send `hoststatus`/`servicestatus` filters on syncs (drops states/recoveries); `hostgroup` filter for bandwidth only (local gate authoritative).

### 7.2 Envelope, Validation and Enums

Top keys `format_version`, `result`, `data`. `result`: `query_time`, `cgi`, `user` (opt), `query`, `query_status` (**maturity** `"released"` normal — never test `== "ok"`), `program_start`, `last_data_update` (opt), `type_code` (**`0` = success**), `type_text` (`"Success"`), `message`.

**`type_code`:** `0` accept; `1` (memory) / `2` (status unreadable) fail cycle keep last good (`1` may retry once); `3`/`4`/`5` option errors → query bug, no retry in-cycle; `6` invalid value → single lookup absent / list sync fail; `7` ignored option → verify `data` key first.

**Validator order:** 1) HTTP `200` (no cross-origin redirects); 2) `Content-Type` not `text/html` (HTML login → `AuthRequired`); 3) body ≤ `max_response_bytes` valid JSON; 4) `result.type_code == 0` and `type_text == "Success"`; 5) expected `data` member and shape (help metadata fails shape check).

`enumerate` strings vs default numeric bitmask (accept string or number case-insensitively):

| Normalized | Host | Service |
| --- | --- | --- |
| `up`/`ok` | `"up"`/`2` | `"ok"`/`2` |
| `down`/`warning` | `"down"`/`4` | `"warning"`/`4` |
| `unreachable`/`unknown` | `"unreachable"`/`8` | `"unknown"`/`8` |
| `critical` | — | `"critical"`/**`16`** (bitmask, not exit code `2`) |
| `pending` | `"pending"`/`1` | `"pending"`/`1` |

- Other `enumerate`: `state_type` `hard`/`soft`; `check_type` `active`/`passive`; `acknowledgement_type` `none`/`normal`/`sticky`. Booleans JSON bool; timestamps epoch s (never `dateformat`).
- **Host fields:** name key **`name`** (not `host_name`); no `address`/`alias`/`hostgroups` (use `objectjson`). Fields: `name, status, state_type, plugin_output, long_plugin_output, perf_data, current_attempt, max_attempts, last_check, next_check, last_update, has_been_checked, should_be_scheduled, check_type, checks_enabled, accept_passive_checks, notifications_enabled, problem_has_been_acknowledged, acknowledgement_type, is_flapping, percent_state_change, latency, execution_time, scheduled_downtime_depth, last_state_change`.
- **Service fields:** `host_name`, `description` plus corresponding service fields (`status`…`last_state_change`, `latency`, `execution_time`).

### 7.3 `programstatus`

Fields: `version` (`"4.4.6"`), `nagios_pid`, `daemon_mode`, `program_start`, `last_log_rotation`; switches **`enable_notifications`**, **`execute_service_checks`**, **`execute_host_checks`**, `accept_passive_service_checks`, `accept_passive_host_checks`, `enable_event_handlers` (never invent `active_checks_enabled`); optional `service_checks`, `host_checks`, `buffer_usage`.

Bulk status cycle = **3 `GET`s total** regardless of host count:
```text
GET {base}/statusjson.cgi?query=programstatus&formatoptions=enumerate
GET {base}/statusjson.cgi?query=hostlist&details=true&formatoptions=enumerate
GET {base}/statusjson.cgi?query=servicelist&details=true&formatoptions=enumerate
```

### 7.4 `status.cgi`

- Params: `host` (`all`/name), `style` (`overview` default = matrix; `detail`=`1`, `hostdetail`=`4`), `hoststatustypes` (`15` all), `servicestatustypes` (`31` all), `hostprops`/`serviceprops` (**`0` = Any**).
- Bits: downtime `1`/no `2`, ack `4`/unack `8`, disabled `16`/enabled `32`, flapping `1024`, hard `262144`, soft `524288`. **Never `props=42`** (hides ACK/MAINT/disabled).
- Deep links (no credentials):
  - `{base}/status.cgi?host=<encoded>&style=hostdetail&hostprops=0`
  - `{base}/status.cgi?host=<encoded>&style=detail&hoststatustypes=15&servicestatustypes=31&hostprops=0&serviceprops=0`
- HTML fallback (`enable_html_fallback = false` default): only after JSON failure if explicitly enabled; require filter `Any`, map headers, read states only, capacities unknown, apply scope gate.

### 7.5 `objectjson.cgi`

Every `poll.inventory_interval` (`300s`) and before first state sync:
```text
GET {base}/objectjson.cgi?query=hostlist&details=true
GET {base}/objectjson.cgi?query=hostgrouplist&details=true
GET {base}/objectjson.cgi?query=servicelist&details=true
```
Same `type_code == 0` check. Gives `address`, `alias`, `hostgroups`, `notes`/custom vars, `check_command`, `check_interval`, `freshness_threshold`, `max_check_attempts`. Needs `authorized_for_configuration_information` (read visibility, not edit); verify Phase 0.

## 8. Health, Staleness and Perfdata

### 8.1 Server `health` (exact order)

Keep raw `nagios_state` (`up`/`down`/`unreachable`/`pending`) on detail; derive:
1. `pending` if `pending` or `has_been_checked == false`.
2. `offline` if `down`/`unreachable` + `hard` (even ACK'd — label `Offline · ACK`).
3. `degraded` if `down`/`unreachable` SOFT, `is_flapping`, `checks_enabled == false`, or ≥1 unacked non-downtime non-stale HARD service `warning`/`critical`/`unknown`.
4. `online` otherwise.

### 8.2 Staleness

- Snapshot: `now - last_successful_sync > poll.stale_after`.
- Check: active when `now - last_check > max(3 × check_interval, 180s)`; passive uses `freshness_threshold` (>0) else `900s` (never apply active interval to passive).
- Stale UI: `STALE` badge, dimmed `—`/`Last known` values, never live bars.

### 8.3 Mapping

- **Services are checks** (`ok`/`warning`/`critical`/`unknown`/`pending`); never fake `Automatic`/`Manual`. `stopped_hint` only on matching output pattern with state ≠ `ok`.
- **CPU/RAM/uptime:** from configured `mapping` service checks only (`check_command`/description match; `%`/numeric perfdata labels first, then output patterns); missing → null `—`.
- **Disks:** match `check_command` disk prefixes (e.g. `check_disk`) or description patterns, exclude I/O checks (`Disk Queue`/`Latency`/`IOPS`). `volume_key` from perfdata label (`'C:'`→`C`) → output → description; `label` after letter or generic. Dedup per `(host_name, volume_key)` preferring full capacity + newest `last_check`; all stay in Services table.

### 8.4 Perfdata and Thresholds

- Format `'label'=value[UOM][;warn[;crit[;min[;max]]]]`, `''`→`'`, split `;`, non-negative values.
- UOM (case-insensitive): `B` ×1; `kB`/`KB`/`KiB` ×1,024; `MB`/`MiB` ×1,048,576; `GB`/`GiB` ×1,073,741,824; `TB`/`TiB` ×1,099,511,627,776. Unknown UOM → unknown capacity (`—`); ratio unit-invariant with shared units.
- Byte patterns (first complete valid set, validate `0 ≤ used/free ≤ total`): 1) `used=value`, `total=max` (`>0`), `free=total-used`; 2) `free`+`total`/`size` → `used=total-free`; 3) `used`+`free` → `total=used+free`; 4) else `usage_pct = null` (never back-solve bytes from rounded text %; `free` may still show with `—` total/%).
- **Integer % canonical:** `usage_pct = min(100, floor(used * 100 / total + 0.5))`; classify **that integer** against effective thresholds (first `disk_rule` declaring both → defaults `85`/`92`): `>= critical` `critical`, `>= warning` `warning`, `< warning` `healthy`, null `unknown`. Displayed int and level always match.

## 9. Target Alerts, Scopes and Sorting

Severity (`critical`/`warning`/`info`) ≠ Priority (`P1`–`P4` §4.3) — never derive severity from priority.

| Kind | Trigger | Severity | Default `unhandled`? |
| --- | --- | --- | --- |
| `server-offline` | Host `down`/`unreachable` HARD (`SOFT` if `include_soft`) | `critical` (`SOFT` `warning`) | If not ACK/MAINT |
| `service-problem` | HARD `critical`/`warning`/`unknown` or `stopped_hint` | `critical` for critical else `warning` | If not ACK/MAINT and not suppressed |
| `disk-low` | Disk `warning`/`critical` | Matches level | If host reachable, fresh, not ACK/MAINT, not suppressed |
| `check-stale` | Stale check on reachable host | `info` (`warning` critical service stale, configurable) | No — `hygiene` scope |

- **Scopes:** `unhandled` excludes ACK, MAINT (`downtime_depth>0`), `SOFT` (unless `include_soft`); always offer tabs `All`/`Acknowledged`/`Maintenance`/`SOFT retries`/`Monitoring hygiene` and table markers. `alerts.include_soft`/`include_ack`/`include_maintenance` (`false`) govern headline counts, mirrored by tabs.
- **Storm suppression:** on HARD down/unreachable host, child service/disk findings get `suppressed_by_host_outage = true` — omitted from default lists, summarized on host finding (`N services affected`), listed on detail with note, visible via `/alerts?show_suppressed=1`.
- **IDs/durations:** `server-offline:<host>`, `service-problem:<host>|<description>`, `disk-low:<host>|<volume_key>`, `check-stale:<host>[|<description>]` (priority edits in place). State duration from `last_state_change` + `first_seen`; `disk-low` from persisted `disk_low_timer.since_epoch` (cleared on leaving level/scope).
- **Sort:** 1) priority `P1<P2<P3<P4`; 2) severity `critical<warning<info` (or health rank: services `CRITICAL→WARNING→UNKNOWN→PENDING→OK`, servers `offline→degraded→pending→online`, disks `critical→warning→unknown→healthy`); 3) alerts age desc, disks `usage_pct` desc, servers/services name asc; 4) canonical key asc tie-break.

## 10. Target Web, Security and Operations

### 10.1 Routes

| Method | Path | Purpose / params |
| --- | --- | --- |
| GET | `/`, `/overview`, `/groups`, `/design` | Overview (`../DESIGN.md` §4, `group` rail mode `group`/`priority`/`tag`), groups, reference |
| GET | `/servers`, `/services`, `/disks` | Browse pages (`q`, `status`, `priority`, `sgroup`, `tag`, `server`, `level`, `sort`, `dir`, `page`) |
| GET | `/servers/{host_id}` | Detail (missing → HTTP `404` styled page) |
| GET | `/alerts`, `/search` | Alerts (`q`, `priority`, `severity`, `kind`, `scope`, `show_suppressed`), scope search (`q`) |
| GET | `/scope` | Scope & Policy page (§10.2) |
| POST | `/priorities/set` | `action=set`/`clear`, CSRF; `policy_only` → `notice=policy_only` no-op |
| POST | `/tags/add`, `/tags/remove`, `/admin/config/reload` | CSRF; `policy_only` tag POSTs no-op with notice |
| GET | `/api/summary`, `/api/servers`, `/api/search` | JSON from same query/scope engine (`/api/summary` has scope/policy fields) |
| GET | `/healthz`, `/readyz`, `/metrics` | Liveness (`200` serving), readiness (`200` valid snapshot else `503`), metrics |

`/reset-demo` only in demo mode (never touches `config/*.toml`). Prototype `status=warning` (degraded sample string) must map to target canonical `health` (`§8.1`) consistently.

**POST rules:** CSRF + same-origin on every POST → `303` to `safe_return`-validated `return` (reject `//`, `\`, control chars; validate fallback; strip old `notice`; correct `?`/`&`; keep fragment).

### 10.2 `/scope` and 10.3 Security

- **`/scope`:** file last-applied vs modified times, reload status, `ui.mode`, override counts, group table (label, enabled, order, member count + links), overlaps, missing explicit hosts, out-of-scope count + expandable host list.
- **Upstream/browser security:** CA verify (`ca_file`, never `verify=false`); secret in env or `0600` file (never URL/args/logs); least-privilege read-only Nagios account. Bind `127.0.0.1` default (external via TLS+auth proxy). CSRF token + `Origin`/`Sec-Fetch-Site` check; cookies `HttpOnly`/`SameSite=Lax` (`Strict` ok)/`Secure` on HTTPS; POST body cap `16 KiB`.
- **Headers on every response (including `4xx`/`5xx`):** escape `& < > " '`, percent-encode URLs; send
  `Content-Security-Policy: default-src 'self'; script-src 'none'; style-src 'self'; font-src 'self'; img-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY` (`Cache-Control: no-store` on HTML/JSON).
- **Static allowlist:** `styles.css`, `favicon.svg`, `themes/[a-z0-9-]+\.css`, `icons/[A-Za-z0-9_.-]+\.svg`, `fonts/[A-Za-z0-9_-]+\.woff2`. Reject `..`, encoded separators, backslash, NUL, length >80 (`400`/`404`). Never leak server paths.

### 10.4 Settings and Observability

Env/startup config: `nagios.base_url`, `nagios.auth_method` (`basic_auth`/`proxy_headers`), secret ref, `nagios.ca_file`, `policy.dir`, `policy.watch_interval` (`15s`), `state.data_dir`, `poll.status_interval` (`30s` ±10% jitter), `poll.inventory_interval` (`300s`), `poll.stale_after` (`120s`), `poll.max_in_flight` (`2`), `poll.max_retries` (`2`), `alerts.include_soft`/`include_ack`/`include_maintenance` (`false`), `enable_html_fallback` (`false`), `mapping` patterns (disk/CPU/RAM/uptime, `stopped_hint`).

- **Metrics:** `ingest_cycles_total{result}`, `last_successful_ingest_timestamp_seconds`, `upstream_requests_total{endpoint,result}`, `nagios_total_hosts_seen`, `selected_hosts`, `out_of_scope_hosts_excluded`, `snapshot_services`, `snapshot_disk_volumes`, `active_alerts{priority,severity}`, `policy_reload_total{result}`, `policy_last_successful_reload_timestamp_seconds`, `policy_active_local_overrides`, `policy_scope_warnings`.
- **Logs/meta-monitoring:** structured rate-limited logs (`policy_loaded`/`policy_reload_failed`, `scope_changed`, ingest/recovery, auth transitions, override changes; never secrets/cookies/CSRF tokens). Nagios checks `/healthz`/`/readyz` and `last_successful_ingest_timestamp_seconds` age (`>300s` WARN, `>900s` CRIT) + policy reload.
- **Lifecycle:** supervised backoff restart; ≤5s graceful drain + atomic flush; verify port closed by socket check. Back up `state.data_dir` (`local-overrides.toml`, `history.state`); curated TOML in Git.

## 11. Rollout and Acceptance Tests

### Rollout

1. **Phase 0 (read-only):** verify TLS/auth + `programstatus.version == "4.4.6"` and `type_code == 0`; `objectjson` returns `hostgroups`/`address`; calibrate `mapping` from real `perf_data`; offline `validate` (CI `strict_overlap=true`).
2. **Phase 1 (shadow 24–48h):** unselected hosts absent everywhere; spot-check `status.cgi` and disk letters/capacities; bad TOML keeps last good policy and `/readyz` `200`.
3. **Phase 2 (pilot):** one team tunes policy; choose `policy_only` or `local_override`; test restart persistence and reloads.
4. **Phase 3 (GA):** TLS+auth proxy, backups, meta-monitoring. Rollback = revert Fleet only.

### Offline Acceptance Tests (unit/integration tests on fixtures, never live Nagios)

- **TOML:** examples pass; unknown keys, dup `order`/`group`, bad refs/priorities/thresholds/regex rejected; `strict_overlap`, `max_selected_hosts`, §4.3/§4.4 tested in both `ui.mode`.
- **Scope:** 100 hosts / 10 selected → only 10 anywhere (`out_of_scope_hosts_excluded = 90`); excluding 1 → `scope_changed`, 0 offline alerts.
- **Nagios contracts:** `type_code` 0–7, `query_status="released"` accepted with `type_code=0`, service critical `16` (not `2`), two-level `servicelist`, no `count=0`, `program_start` mismatch dropped, HTTP `200` login HTML → `AuthRequired`, `props=0` (never `42`).
- **Perfdata/alerts:** UOMs, `''` labels, boundaries `84/85/91/92`, ACK/MAINT/SOFT scopes, storm suppression (40 service fails on down host → 1 host finding).
- **Security/UI regression tests:** XSS escaped, CSRF-less POST `403` no change, open redirects rejected, `policy_only` POST no-op, traversal blocked, CSP+headers on all responses, `scrollWidth <= clientWidth` at `390/768/1024/1280/1440/1600px`, clean shutdown closes port (socket check).
