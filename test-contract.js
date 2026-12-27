/**
 * Contract checks for Krikbuzz Live (M1–M7).
 *
 * Usage:
 *   1. MongoDB running at MONGODB_URI (default mongodb://127.0.0.1:27017/krikbuzz)
 *   2. npm run install:all
 *   3. node test-contract.js
 *
 * Starts the API with SIMULATOR_ENABLED=false unless API_URL is already set.
 */
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { WebSocket } from 'ws';

const root = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.TEST_PORT || 3011);
const API = (process.env.API_URL || `http://127.0.0.1:${PORT}`).replace(/\/$/, '');
const WS = API.replace(/^http/, 'ws');
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@krikbuzz.live';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'AdminPass123';

let passed = 0;
let failed = 0;
const failures = [];

function ok(name) {
  passed += 1;
  console.log(`  PASS  ${name}`);
}
function fail(name, detail) {
  failed += 1;
  failures.push({ name, detail });
  console.log(`  FAIL  ${name} — ${detail}`);
}

async function req(pathname, { method = 'GET', token, body, raw = false } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API}${pathname}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  if (raw) return { res, json, text };
  return { status: res.status, json };
}

function waitHealth(timeoutMs = 20000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const tick = async () => {
      try {
        const { status, json } = await req('/api/health');
        if (status === 200 && json?.status === 'ok') return resolve();
      } catch {
        /* still booting */
      }
      if (Date.now() - start > timeoutMs) return reject(new Error('API did not become healthy'));
      setTimeout(tick, 250);
    };
    tick();
  });
}

