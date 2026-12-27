const chatHits = new Map();

/** Max 5 chat messages per 10 seconds per user. Returns true if allowed. */
export function allowChat(userId) {
  const now = Date.now();
  const windowMs = 10_000;
  const max = 5;
  const key = String(userId);
  const recent = (chatHits.get(key) || []).filter((t) => now - t < windowMs);
  if (recent.length >= max) {
    chatHits.set(key, recent);
    return false;
  }
  recent.push(now);
  chatHits.set(key, recent);
  return true;
}
