# Contributing to Lantern Hall

Thanks for the interest. This is a local virtual tabletop; keep changes focused and the local-only model intact.

## Setup

```bash
npm ci
npm run dev
```

The dev server listens on `0.0.0.0:8080`.

## Checks before a PR

```bash
npm run typecheck
npm test
npm run lint
```

`npm run build` should also succeed.

## Pull requests

- Keep the auth-off / localStorage design unless the change is explicitly about optional auth.
- Do not commit `.env` files, secrets, or large binary assets that are not required.
- Match the existing style (Prettier is configured).
- Describe what changed and why.

## Reporting bugs

Open an issue with:
- Steps to reproduce
- Browser and OS
- Whether you are running via `npm run dev` or a production build

For security issues, see [SECURITY.md](SECURITY.md).
