# Krikbuzz Live

Round 2 (Full Stack Developer) — India AI Open. Core requirements **M1–M7** only.

Live ball-by-ball cricket: JWT auth, MongoDB, native WebSocket fan-out, optional Redis Pub/Sub horizontal scaling, over predictions, moderated chat, and match Q&A grounded on stored stats.

## Stack

| Layer | Choice |
| --- | --- |
| API | Node.js, Express (also serves the built React SPA from `frontend/dist` in production) |
| Realtime | `ws` on the **same HTTP server**, path `/ws` |
| Scaling / Pub/Sub | **Upstash Redis Pub/Sub** (`ioredis`) for cross-instance WebSocket fan-out (optional; falls back to single-instance broadcast when `REDIS_URL` is unset) |
| Database | **MongoDB + Mongoose** (source of truth; MongoDB Atlas in production) |
| Auth | JWT Bearer + bcryptjs. Signup always `fan`. |
| LLM | OpenAI-compatible (`LLM_API_KEY`, `LLM_MODEL`, `LLM_BASE_URL`) for Ask the match & chat moderation, with timeouts, 429 cooldown, and non-LLM fallbacks |
| UI | React, Vite, Tailwind CSS, shadcn/ui (mobile-first, PWA manifest + offline `localStorage` cache) |

## Folder structure

```
backend/src/
  index.js                 HTTP + WebSocket bootstrap, Redis subscribe, seed, simulator
  app.js                   Express routes + production static/SPA fallback for frontend/dist
  ws.js                    /ws replay-then-subscribe (supports optional ?batch=1)
  redis.js                 Optional ioredis Pub/Sub clients with local fallback
  models/                  User, Match, Ball, Prediction, ChatMessage
  middleware/auth.js
  routes/auth.js, matches.js
  lib/emitBall.js          idempotent persist → publish → async commentary / scoring
  lib/simulator.js         viewer-gated demo match, 1 ball / 3000 ms
  lib/db.js, scorecard.js, llm.js, moderation.js, aggregates.js, hub.js, cricket.js, seed.js
frontend/src/              React live scoreboard, scorecard, atomic catch-up, WS reconnect with lastSeq
test-contract.js           Exact contract checks including 50 concurrent sockets
```

## Mongoose schemas (indexes)

- **User** — unique `email`. `role` enum `fan` \| `admin`.
- **Match** — string `_id` (always-live `"demo"`). Scoreboard fields + simulator cursor (`matchCycle`, `innings`, `target`).
- **Ball** — unique `{ matchId, seq }`. Also `{ matchId, innings, over, seq }`, `{ matchId, matchCycle, innings, seq }`, and 24-hour TTL `{ createdAt }` (`expireAfterSeconds: 86400`).
- **Prediction** — unique `{ matchId, userId, innings, over }` (one pick per fan per over).
- **ChatMessage** — `{ matchId, createdAt }`.

`seq` is a per-match monotonically increasing integer, written **before** the WebSocket broadcast.

## Production Deployment (Render)

Both Render web services run from the same repository and serve the built React frontend directly from Express (`frontend/dist`), with an SPA catch-all fallback that explicitly preserves `/api/*` and `/ws`.

- **Primary instance (runs simulator):** `https://krikbuzz-api-1.onrender.com`
  - `RUN_SIMULATOR=true`
  - `SIMULATOR_ENABLED=true`
  - `SIMULATOR_INTERVAL_MS=3000`
- **Replica instance (no duplicate ball writes):** `https://krikbuzz-api-2.onrender.com`
  - `RUN_SIMULATOR=false`
  - `SIMULATOR_ENABLED=false`

Both instances share **MongoDB Atlas** (source of truth) and **Upstash Redis Pub/Sub** (`match:events` channel) so balls, commentary, predictions, and moderated chat published by one instance fan out to WebSocket clients connected to the other.

The React frontend uses relative `/api/...` paths and dynamically derives `wss://` (HTTPS) or `ws://` (HTTP) WebSocket URLs from `window.location`, so the exact same build works on both `krikbuzz-api-1.onrender.com` and `krikbuzz-api-2.onrender.com` with no hardcoded URLs.

- **Build command:** `npm run install:all && npm run build --prefix frontend`
- **Start command:** `npm start`

## Environment variables

Configure these in `backend/.env` for local development or in the Render dashboard for production. **Never commit real `.env` files or secrets to GitHub.**

| Variable | Required | Default / Example | Notes |
| --- | --- | --- | --- |
| `PORT` | no | `3001` | HTTP + WebSocket port (set automatically by Render) |
| `MONGODB_URI` | yes (prod) | `mongodb://127.0.0.1:27017/krikbuzz` | MongoDB Atlas `mongodb+srv://...` URI in production |
| `REDIS_URL` | no | `rediss://...` | Upstash Redis URL for cross-instance Pub/Sub; when unset, falls back cleanly to single-instance mode |
| `JWT_SECRET` | yes (prod) | long random string | Signing key for Bearer JWTs |
| `ADMIN_EMAIL` | no | `admin@krikbuzz.live` | Seeded admin account email |
| `ADMIN_PASSWORD` | no | `AdminPass123` | Seeded admin account password |
| `RUN_SIMULATOR` | no | `true` | Set `true` on primary instance and `false` on replica instances |
| `SIMULATOR_ENABLED` | no | `true` | Set `false` to disable the simulator (also used by contract tests) |
| `SIMULATOR_INTERVAL_MS` | no | `3000` | Plain integer milliseconds between simulated deliveries (e.g. `3000`) |
| `LLM_API_KEY` | no | *(empty)* | Optional OpenAI-compatible key (e.g. Groq) used for Ask the match & chat moderation |
| `LLM_MODEL` | no | `openai/gpt-oss-20b` | Model name for LLM calls |
| `LLM_BASE_URL` | no | `https://api.groq.com/openai/v1` | OpenAI-compatible API base URL |

