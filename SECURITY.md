# Security Policy

## Supported versions

This is a local virtual tabletop. There is no hosted service and no accounts.

## Reporting a vulnerability

Open a private security advisory or email the maintainer if you find a vulnerability that could affect people who self-host the table.

Do **not** open a public issue for sensitive reports.

## Important notes for self-hosters

- Auth is **off by default** (`VITE_AUTH_ENABLED=false`).
- Campaign data lives in the browser (`localStorage` key `lantern-hall-v1`). It is not stored on the server.
- The app is designed for a single local table. If you expose the port on a public network without additional authentication or network controls, anyone who can reach the URL can use that browser session.
- Do not commit `.env` files or secrets. The `.gitignore` already excludes them.

## What this project does not do

- It does not collect accounts or personal data.
- It does not require a database for normal play.
- It does not ship with production-grade multi-user authentication.
