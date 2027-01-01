# API

Base path `/api/v1`. JSON in and out.

```jsonc
{ "data": …, "meta": { "page": 1, "total": 120 } }                    // success
{ "error": { "code": "bad_request", "message": "…", "details": [] },  // failure
  "meta": { "requestId": "…" } }
```

| Status | Code | Meaning |
|---|---|---|
| 400 | `bad_request` | Invalid input; `details` names the fields |
| 401 | `unauthorized` | Sign in first |
| 403 | `forbidden` | Not allowed, or a cross-site write |
| 404 | `not_found` | No such record |
| 409 | `conflict` | For example, the fantasy deadline has passed |
| 413 | `too_large` | Body over 100 kB |
| 429 | `rate_limited` | Too many requests; see `Retry-After` |

Reads allow 240 requests a minute and writes 40, per user or address, unless noted. Writes must come from the site's own origin. The user is always taken from the session, never from the request.

## Football

All of this needs an account, except `/fixtures/live` and its stream.

| Endpoint | Notes |
|---|---|
| `GET /search?q=` | Players and teams; 120 a minute |
| `GET /players` | Filter, sort and page the catalogue |
| `GET /players/{id}` | Profile |
| `GET /players/{id}/stats`, `/matches`, `/goals`, `/transfers` | Season and competition filters where they apply |
| `POST /compare/players` | Two to four players |
| `GET /competitions`, `/competitions/{slug}/standings?season=` | |
| `GET /teams`, `/goals`, `/transfers`, `/fixtures` | Filtered and paged |
| `GET /fixtures/live`, `/fixtures/{id}`, `/fixtures/{id}/events`, `/fixtures/{id}/analytics` | |
| `GET /fixtures/live/stream`, `/fixtures/{id}/stream` | Server-sent events |
| `GET /fantasy/players` | Prices and points |
| `GET /posts`, `/posts/{id}/comments` | |

## Signed in

| Endpoint | Notes |
|---|---|
| `GET PATCH DELETE /me` | Deleting needs `{"confirm":"DELETE"}` |
| `GET /watchlists`, `POST PATCH DELETE /watchlists/items` | `PATCH` turns match emails on or off |
| `GET PATCH /notifications`, `GET PUT /notifications/preferences` | |
| `POST /posts`, `DELETE /posts/{id}`, `POST /posts/{id}/comments` | |
| `PUT /posts/{id}/reaction`, `PUT /posts/{id}/vote` | |
| `PUT /me/photo` | Copies the current picture from Clerk. Takes no input |
| `PUT /me/favourite-club` | `{"clubId":42}`, or `null` for none. Also follows the club |
| `PUT /follows`, `PUT /blocks` | |
| `POST /reports` | 20 an hour |
| `POST PUT /fantasy/teams`, `POST /fantasy/leagues` | |
| `POST /fantasy/leagues/join` | 20 every 10 minutes |
| `POST /admin/reports/{id}` | Moderators only; written to the audit log |

`POST /unsubscribe?token=` turns match emails off from the signed link in an email, without a session.

`POST DELETE /dev-session`, `GET POST /dev-setup` and `GET /dev-mail` exist only for local development sign-in.

## Health

`GET /api/health` reports `database` and `redis`. A Redis outage is `degraded` and still answers 200, because pages keep working. A database outage answers 503.
