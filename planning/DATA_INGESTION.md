# DATA_INGESTION.md — Real Data for 600+ Windows Servers on 1 Server

Read only when designing real data collection (`ARCHITECTURE.md` in this folder owns canonical Nagios/TOML rules). `prototype/` today is sample-only.

## 1. Side-Effect Levels

1. **Zero endpoint contact (no packets to Windows servers):** only reading an existing collector (Nagios/API) or **hypervisor**.
2. **Agentless (WinRM):** no installed software/config changes — **but** creates Windows logon events, DC auth traffic and temp session processes. Zero footprint is physically impossible for remote OS queries.
3. **Push (WEF/existing agents):** no polling from dashboard; needs pre-existing agents/subscriptions or config changes.

**Rule:** if any monitoring system already polls the fleet, read its API over `GET` — never build a second poller. Only if none exists, use **WinRM over `HTTPS` (`TCP 5986`)** with bounded concurrency, session reuse, one batched query per host, canary rollout and auth circuit breakers.

## 2. Options Compared (All Run on 1 Server)

| Option | Agent/config on Windows? | Endpoint ports | Endpoint side effects | Data visible | Freshness |
| --- | --- | --- | --- | --- | --- |
| **A1. Nagios CGIs** (`GET` only) | None | Zero to endpoints | None | Full Nagios states, HARD/SOFT, ACK, flags, perfdata | Check intervals (1–5m); poll ~30s |
| **A2. Existing API** | None | Zero | None | API-exposed states/metrics | Source intervals + rate limits |
| **A3. Hypervisor API** | None | Zero to guests | None | VM power/CPU/RAM/datastore — **no** guest services or free disk | 20–60s batch |
| **B. Agentless WinRM CIM/HTTPS** | None (built-in) | `TCP 5986` only | Low: logons, DC auth, temp procs, small CPU spike | Reachability, CPU/RAM, fixed disk size/free, service states, uptime | ~**60s** at 600 hosts |
| **C. SNMPv3** (pre-enabled only) | Only if pre-enabled | UDP `161` | Very low | Basic storage/CPU — weak service states | Fast per host |
| **D. Existing agent API** | Only if pre-deployed | Agent port | Low | Agent-specific | Agent cache |
| **E. Remote scripts / unthrottled loops / new agents** | Varies | Multiple ports/shells | High churn/lockout risk | Full, unsafe | Self-defeating |

Never run plugins on endpoints to freshen Nagios, install second-monitor agents, or write tags/downtimes via command APIs.

## 3. Option A — Read an Existing Collector

### 3.1 Nagios (`ARCHITECTURE.md` §6–§8)

- **Bulk math:** standard 3-request cycle (`§7.3`) = **3 HTTP `GET`s total** vs **600–1,800** per-host CGI calls. Local filtering of unselected records is far cheaper than 600 remote CGI spawns + TLS + auth. Scope gate (`§6`) and `perf_data`-only telemetry (`§8.3`) apply; History Sampler records trends from snapshots with zero extra requests. Never scrape `status.cgi` on hot path.
- **If `servicelist` is heavy (measure on staging first, never load-test prod to tune):**
  1. Measure response bytes, `result.query_time` and latency on staging.
  2. Optional `hostgroup` filter for bandwidth only — local scope gate still authoritative; never `hoststatus`/`servicestatus` filters.
  3. Narrow account host visibility only if Phase 0 proves required fields complete (`§7.5`).
  4. `Accept-Encoding: gzip` only if already supported; cap decompressed bytes.
  5. Never raise concurrency/retries — serve last good marked `stale`.

### 3.2 Other API or Hypervisor

- **Other platform HTTPS API** (`GET`, CA verify, read-only token): staging-verify hard/soft state, ACK, downtime, last check, flapping (missing flags → display unavailable, never guess); bounded pagination/host filter; honor `Retry-After` (`max_in_flight` 1–2). Keep tags/priorities in local TOML/overrides, never write back.
- **Hypervisor API:** great for VM power, hypervisor-outage correlation (VMs unreachable, not guest-blamed), VM CPU/RAM, datastore — zero guest touch. **Blind spot:** no Windows services or guest free disk space — pair with A/B if needed.

## 4. Option B — Agentless WinRM From 1 Server

Use only when no existing collector supplies OS-level data.

- **Flow:** human `config/*.toml` → loader → selected hosts → single-flight scheduler → worker pool (`C`) + session pool (≤1/host) → decoder → scope gate → immutable snapshot + ring buffers → UI/JSON + `state.data_dir`.
- **Ports/account:** endpoints **`TCP 5986` (HTTPS, CA verify)** only (no `5985` HTTP, SMB `445`, RPC `135` or RDP `3389`; Kerberos needs DC `88`/`464`/`389`). Account: read-only CIM/WMI + `Remote Management Users` — never `Domain Admin` or interactive logon; secret in env or `0600` file.
- **Per-host efficiency:**
  1. **One round-trip per host per cycle** batching uptime, CPU, RAM, fixed disks and watched services (6 queries = 6× session overhead).
  2. **Session reuse** (≤1 per host, close broken/idle sessions, clean `CloseSession` on shutdown ≤5s so no remote processes leak).
  3. **Narrow queries:** fixed local disks only (skip network/removable); curated watched-service allowlist (not all 200–400 services); counter classes over process enumeration. Offline host services → unavailable, not critical.
  4. **Read-only query allowlist** (fixed classes/properties): never call CIM/WMI methods or interpolate raw user strings.