## Run locally

MongoDB on `127.0.0.1:27017`:

```bash
docker run -d --name mongo -p 27017:27017 mongo:7
```

```bash
cp .env.example backend/.env
npm run install:all
npm run dev:api      # http://localhost:3001  and  ws://localhost:3001/ws
npm run dev:web      # http://localhost:5173  (proxies /api and /ws)
```

Seeded admin (from env): `ADMIN_EMAIL` / `ADMIN_PASSWORD` (defaults `admin@krikbuzz.live` / `AdminPass123`).

Optional LLM (Groq example): set `LLM_API_KEY`, `LLM_MODEL=openai/gpt-oss-20b`, `LLM_BASE_URL=https://api.groq.com/openai/v1`. Ball commentary uses fast deterministic templates (no LLM calls). If the key is missing, slow, or rate-limited (HTTP 429 cooldown of 30s), Ask the match answers from computed facts and chat moderation enforces the local profanity/abuse filter.

## API & WebSocket contract

| Method | Path | Auth | Notes |
| --- | --- | --- | --- |
| GET | `/api/health` | no | `{ "status": "ok" }` |
| POST | `/api/auth/signup` | no | `{ email, password, name }` → `{ token, user }`. Role always `fan`. |
| POST | `/api/auth/login` | no | `{ email, password }` → `{ token, user }` |
| GET | `/api/auth/me` | Bearer | Convenience for the UI |
| GET | `/api/matches` | no | Array of matches, includes `id: "demo"` |
| GET | `/api/matches/:id` | no | Scoreboard snapshot |
| GET | `/api/matches/:id/scorecard` | no | Full per-innings batting & bowling scorecard |
| GET | `/api/matches/:id/balls?since=` | no | `{ balls }` with `seq > since` (default `0`), ascending |
| POST | `/api/matches/:id/predictions` | Bearer | `{ innings, over, bucket }` where `bucket` is `0-5` \| `6-10` \| `11+`. 409 if duplicate or over locked. |
| GET | `/api/matches/:id/leaderboard` | no | Ranked `{ leaderboard: [{ rank, userId, name, points }] }` |
| GET | `/api/matches/:id/chat` | no | Recent messages for the UI |
| POST | `/api/matches/:id/chat` | Bearer | `{ text }`. **429** if >5 msgs / 10s. **422** if moderation fails (not stored, not broadcast). |
| POST | `/api/matches/:id/ask` | optional | `{ question }` → `{ answer }`. Aggregates computed in code first. |
| POST | `/api/matches/:id/simulate` | admin | Next scripted ball via the same pipeline. **401** / **403**. |

WebSocket: `GET /ws?matchId=<id>&since=<seq>` (frontend also passes `&batch=1` to receive missed replay deliveries in a single `{ "type": "balls", "balls": [...] }` frame)

1. Load MongoDB balls with `seq > since`, send each as `{ "type": "ball", "seq": <int>, ... }` (or a single `{ "type": "balls", ... }` frame when `batch=1`).
2. Subscribe, catch up any seq produced during replay, then live fan-out (no gaps, no duplicates).
3. Later: `{ "type": "commentary", "matchId", "seq", "commentary" }`, `{ "type": "scorecard", ... }`, and `{ "type": "chat", ... }`.

Overs use **legal balls only**. Wides and no-balls add extras but do **not** increment the over. Run rate = `runs / legalBalls * 6`.

Predictions lock when the first ball of that `(innings, over)` is stored. After six legal balls, scoring is `10` exact bucket, `3` adjacent (`0-5`↔`6-10`, `6-10`↔`11+`), else `0`.

## Ball simulator & Reconnect catch-up

- Match `"demo"` loops a pre-scripted T20 exhibition (Innings 1: India batting vs Australia bowling; Innings 2: Australia batting vs India bowling; rolls back to Innings 1 with `matchCycle + 1` while keeping `seq` strictly increasing) every `3000` ms (`SIMULATOR_INTERVAL_MS=3000`).
- Simulator ticks are viewer-gated (paused when zero WebSocket clients are connected) and idempotently written to MongoDB before publishing to `match:events` and attaching deterministic one-line commentary **without blocking** the live ball.
- On WebSocket reconnect, the frontend performs an **atomic HTTP catch-up** first — fetching `GET /api/matches/:id`, `GET /api/matches/:id/scorecard`, and `GET /api/matches/:id/balls?since=<lastSeq>` (retrying briefly on `503`), deduplicating and merging balls in a single state update while guarding the scoreboard against backward rollbacks — and then opens `/ws?matchId=<id>&since=<lastSeq>&batch=1` with the updated `lastSeq`.

## Contract tests

```bash
npm run test:contract
```

Covers health, signup/login/roles, `since` HTTP + WS replay, prediction lock/score, chat 429 + 422, Ask, and 50 concurrent WebSocket clients (sub-1s fan-out). The harness starts the API with the simulator off so admin `simulate` is deterministic.

## Mapping to M1–M7

- **M1** Auth + server-enforced `fan` / `admin`.
- **M2** Sequenced deliveries; scoreboard from legal balls.
- **M3** WS fan-out; reconnect with `since`/`lastSeq`.
- **M4** Per-over buckets, lock, scoring, leaderboard.
- **M5** Chat, 5/10s, AI+keyword moderation → 422.
- **M6** Async ball commentary; Ask the match from verified aggregates only.
- **M7** Mobile-first UI with loading, empty, error, labels, skip link, `aria-live` on the score.
