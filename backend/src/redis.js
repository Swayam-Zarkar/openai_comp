import Redis from 'ioredis';
import { broadcast } from './lib/hub.js';

export const MATCH_EVENTS_CHANNEL = 'match:events';

let initialized = false;
let pub = null;
let sub = null;
let messageListenerAttached = false;
const channelHandlers = new Map();

function getRedisUrl() {
  return (process.env.REDIS_URL || '').trim();
}

function initClients() {
  const url = getRedisUrl();
  if (!url) return false;
  if (initialized && pub && sub) return true;

  initialized = true;
  const pubOptions = {
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false,
    retryStrategy(times) {
      return Math.min(times * 500, 5000);
    },
  };
  const subOptions = {
    maxRetriesPerRequest: null,
    enableOfflineQueue: true,
    retryStrategy(times) {
      return Math.min(times * 500, 5000);
    },
  };

  pub = new Redis(url, pubOptions);
  sub = new Redis(url, subOptions);

  pub.on('error', (err) => {
    console.error('Redis pub error:', err?.message || err);
  });
  sub.on('error', (err) => {
    console.error('Redis sub error:', err?.message || err);
  });
  pub.on('ready', () => {
    console.log('Redis pub client ready');
  });
  sub.on('ready', () => {
    console.log('Redis sub client ready');
  });

  if (!messageListenerAttached) {
    messageListenerAttached = true;
    sub.on('message', (channel, raw) => {
      const handlers = channelHandlers.get(channel);
      if (!handlers || handlers.size === 0) return;
      let parsed;
      try {
        parsed = JSON.parse(raw);
      } catch (err) {
        console.error('Redis message parse error:', err?.message || err);
        return;
      }
      for (const fn of handlers) {
        try {
          fn(parsed);
        } catch (err) {
          console.error('Redis message handler error:', err?.message || err);
        }
      }
    });
  }

  return true;
}

/**
 * Publish an event payload to a Redis Pub/Sub channel.
 * Falls back directly to local WebSocket broadcast when REDIS_URL is unset or Redis is not ready.
 */
export async function publishEvent(channel, payload, fallbackBroadcast = broadcast) {
  const localFallback = () => {
    if (typeof fallbackBroadcast === 'function' && payload?.matchId) {
      fallbackBroadcast(payload.matchId, payload);
    }
  };

  if (!initClients() || !pub || pub.status !== 'ready') {
    localFallback();
    return false;
  }

  try {
    await pub.publish(channel, JSON.stringify(payload));
    return true;
  } catch (err) {
    console.error(`Redis publish failed (${channel}):`, err?.message || err);
    localFallback();
    return false;
  }
}

/**
 * Subscribe the Redis sub client to a channel and invoke onMessage(parsedPayload) for each event.
 * Safe no-op in single-instance mode when REDIS_URL is missing/empty.
 */
export async function subscribeEvents(channel, onMessage) {
  if (!initClients() || !sub) {
    console.log('Redis disabled (REDIS_URL not set) — running in single-instance WS mode');
    return false;
  }

  if (!channelHandlers.has(channel)) {
    channelHandlers.set(channel, new Set());
  }
  channelHandlers.get(channel).add(onMessage);

  try {
    if (sub.status === 'ready') {
      await sub.subscribe(channel);
      console.log(`Subscribed to Redis channel: ${channel}`);
    } else {
      sub.subscribe(channel).then(
        () => console.log(`Subscribed to Redis channel: ${channel}`),
        (err) => console.error(`Redis subscribe failed (${channel}):`, err?.message || err)
      );
    }
    return true;
  } catch (err) {
    console.error(`Redis subscribe failed (${channel}):`, err?.message || err);
    return false;
  }
}

export function isRedisEnabled() {
  return Boolean(getRedisUrl());
}

export function getRedisClients() {
  initClients();
  return { pub, sub };
}
