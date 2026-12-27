import dotenv from 'dotenv';
import http from 'http';
import mongoose from 'mongoose';
import path from 'path';
import { fileURLToPath } from 'url';

dotenv.config({ path: path.join(path.dirname(fileURLToPath(import.meta.url)), '../.env') });
import app from './app.js';
import { connectWithRetry, formatErrorSummary, isMongoNetworkError } from './lib/db.js';
import { broadcast } from './lib/hub.js';
import { seedAdminAndDemo } from './lib/seed.js';
import { startSimulator } from './lib/simulator.js';
import { MATCH_EVENTS_CHANNEL, subscribeEvents } from './redis.js';
import { attachWebSocket } from './ws.js';

const PORT = Number(process.env.PORT || 3001);
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/krikbuzz';

// Process-level safety nets for transient DNS / network / Atlas drops
process.on('unhandledRejection', (reason) => {
  console.error('Unhandled rejection:', formatErrorSummary(reason));
});

process.on('uncaughtException', (err) => {
  console.error('Uncaught exception:', formatErrorSummary(err));
  if (isMongoNetworkError(err)) {
    console.warn('Transient network/DNS error caught — keeping process alive');
    return;
  }
  if (err?.code === 'EADDRINUSE') {
    process.exit(1);
  }
});

async function main() {
  mongoose.set('strictQuery', true);

  const server = http.createServer(app);
  const wss = attachWebSocket(server);
  await subscribeEvents(MATCH_EVENTS_CHANNEL, (event) => {
    if (!event?.matchId) return;
    broadcast(event.matchId, event);
  });

  server.listen(PORT, () => {
    console.log(`Krikbuzz Live API + WS on http://localhost:${PORT}`);
    console.log('WebSocket path: /ws?matchId=demo&since=0');

    // Start MongoDB connection + seeding in background without blocking HTTP/WS startup
    connectWithRetry(MONGODB_URI, { onConnected: seedAdminAndDemo });

    if (process.env.RUN_SIMULATOR !== 'false') {
      startSimulator('demo', { getClientCount: () => wss.clients.size });
    } else {
      console.log('Ball simulator skipped (RUN_SIMULATOR=false)');
    }
  });
}

main().catch((err) => {
  console.error('Fatal startup error:', formatErrorSummary(err));
  process.exit(1);
});
