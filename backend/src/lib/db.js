import mongoose from 'mongoose';

export const DB_UNAVAILABLE_MESSAGE = 'Database temporarily unavailable. Please retry.';

const TRANSIENT_ERROR_NAMES = new Set([
  'MongoServerSelectionError',
  'MongoNetworkError',
  'MongoNetworkTimeoutError',
  'MongooseServerSelectionError',
  'MongoNotConnectedError',
  'MongoExpiredSessionError',
  'MongoWaitQueueTimeoutError',
]);

const TRANSIENT_ERROR_CODES = new Set([
  'ENOTFOUND',
  'ECONNRESET',
  'ECONNREFUSED',
  'ETIMEDOUT',
  'EHOSTUNREACH',
  'EAI_AGAIN',
  'EPIPE',
]);

let listenersAttached = false;
let connectPromise = null;
let retryTimer = null;
let retryAttempt = 0;
let seeded = false;

export function isDbConnected() {
  return mongoose.connection.readyState === 1;
}

export function isMongoNetworkError(err) {
  if (!err) return false;
  if (TRANSIENT_ERROR_NAMES.has(err.name)) return true;
  if (err.code && TRANSIENT_ERROR_CODES.has(String(err.code))) return true;
  const cause = err.cause;
  if (cause && (TRANSIENT_ERROR_NAMES.has(cause.name) || TRANSIENT_ERROR_CODES.has(String(cause.code)))) {
    return true;
  }
  const msg = String(err.message || '');
  return /ECONNRESET|ENOTFOUND|ETIMEDOUT|EAI_AGAIN|ECONNREFUSED|Server selection timed out|Client must be connected|Topology is closed|buffering timed out/i.test(
    msg
  );
}

export function formatErrorSummary(err) {
  if (!err) return 'Unknown error';
  const parts = [];
  if (err.name) parts.push(err.name);
  if (err.code) parts.push(`code=${err.code}`);
  if (err.hostname) parts.push(`hostname=${err.hostname}`);
  if (err.syscall) parts.push(`syscall=${err.syscall}`);
  const msg = err.message || String(err);
  if (msg) parts.push(msg);
  return parts.join(' | ');
}

export function asyncHandler(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

export function requireDb(_req, res, next) {
  if (!isDbConnected()) {
    return res.status(503).json({ error: DB_UNAVAILABLE_MESSAGE });
  }
  next();
}

export function attachDbListeners({ onReconnect } = {}) {
  if (listenersAttached) return;
  listenersAttached = true;

  mongoose.connection.on('connected', () => {
    retryAttempt = 0;
    console.log('MongoDB connected');
  });

  mongoose.connection.on('reconnected', () => {
    retryAttempt = 0;
    console.log('MongoDB reconnected');
    if (typeof onReconnect === 'function') {
      Promise.resolve(onReconnect()).catch((err) => {
        console.error('MongoDB post-reconnect hook failed:', formatErrorSummary(err));
      });
    }
  });

  mongoose.connection.on('disconnected', () => {
    console.warn('MongoDB disconnected — server staying up and will retry');
  });

  mongoose.connection.on('error', (err) => {
    console.error('MongoDB connection error:', formatErrorSummary(err));
  });
}

function nextBackoffMs() {
  const schedule = [2000, 4000, 8000, 15000, 30000];
  const delay = schedule[Math.min(retryAttempt, schedule.length - 1)];
  retryAttempt += 1;
  return delay;
}

export function connectWithRetry(uri, { onConnected } = {}) {
  attachDbListeners({
    onReconnect: async () => {
      if (!seeded && typeof onConnected === 'function') {
        await onConnected();
        seeded = true;
      }
    },
  });

  const attempt = async () => {
    if (isDbConnected()) {
      if (!seeded && typeof onConnected === 'function') {
        try {
          await onConnected();
          seeded = true;
        } catch (err) {
          console.error('MongoDB seed failed:', formatErrorSummary(err));
        }
      }
      return;
    }

    if (connectPromise) return connectPromise;

    connectPromise = mongoose
      .connect(uri, {
        serverSelectionTimeoutMS: 5000,
        connectTimeoutMS: 10000,
        socketTimeoutMS: 45000,
      })
      .then(async () => {
        retryAttempt = 0;
        if (!seeded && typeof onConnected === 'function') {
          try {
            await onConnected();
            seeded = true;
          } catch (err) {
            console.error('MongoDB seed failed:', formatErrorSummary(err));
          }
        }
      })
      .catch((err) => {
        const delay = nextBackoffMs();
        console.error(
          `MongoDB connect failed (${formatErrorSummary(err)}) — retrying in ${delay / 1000}s`
        );
        if (retryTimer) clearTimeout(retryTimer);
        retryTimer = setTimeout(() => {
          retryTimer = null;
          attempt();
        }, delay);
      })
      .finally(() => {
        connectPromise = null;
      });

    return connectPromise;
  };

  // Non-blocking background start so HTTP + WS always come up promptly
  attempt();
}
