import { formatErrorSummary, isDbConnected } from './db.js';
import { emitNextBall } from './emitBall.js';
import { roomSize } from './hub.js';

let timer = null;
let warnedDisconnected = false;
let pausedNoViewers = false;

export function startSimulator(matchId = 'demo', { getClientCount } = {}) {
  if (process.env.RUN_SIMULATOR === 'false') {
    console.log('Ball simulator disabled (RUN_SIMULATOR=false)');
    return;
  }
  if (process.env.SIMULATOR_ENABLED === 'false') {
    console.log('Ball simulator disabled (SIMULATOR_ENABLED=false)');
    return;
  }
  const ms = Number(process.env.SIMULATOR_INTERVAL_MS || 3000);
  const interval = Math.max(1000, ms);
  const countClients =
    typeof getClientCount === 'function' ? getClientCount : () => roomSize(matchId);

  if (timer) clearInterval(timer);
  pausedNoViewers = false;
  warnedDisconnected = false;

  timer = setInterval(async () => {
    const clients = countClients();
    if (clients === 0) {
      if (!pausedNoViewers) {
        pausedNoViewers = true;
        console.log(`Simulator paused for match=${matchId} — no active WebSocket clients`);
      }
      return;
    }
    if (pausedNoViewers) {
      pausedNoViewers = false;
      console.log(`Simulator resumed for match=${matchId} — ${clients} active WebSocket client(s)`);
    }

    if (!isDbConnected()) {
      if (!warnedDisconnected) {
        warnedDisconnected = true;
        console.warn('Simulator pausing ticks — MongoDB disconnected');
      }
      return;
    }
    warnedDisconnected = false;
    try {
      await emitNextBall(matchId);
    } catch (err) {
      console.error('Simulator tick failed (skipping):', formatErrorSummary(err));
    }
  }, interval);
  console.log(`Demo match simulator running every ${interval}ms (viewer-gated)`);
}

export function stopSimulator() {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
  pausedNoViewers = false;
  warnedDisconnected = false;
}
