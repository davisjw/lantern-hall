# Lantern Hall

A local virtual tabletop for one table. The keeper and the players share a browser. There are no accounts. Dice, maps, fog, inventories, and the 3D walk stay in that browser.

Play is stored in `localStorage` under the key `lantern-hall-v1`. That key stores the campaign, the miniature library, and whether dice are muted. It does not store an account.

## Requirements

- Node.js 22 or newer. The Docker image and `deploy/install.sh` both use Node 22.
- npm. The lockfile is `package-lock.json`.

Play does not need Postgres. `npm run build` runs `npm run db:migrate`, and that script skips when `DATABASE_URL` is unset.

## Run it here

```bash
npm ci
npm run dev
```

`npm run dev` listens on `0.0.0.0:8080`.

A production build of this checkout:

```bash
npm run build
bash deploy/run.sh
```

`deploy/run.sh` with no flags serves the build on port 8080. If `node_modules` has no Vite binary yet, that script runs `npm ci` and `npm run build` first.

## Configuration

Auth is off. The flag is `VITE_AUTH_ENABLED=false` in [`.grok/app-env.json`](.grok/app-env.json). `npm run dev`, `npm run build`, and `npm run preview` all start through `scripts/with-app-env.mjs`, which reads that file.

Only keys that start with `VITE_` are read. A variable already set in the environment wins over the file. If the file is missing, the wrapper applies no flag. The wrapper's own comment states that a missing file leaves auth on.

| Name | Where it is set | What the code does with it |
|---|---|---|
| `VITE_AUTH_ENABLED` | `.grok/app-env.json`, or the environment | `"false"` in this repo. The browser bundle sees `VITE_` variables only. |
| `HOST` | `deploy/run.sh`, Docker | Defaults to `0.0.0.0`. |
| `PORT` | `deploy/run.sh`, Docker | Defaults to `8080`. |
| `NODE_ENV` | Docker Compose | Set to `production` for the container. |
| `DATABASE_URL` | Not set for play | `scripts/migrate.mjs` skips when it is unset. |

There is no `.env` file in this repo. Do not commit one.

More detail is in [docs/CONFIG.md](docs/CONFIG.md).

## Install on a server

[deploy/README.md](deploy/README.md) is the server guide. Short form:

- Docker: `bash deploy/run.sh --docker`
- Ubuntu, as root, from this checkout: `sudo bash deploy/install.sh`

The Ubuntu script installs Node 22 if the system Node is missing or older, copies the app to `/opt/lantern-hall`, builds it, and starts `lantern-hall` plus `lantern-hall-monitor`. A cron job runs `deploy/rotate.sh` at 03:15.

## Checks

```bash
npm run typecheck
npm test
```

`npm test` runs `scripts/**/*.test.mjs` and then the tests under `src/lib`. The script exits non-zero if either half fails.

## Layout

| Path | What it is |
|---|---|
| `src/` | The table, the walk, and the rules. |
| `public/icons/` | Portraits, objects, and the full-body figures. |
| `deploy/` | Docker and Ubuntu install, run, monitor, and log rotation. |
| `docs/CONFIG.md` | The flags above, and what is not stored on a server. |
| `docs/lantern-hall-prompt.md` | The design notes this table was built from. |
| `.grok/app-env.json` | The auth flag for local and self-hosted builds. |

The npm package name in `package.json` is `app-builder-workspace`. The product name is Lantern Hall. Nothing in `deploy/` reads that package name.

## License

[Apache License 2.0](LICENSE). Copyright 2026 davisjw.

Packages installed from npm keep their own licenses. They are not copied into this repo.
