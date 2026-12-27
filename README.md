# Krikbuzz Live

Round 2 (Full Stack Developer) — India AI Open. Core requirements **M1–M7** only.

Live ball-by-ball cricket: JWT auth, MongoDB, native WebSocket fan-out, over predictions, moderated chat, and match Q&A grounded on stored stats.

## Stack

| Layer | Choice |
| --- | --- |
| API | Node.js, Express |
| Realtime | `ws` on the **same HTTP server**, path `/ws` |
| Database | **MongoDB + Mongoose only** |
| Auth | JWT Bearer + bcryptjs. Signup always `fan`. |
| LLM | OpenAI-compatible (`LLM_API_KEY`, `LLM_MODEL`, `LLM_BASE_URL`) with timeouts and non-LLM fallbacks |
| UI | React, Vite, Tailwind CSS (mobile-first) |

## Folder structure

```
backend/src/
  index.js                 HTTP + WebSocket bootstrap, seed, simulator
  app.js                   Express routes
  ws.js                    /ws replay-then-subscribe
  models/                  User, Match, Ball, Prediction, ChatMessage
  middleware/auth.js
  routes/auth.js, matches.js
  lib/emitBall.js          persist → broadcast → async commentary / scoring
  lib/simulator.js         demo match, ≥1 ball / 3s
  lib/llm.js, moderation.js, aggregates.js, hub.js, cricket.js, seed.js
frontend/src/              React live scoreboard, WS reconnect with lastSeq
test-contract.js           Exact contract checks including 50 concurrent sockets
```

## Mongoose schemas (indexes)

- **User** — unique `email`. `role` enum `fan` \| `admin`.
- **Match** — string `_id` (always-live `"demo"`). Scoreboard fields + simulator cursor.
- **Ball** — unique `{ matchId, seq }`. Also `{ matchId, innings, over, seq }`.
- **Prediction** — unique `{ matchId, userId, innings, over }` (one pick per fan per over).
- **ChatMessage** — `{ matchId, createdAt }`.

`seq` is a per-match monotonically increasing integer, written **before** the WebSocket broadcast.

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

Optional LLM (Groq example): set `LLM_API_KEY`, `LLM_MODEL=llama-3.1-8b-instant`, `LLM_BASE_URL=https://api.groq.com/openai/v1`. If the key is missing or slow, commentary uses a template and Ask the match answers from computed facts.

## API & WebSocket contract

| Method | Path | Auth | Notes |
| --- | --- | --- | --- |
| GET | `/api/health` | no | `{ "status": "ok" }` |
| POST | `/api/auth/signup` | no | `{ email, password, name }` → `{ token, user }`. Role always `fan`. |
| POST | `/api/auth/login` | no | `{ email, password }` → `{ token, user }` |
| GET | `/api/auth/me` | Bearer | Convenience for the UI |
| GET | `/api/matches` | no | Array of matches, includes `id: "demo"` |
| GET | `/api/matches/:id` | no | Scoreboard snapshot |
| GET | `/api/matches/:id/balls?since=` | no | `{ balls }` with `seq > since` (default `0`), ascending |
| POST | `/api/matches/:id/predictions` | Bearer | `{ innings, over, bucket }` where `bucket` is `0-5` \| `6-10` \| `11+`. 409 if duplicate or over locked. |
| GET | `/api/matches/:id/leaderboard` | no | Ranked `{ leaderboard: [{ rank, userId, name, points }] }` |
| GET | `/api/matches/:id/chat` | no | Recent messages for the UI |
| POST | `/api/matches/:id/chat` | Bearer | `{ text }`. **429** if >5 msgs / 10s. **422** if moderation fails (not stored, not broadcast). |
| POST | `/api/matches/:id/ask` | optional | `{ question }` → `{ answer }`. Aggregates computed in code first. |
| POST | `/api/matches/:id/simulate` | admin | Next scripted ball via the same pipeline. **401** / **403**. |

WebSocket: `GET /ws?matchId=<id>&since=<seq>`

1. Load MongoDB balls with `seq > since`, send each as `{ "type": "ball", "seq": <int>, ... }`.
2. Subscribe, catch up any seq produced during replay, then live fan-out (no gaps, no duplicates).
3. Later: `{ "type": "commentary", "seq", "commentary" }` and `{ "type": "chat", ... }`.

Overs use **legal balls only**. Wides and no-balls add extras but do **not** increment the over. Run rate = `runs / legalBalls * 6`.

Predictions lock when the first ball of that `(innings, over)` is stored. After six legal balls, scoring is `10` exact bucket, `3` adjacent (`0-5`↔`6-10`, `6-10`↔`11+`), else `0`.

## Ball simulator

Match `"demo"` loops a pre-scripted list (dots, 1–6, wides, no-balls, byes, wickets) at least every 3 seconds. Persist → broadcast immediately → generate one-line commentary **without blocking** the live ball.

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
