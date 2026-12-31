# Contributing

Set up as in the [README](README.md), then branch from `main`.

## Before opening a pull request

```bash
npm run lint && npm run typecheck && npm test && npm run test:integration
npm run build && npm run test:e2e
```

## Rules

- **Commits** follow [Conventional Commits](https://www.conventionalcommits.org), one working change each. History on `main` is not rewritten.
- **Never commit** `.env`, keys, provider data, or generated code.
- **Schema changes** come with a migration.
- **New data** comes with a licence entry. See [DATA_SOURCES.md](DATA_SOURCES.md).
- **Missing data stays missing.** Show that it is not recorded; never substitute zero or an estimate.
- **Endpoints** use `route()`, which validates, authorises, limits and logs.
- **Interface changes** must work with a keyboard, with reduced motion, and from 320 to 1920 pixels.

## Tests

| Kind | Where | Notes |
|---|---|---|
| Unit | `tests/unit` | Pure logic, no services |
| Integration | `tests/integration` | Real PostgreSQL. **Empties `TEST_DATABASE_URL`,** so point it at a database made for tests |
| Browser | `tests/e2e` | Built app with the demo league, at nine widths |

Tests never call an outside provider.