- **Capacity math:** `cycle ≈ ceil(H / C) × t_med` + stragglers bounded by `T_host`. Example (measure on canary first): `H=600`, `C=24`, `t_med≈1.5s` → `25 × 1.5s ≈ 38s` (`T_host≈10s` stays under 60s). **Cadence `60s` with single-flight skip** (5–10s unrealistic). Hardware start: 2–4 vCPU, 4–8 GB RAM (validate 72h soak). Rotate start-host offset round-robin each cycle. Separate per-host network timeout (host unreachable/stale, slot freed at `T_host`) from **auth failure** (global emergency below).

### Lockout and Quota Guardrails (Mandatory)

1. **Global auth circuit breaker:** halt new logins on first confirmed auth failure (or 2–3 within seconds); serve last good snapshot marked `stale` + collector alert; never retry bad credentials in-cycle.
2. **Pre-flight check:** local NTP within Kerberos tolerance and secret file unchanged/readable before cycle.
3. **WinRM quotas:** never raise `MaxShellsPerUser` on endpoints; start `C=16` (raise to `24`/`32` only after canary proof); back off on `TooManyRequests`.
4. **Backoff + stale budget:** jittered exponential backoff on unreachable hosts (still reported offline/stale); stale after `3 × poll_interval` + grace (record in `ARCHITECTURE.md` before rollout).
5. **Session hygiene:** close faulted sessions, pool size ≤ active workers, drain ≤5s on shutdown.

## 5. Single-Server Safety and Mapping to Prototype

Runtime safety inherits `ARCHITECTURE.md`: immutable snapshot swap + unexpected-zero guard (`§6`), bounded ring buffers (`§2`), locked atomic overrides (`§5`), `/healthz`/`/readyz`/metrics + external staleness alert (`§10.4` — register new metric names there first), ≤5s shutdown with socket-verified port close, strict CSP/escaping/CSRF/TLS (`§10.3`).

| Prototype concept | Option A | Option B (WinRM) | Guardrail |
| --- | --- | --- | --- |
| Group (prototype `main_tag`) | `server-groups.toml` (`§3`) | Curated `server-groups.toml` | Replace `main_tag` stand-in with real group field at ingestion |
| Priority / Tags | `§4.3` / `§4.4` policy + `§5` overrides | Same (local TOML only) | Never write to endpoints; `ui.mode` governs edits |
| Role label | Inventory `alias` (`§7.5`) | Curated label / OS description | Never fabricate |
| CPU/RAM means & bars | Check `perf_data` + History Sampler | Batched counters + ring buffers | Exclude offline/unknown from means; 0 reachable → `—` not `0%`; cold start real samples only |
| Group health / breakdown | Derived states (`§8–§9`) | Same from states | Integer % and level match (`§8.4`); null → `unknown` |
| Disks ≥85% / ≥92% | `perf_data` (`§8.4`) | Fixed-volume size/free bytes | `§8.4` rounding; null → `—` unknown |
| Stopped/paused services | Check state + `stopped_hint` | Service `State` (`Stopped`/`Paused`/`Running`) | Read-only; offline host → unavailable |
| Offline host | Host HARD/SOFT (`§8.1`) | Per-host connect timeout while collector healthy | **Collector auth/network outage marks snapshot stale, never 600 hosts offline** |

## 6. Verification Checklists

### Option A
1. Offline fixture tests pass with zero live calls (`ARCHITECTURE.md` §11).
2. 24h source access-log audit: 100% `GET` to allowed endpoints; 0 command endpoints or writes.
3. Zero Nagios external-command log entries from dashboard account.
4. Firewall flow logs: zero collector packets to Windows endpoints.
5. Source CPU/load and CGI latency unchanged over 24–48h shadow run.

### Option B (WinRM)
1. **Canaries `10` → `50` → `600` hosts**, ≥48h/stage.
2. Poll CPU overhead `<1–2%` on idle canaries (reduce `C` if higher); measure logon events/host/hour before vs after session reuse and **brief SOC/Security first** so expected collector logons don't page as lateral movement.
3. Zero `badPwdCount`/lockout increase in canaries; prove breaker trips via lab wrong-password test on a **test-only** account (never prod).
4. Endpoint write audit: zero new services, registry keys, tasks or files (before/after diff).
5. Flow logs: `TCP 5986` only to endpoints (plus Kerberos to DCs); zero SMB/RPC.
6. Lab fault drill: cut network or expire test secret → **snapshot stale + collector alert**, not 600 offline hosts; recovers cleanly.
