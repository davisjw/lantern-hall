# Lantern Hall

A local virtual tabletop for one table.

The keeper and the players share a browser. There are no accounts. Dice, maps, fog of war, inventories, and the 3D walk all stay in that browser. Campaign data is stored in `localStorage` under the key `lantern-hall-v1` (campaign, miniature library, and mute flag). Nothing is written to a server database during normal play.

**This is a local / self-hosted tool.** Auth is off by default. Do not expose it on a public network without additional network controls or authentication.

## Quick start

Requirements: Node.js 22+ and npm.

```bash
npm ci
npm run dev
```

Open `http://localhost:8080` (or the machine's IP if you want other devices on the same network to join).

Production build:

```bash
npm run build
bash deploy/run.sh
```

## Configuration

Auth is intentionally disabled. The flag lives in [`.grok/app-env.json`](.grok/app-env.json):

```json
{
  "VITE_AUTH_ENABLED": "false"
}
```

`npm run dev`, `npm run build`, and `npm run preview` all load this file via `scripts/with-app-env.mjs`. Only `VITE_*` variables are exposed to the browser. There is no `.env` file in this repository — do not add one.

| Variable | Default | Purpose |
|---|---|---|
| `VITE_AUTH_ENABLED` | `false` | Keeps auth off |
| `HOST` | `0.0.0.0` | Bind address |
| `PORT` | `8080` | Listen port |
| `DATABASE_URL` | (unset) | Optional; migrations are skipped when missing |

Full details: [docs/CONFIG.md](docs/CONFIG.md).

## Deploy

See [deploy/README.md](deploy/README.md) for Docker and Ubuntu instructions.

- Docker: `bash deploy/run.sh --docker`
- Ubuntu (as root): `sudo bash deploy/install.sh`

Play still stays in each browser. The server is only a static host.

## Development

```bash
npm run typecheck
npm test
npm run lint
```

## Project layout

| Path | Purpose |
|---|---|
| `src/` | Table, walk, rules, and UI |
| `public/icons/` | Portraits, objects, and full-body figures |
| `deploy/` | Docker and Ubuntu install / run / monitor scripts |
| `docs/` | Configuration and original design notes |
| `.grok/app-env.json` | Auth flag for local and self-hosted builds |

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## Security

See [SECURITY.md](SECURITY.md).

## License

[Apache License 2.0](LICENSE). Copyright 2026 davisjw.
