import { WebSocketServer } from 'ws';
import Ball from './models/Ball.js';
import Match from './models/Match.js';
import { serializeBall } from './lib/cricket.js';
import { formatErrorSummary, isDbConnected } from './lib/db.js';
import { subscribe, unsubscribe } from './lib/hub.js';
import { computeScorecard } from './lib/scorecard.js';

export function attachWebSocket(server) {
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', async (ws, req) => {
    try {
      if (!isDbConnected()) {
        ws.close(1013, 'Database temporarily unavailable');
        return;
      }
      const url = new URL(req.url, 'http://localhost');
      const matchId = url.searchParams.get('matchId') || 'demo';
      const sinceRaw = Number(url.searchParams.get('since') ?? 0);
      const since = Number.isFinite(sinceRaw) ? sinceRaw : 0;
      const useBatch = url.searchParams.get('batch') === '1';

      const match = await Match.findById(matchId).lean();
      if (!match) {
        ws.close(4404, 'Match not found');
        return;
      }

      const sentBalls = new Set();
      let flushing = true;
      const pending = [];

      const deliver = (payload) => {
        if (!payload) return;
        if (payload.type === 'ball') {
          if (sentBalls.has(payload.seq)) return;
          sentBalls.add(payload.seq);
        }
        if (ws.readyState === 1) ws.send(JSON.stringify(payload));
      };

      const onLive = (payload) => {
        if (flushing) pending.push(payload);
        else deliver(payload);
      };

      const replay = await Ball.find({ matchId, seq: { $gt: since } })
        .sort({ seq: 1 })
        .lean();

      subscribe(matchId, ws, onLive);

      const maxReplay = replay.length ? replay[replay.length - 1].seq : since;
      const catchup = await Ball.find({ matchId, seq: { $gt: maxReplay } })
        .sort({ seq: 1 })
        .lean();

      const combined = [];
      for (const b of replay) {
        if (!sentBalls.has(b.seq)) {
          sentBalls.add(b.seq);
          combined.push(serializeBall(b));
        }
      }
      for (const b of catchup) {
        if (!sentBalls.has(b.seq)) {
          sentBalls.add(b.seq);
          combined.push(serializeBall(b));
        }
      }

      const finalSeq = sentBalls.size ? Math.max(...sentBalls) : since;

      if (useBatch) {
        // Atomic batched replay: send all missed deliveries in a single frame
        if (combined.length > 0 && ws.readyState === 1) {
          ws.send(
            JSON.stringify({
              type: 'balls',
              matchId,
              seq: finalSeq,
              balls: combined,
            })
          );
        }
      } else {
        // Synchronous individual delivery frames (no pacing/delay) for contract compatibility
        for (const payload of combined) {
          if (ws.readyState === 1) ws.send(JSON.stringify(payload));
        }
      }

      const scorecard = await computeScorecard(matchId).catch(() => null);
      if (scorecard && ws.readyState === 1) {
        ws.send(JSON.stringify({ type: 'scorecard', matchId, seq: finalSeq, scorecard }));
      }

      flushing = false;
      for (const p of pending) deliver(p);
      pending.length = 0;
    } catch (err) {
      console.error('ws connection failed:', formatErrorSummary(err));
      ws.close(1011, 'Internal error');
      return;
    }

    ws.on('pong', () => {
      ws.isAlive = true;
    });
    ws.on('close', () => unsubscribe(ws));
    ws.on('error', () => unsubscribe(ws));
  });

  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (ws.isAlive === false) {
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      ws.ping();
    }
  }, 30000);

  wss.on('close', () => clearInterval(heartbeat));
  return wss;
}