function openWs(matchId, since) {
  const url = `${WS}/ws?matchId=${encodeURIComponent(matchId)}&since=${since}`;
  const ws = new WebSocket(url);
  const balls = [];
  const all = [];
  const opened = new Promise((resolve, reject) => {
    ws.on('open', resolve);
    ws.on('error', reject);
  });
  ws.on('message', (buf) => {
    const msg = JSON.parse(buf.toString());
    all.push(msg);
    if (msg.type === 'ball') balls.push(msg);
  });
  return { ws, balls, all, opened };
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function legalBallsInOver(balls, innings, over) {
  return balls.filter((b) => b.innings === innings && b.over === over && b.isLegal).length;
}

function overRuns(balls, innings, over) {
  return balls
    .filter((b) => b.innings === innings && b.over === over)
    .reduce((s, b) => s + (b.runs || 0) + (b.extras || 0), 0);
}

function bucketOf(runs) {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

function expectedPoints(guess, actual) {
  if (guess === actual) return 10;
  const adj = { '0-5': ['6-10'], '6-10': ['0-5', '11+'], '11+': ['6-10'] };
  return (adj[guess] || []).includes(actual) ? 3 : 0;
}

async function simulate(token) {
  return req('/api/matches/demo/simulate', { method: 'POST', token });
}

let child = null;

async function maybeStartServer() {
  if (process.env.API_URL) {
    console.log(`Using existing API ${API}`);
    await waitHealth();
    return;
  }
  const env = {
    ...process.env,
    PORT: String(PORT),
    MONGODB_URI: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/krikbuzz',
    JWT_SECRET: process.env.JWT_SECRET || 'contract-test-secret',
    ADMIN_EMAIL,
    ADMIN_PASSWORD,
    SIMULATOR_ENABLED: 'false',
    LLM_API_KEY: process.env.LLM_API_KEY || '',
  };
  child = spawn(process.execPath, ['src/index.js'], {
    cwd: path.join(root, 'backend'),
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', (d) => process.stdout.write(`[api] ${d}`));
  child.stderr.on('data', (d) => process.stderr.write(`[api] ${d}`));
  await waitHealth();
}

async function run() {
  console.log('\nKrikbuzz Live contract tests\n');

  await maybeStartServer();

  console.log('Health');
  {
    const { status, json } = await req('/api/health');
    if (status === 200 && json && json.status === 'ok' && Object.keys(json).length === 1) ok('GET /api/health => { status: "ok" }');
    else fail('GET /api/health', `status=${status} body=${JSON.stringify(json)}`);
  }

  console.log('Auth & roles');
  const fanEmail = `fan_${Date.now()}@test.local`;
  const fan2Email = `fan2_${Date.now()}@test.local`;
  let fanToken = '';
  let fan2Token = '';
  let adminToken = '';
  {
    const { status, json } = await req('/api/auth/signup', {
      method: 'POST',
      body: { email: fanEmail, password: 'password1', name: 'Fan One', role: 'admin' },
    });
    if ((status === 200 || status === 201) && json?.token && json.user?.role === 'fan' && json.user?.email === fanEmail) {
      ok('signup always assigns fan (ignores client role)');
      fanToken = json.token;
    } else fail('signup', `status=${status} body=${JSON.stringify(json)}`);
  }
  {
    const { status, json } = await req('/api/auth/signup', {
      method: 'POST',
      body: { email: fan2Email, password: 'password1', name: 'Fan Two' },
    });
    if (status === 200 || status === 201) {
      fan2Token = json.token;
      ok('second fan signup');
    } else fail('second fan signup', `status=${status}`);
  }
  {
    const { status, json } = await req('/api/auth/login', {
      method: 'POST',
      body: { email: fanEmail, password: 'password1' },
    });
    if (status === 200 && json?.token && json.user?.role === 'fan') ok('fan login');
    else fail('fan login', `status=${status} body=${JSON.stringify(json)}`);
  }
  {
    const { status, json } = await req('/api/auth/login', {
      method: 'POST',
      body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD },
    });
    if (status === 200 && json?.user?.role === 'admin' && json.token) {
      adminToken = json.token;
      ok('seeded admin login');
    } else fail('admin login', `status=${status} body=${JSON.stringify(json)}`);
  }
  {
    const { status } = await req('/api/matches/demo/simulate', { method: 'POST' });
    if (status === 401) ok('simulate unauthenticated => 401');
    else fail('simulate 401', `status=${status}`);
  }
  {
    const { status } = await req('/api/matches/demo/simulate', { method: 'POST', token: fanToken });
    if (status === 403) ok('simulate fan => 403');
    else fail('simulate 403', `status=${status}`);
  }

  console.log('Matches & balls');
  {
    const { status, json } = await req('/api/matches');
    const list = Array.isArray(json) ? json : json?.matches;
    const demo = list?.find((m) => m.id === 'demo');
    if (status === 200 && demo) ok('GET /api/matches includes id=demo');
    else fail('GET /api/matches', `status=${status} body=${JSON.stringify(json)}`);
  }

  for (let i = 0; i < 3; i += 1) {
    const sim = await simulate(adminToken);
    if (sim.status !== 201) fail('admin simulate', `status=${sim.status} ${JSON.stringify(sim.json)}`);
  }
  if (failed === failures.filter((f) => f.name === 'admin simulate').length) {
    /* keep going */
  }

  const allBalls = await req('/api/matches/demo/balls?since=0');
  const balls = allBalls.json?.balls || [];
  if (allBalls.status === 200 && Array.isArray(balls) && balls.length >= 1 && balls.every((b, i, a) => i === 0 || a[i - 1].seq < b.seq)) {
    ok('GET balls sorted by seq, each has type=ball');
  } else fail('GET balls', `status=${allBalls.status} n=${balls.length}`);

  if (balls.some((b) => b.type !== 'ball' || !Number.isInteger(b.seq))) {
    fail('ball payload', 'missing type or seq');
  } else if (balls.length) ok('every ball includes type and integer seq');

  if (balls.length >= 2) {
    const since = balls[0].seq;
    const sliced = await req(`/api/matches/demo/balls?since=${since}`);
    const got = sliced.json?.balls || [];
    const expect = balls.filter((b) => b.seq > since).map((b) => b.seq);
    if (got.map((b) => b.seq).join() === expect.join()) ok('balls?since=seq returns seq > since only');
    else fail('balls since', `got=${got.map((b) => b.seq)} expect=${expect}`);
  }

  console.log('WebSocket replay');
  {
    const since = balls.length ? balls[balls.length - 1].seq - (balls.length > 1 ? 1 : 0) : 0;
    const { ws, balls: live, opened } = openWs('demo', since);
    await opened;
    await sleep(400);
    const ordered = live.every((b, i, a) => i === 0 || a[i - 1].seq < b.seq);
    const onlyGreater = live.every((b) => b.seq > since);
    if (ordered && onlyGreater && live.length >= 1) ok('WS replay sends seq > since in order');
    else fail('WS replay', `since=${since} seqs=${live.map((b) => b.seq)}`);
    const before = live[live.length - 1]?.seq || since;
    const t0 = Date.now();
    await simulate(adminToken);
    const startWait = Date.now();
    while (!live.some((b) => b.seq > before) && Date.now() - startWait < 2000) await sleep(30);
    if (live.some((b) => b.seq > before) && Date.now() - t0 < 1000) ok('live ball after replay within 1s');
    else fail('live after replay', `seqs=${live.map((b) => b.seq)} ms=${Date.now() - t0}`);
    ws.close();
  }

  console.log('Predictions lock + scoring');
  {
    const snap = (await req('/api/matches/demo/balls?since=0')).json.balls;
    const match = (await req('/api/matches/demo')).json.match;
    const innings = match.innings;
    const innBalls = snap.filter((b) => b.innings === innings);
    const currentOver = innBalls.length ? Math.max(...innBalls.map((b) => b.over)) : 0;
    const nextOver = currentOver + 1;
    const body = { innings, over: nextOver, bucket: '6-10' };
    const p1 = await req(`/api/matches/demo/predictions`, { method: 'POST', token: fanToken, body });
    if (p1.status === 201) ok('prediction accepted for unlocked over');
    else fail('prediction create', `status=${p1.status} ${JSON.stringify(p1.json)}`);

    const dup = await req(`/api/matches/demo/predictions`, { method: 'POST', token: fanToken, body });
    if (dup.status === 409 || dup.status === 400) ok(`duplicate prediction => ${dup.status}`);
    else fail('duplicate prediction', `status=${dup.status}`);

    const bad = await req(`/api/matches/demo/predictions`, {
      method: 'POST',
      token: fanToken,
      body: { innings, over: nextOver + 1, bucket: 'nope' },
    });
    if (bad.status === 400) ok('invalid bucket => 400');
    else fail('invalid bucket', `status=${bad.status}`);

    if (currentOver >= 1) {
      const locked = await req(`/api/matches/demo/predictions`, {
        method: 'POST',
        token: fan2Token,
        body: { innings, over: currentOver, bucket: '0-5' },
      });
      if (locked.status === 409 || locked.status === 400) ok(`started over locked => ${locked.status}`);
      else fail('over lock', `status=${locked.status} ${JSON.stringify(locked.json)}`);
    }

    let guard = 0;
    while (legalBallsInOver((await req('/api/matches/demo/balls?since=0')).json.balls, innings, nextOver) < 6 && guard < 40) {
      await simulate(adminToken);
      guard += 1;
    }
    const after = (await req('/api/matches/demo/balls?since=0')).json.balls;
    const runs = overRuns(after, innings, nextOver);
    const actual = bucketOf(runs);
    const pts = expectedPoints('6-10', actual);
    await sleep(200);
    const lb = await req('/api/matches/demo/leaderboard');
    const row = (lb.json?.leaderboard || []).find((r) => r.name === 'Fan One');
    if (lb.status === 200 && row && row.points === pts && Number.isInteger(row.rank)) {
      ok(`over scored (${runs} runs => ${actual}, ${pts} pts) and leaderboard ranked`);
    } else fail('scoring/leaderboard', `runs=${runs} actual=${actual} expectPts=${pts} row=${JSON.stringify(row)}`);

    const afterLock = await req(`/api/matches/demo/predictions`, {
      method: 'POST',
      token: fan2Token,
      body: { innings, over: nextOver, bucket: '0-5' },
    });
    if (afterLock.status === 409 || afterLock.status === 400) ok('completed over locked');
    else fail('completed over lock', `status=${afterLock.status}`);
  }

  console.log('Chat rate limit & moderation');
  {
    const blocked = await req('/api/matches/demo/chat', {
      method: 'POST',
      token: fan2Token,
      body: { text: 'fuck you asshole' },
    });
    if (blocked.status === 422) ok('abusive chat => 422');
    else fail('moderation 422', `status=${blocked.status} ${JSON.stringify(blocked.json)}`);

    const statuses = [];
    for (let i = 0; i < 6; i += 1) {
      const r = await req('/api/matches/demo/chat', {
        method: 'POST',
        token: fanToken,
        body: { text: `legal chat ${i} great shot` },
      });
      statuses.push(r.status);
    }
    const okCount = statuses.filter((s) => s === 201).length;
    const tooMany = statuses.includes(429);
    if (okCount === 5 && statuses[5] === 429 && tooMany) ok('chat 5/10s then 429');
    else fail('chat rate limit', `statuses=${statuses.join(',')}`);
  }

  console.log('Ask the match');
  {
    const { status, json } = await req('/api/matches/demo/ask', {
      method: 'POST',
      body: { question: 'Who is the top scorer?' },
    });
    if (status === 200 && typeof json?.answer === 'string' && json.answer.length > 0) ok('POST /ask returns { answer }');
    else fail('ask', `status=${status} ${JSON.stringify(json)}`);
  }

  console.log('50 concurrent WebSocket clients');
  {
    const snap = (await req('/api/matches/demo/balls?since=0')).json.balls;
    const since = snap[snap.length - 1]?.seq || 0;
    const clients = [];
    for (let i = 0; i < 50; i += 1) clients.push(openWs('demo', since));
    await Promise.all(clients.map((c) => c.opened));
    const t0 = Date.now();
    const sim = await simulate(adminToken);
    const newSeq = sim.json?.ball?.seq;
    const deadline = Date.now() + 1000;
    let received = 0;
    while (Date.now() < deadline) {
      received = clients.filter((c) => c.balls.some((b) => b.seq === newSeq)).length;
      if (received === 50) break;
      await sleep(20);
    }
    const ms = Date.now() - t0;
    if (received === 50 && ms < 1000) ok(`50/50 clients got seq=${newSeq} in ${ms}ms`);
    else fail('fan-out 50', `received=${received}/50 seq=${newSeq} ms=${ms}`);
    for (const c of clients) c.ws.close();
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failures.length) {
    for (const f of failures) console.log(` - ${f.name}: ${f.detail}`);
  }
  if (child) child.kill('SIGTERM');
  process.exit(failed ? 1 : 0);
}

run().catch((err) => {
  console.error(err);
  if (child) child.kill('SIGTERM');
  process.exit(1);
});
