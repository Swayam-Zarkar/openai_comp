/** In-memory match rooms. Each socket may supply a handler for gap-free replay. */
const rooms = new Map();

export function subscribe(matchId, ws, handler) {
  if (!rooms.has(matchId)) rooms.set(matchId, new Set());
  rooms.get(matchId).add(ws);
  ws._matchId = matchId;
  ws._handler = handler;
}

export function unsubscribe(ws) {
  const matchId = ws._matchId;
  if (!matchId) return;
  const set = rooms.get(matchId);
  if (!set) return;
  set.delete(ws);
  if (set.size === 0) rooms.delete(matchId);
}

export function broadcast(matchId, payload) {
  const set = rooms.get(matchId);
  if (!set || set.size === 0) return;
  const data = JSON.stringify(payload);
  for (const client of set) {
    if (client.readyState !== 1) continue;
    if (typeof client._handler === 'function') {
      client._handler(payload);
    } else {
      client.send(data);
    }
  }
}

export function roomSize(matchId) {
  return rooms.get(matchId)?.size || 0;
}
