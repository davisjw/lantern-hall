# Configuration

Lantern Hall does not read a `.env` file. Local and self-hosted builds take their browser flags from `.grok/app-env.json`, loaded by `scripts/with-app-env.mjs` before Vite starts.

## Auth

`.grok/app-env.json` in this repo:

```json
{
  "VITE_AUTH_ENABLED": "false",
  "deploy": {
    "database": false
  }
}
```

`parseAppEnv` keeps only string values whose names start with `VITE_`. The `deploy` object is ignored by that parser. `VITE_AUTH_ENABLED` is the flag the dev server, the production build, and `vite preview` share.

An environment variable of the same name overrides the file. If the file is absent or is not JSON, the wrapper adds no variables. Its comment says a missing file leaves auth on.

This table is built to run with auth off. Play is not tied to a user id.

## Ports and process

| Variable | Default in this repo | Set by |
|---|---|---|
| `HOST` | `0.0.0.0` | `deploy/run.sh`, `Dockerfile`, `docker-compose.yml` |
| `PORT` | `8080` | same |
| `NODE_ENV` | `production` in the container | `Dockerfile`, `docker-compose.yml` |

`npm run dev` always passes `--host 0.0.0.0 --port 8080`. It does not read `PORT`.

## Database

`package.json` runs `npm run db:migrate` at the end of `npm run build`. `scripts/migrate.mjs` returns without migrating when `DATABASE_URL` is unset. The Docker Compose file does not set `DATABASE_URL`. The Ubuntu unit does not set it either.

Campaigns, the miniature library, and the mute flag are not written to a database. They are persisted in the browser under `localStorage` key `lantern-hall-v1` (`src/lib/vtt/store.ts`). Omen text, bolt aim, and walk mode are memory only and are not in that saved slice.

## What not to commit

`.gitignore` leaves out `node_modules/`, `.vercel/`, `screenshots/`, `artifacts/`, `attachments/`, zip archives, logs, and `.env` files. `.grok/app-env.json` is the exception under `.grok/` and is committed so a fresh clone stays auth-off.
