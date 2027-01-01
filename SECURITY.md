# Security

## In place

| Risk | Protection |
|---|---|
| Impersonation | The user comes from the server session only. No endpoint accepts a user ID for the caller |
| Missing permission checks | `route()` needs an account unless an endpoint says `open`, and declares `auth` for moderators and administrators. `src/proxy.ts` sends visitors to sign-in for every page not listed in `open-pages.ts`. Ownership is checked in the service |
| Development sign-in in production | The app refuses to start with `AUTH_DEV_MODE=true` and `APP_ENV=production` |
| Cross-site writes | Every write must come from the site's own origin |
| Injected scripts | Per-request nonce content policy. User text is rendered as text, never as HTML |
| SQL injection | Prisma parameters throughout, including raw queries |
| Bad input | Zod checks path, query and body. Bodies over 100 kB are refused |
| Flooding | Rate limits per user or address, shared through Redis |
| Leaked keys | Provider, database and Clerk secrets are read on the server only. `.env` is git-ignored |
| Unwanted email | Off until asked for. Every match email has a signed one-click unsubscribe that works without signing in |
| Abuse | Reports, blocks, a moderation queue and an audit log |
| Privacy | Account deletion removes the user's content. Sentry is set not to collect personal data, and logs redact credentials |

## Your part before launch

1. Set `APP_ENV=production` explicitly. It switches on the production checks.
2. Put the app behind a proxy that overwrites `CF-Connecting-IP`, `X-Real-IP` and `X-Forwarded-For`, and block direct access. Otherwise a caller can invent an address and avoid the per-address limits.
3. Use a database user limited to this database, over TLS. Keep Redis private and password-protected.
4. Store secrets in your host's secret store, and rotate any that were ever pasted elsewhere.
5. Require two-step sign-in for administrators in Clerk.
6. Publish a privacy notice and terms. None are included.

`package.json` overrides `effect`, `glob` and `mysql2` with patched versions. Remove each override once Prisma and Sentry ship the fix themselves.

## Fantasy

The game is free, with no prizes or payments. Adding either needs legal and regulatory review first.

## Reporting a problem

Contact the developer privately through a profile linked in the footer. Please do not open a public issue.
