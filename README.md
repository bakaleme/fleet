# Fleet

Read-only Windows server operations dashboard for selected **Nagios Core 4.4.6** servers — offline servers, P1 priorities, failing services and low disks at a glance, with zero browser scripts.

- **Live static site (GitHub Pages):** <https://bakaleme.github.io/fleet/> (served from the `gh-pages` branch root; sample data only).
- **Full live app:** run locally from [prototype/](prototype/) — server-rendered pages, local sample-data store (`prototype/data/fleet.db`, gitignored), external themes and JSON APIs. It never contacts Nagios or edits `config/`.

## Run locally

From `prototype/` (binds `127.0.0.1` only, default port `8080`):

```sh
cd prototype
./run.sh
```

## Static site publishing

`prototype/build-site.sh` builds clean static output into `site/` (gitignored on `main`). `prototype/build-site.sh --publish` also publishes `site/` to the root of the `gh-pages` branch. `docs/` on `main` is not used.

## Repository layout

| Path | What it is |
| --- | --- |
| `prototype/` | Fleet server and UI source package |
| `config/` | Human-owned example `server-groups.toml` and `priority-tags.toml` for the future Nagios target (read by nothing today) |
| `planning/` | Future Nagios/TOML target specs (not implemented in `prototype/` yet) |
| `script/` | Gate, preview and browser verification helpers |
| `site/` | Local static site build output (gitignored) |
| `gh-pages` branch | Published static site served by GitHub Pages |

## Branches and local notes

- `main` status colors are monochrome (white OK, grey degraded, crimson critical). Branch `classic-yellow` keeps yellow warning (`#ebb432`).
- Agent working rules and design specs are tracked in the repo: [AGENTS.md](AGENTS.md), [DESIGN.md](DESIGN.md), [planning/](planning/), and [prototype/AGENTS.md](prototype/AGENTS.md). Future Nagios/TOML target specs live in `planning/` and are not implemented yet.
