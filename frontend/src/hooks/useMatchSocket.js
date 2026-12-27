import { useEffect, useRef, useState } from 'react';
import { api, wsUrl } from '../api.js';

const MAX_CACHED_BALLS = 30;

function cacheKey(matchId) {
  return `krikbuzz:cache:v1:${matchId}`;
}

function readCache(matchId) {
  try {
    const raw = window.localStorage.getItem(cacheKey(matchId));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeCache(matchId, snapshot) {
  try {
    window.localStorage.setItem(cacheKey(matchId), JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

function dedupeAndSortBalls(list) {
  const bySeq = new Map();
  for (const ball of list) {
    if (!ball || !Number.isFinite(ball.seq)) continue;
    const prev = bySeq.get(ball.seq);
    bySeq.set(
      ball.seq,
      prev
        ? {
            ...prev,
            ...ball,
            commentary: ball.commentary ?? prev.commentary,
            scoreboard: ball.scoreboard || prev.scoreboard,
            scorecard: ball.scorecard || prev.scorecard,
          }
        : ball
    );
  }
  return [...bySeq.values()].sort((a, b) => a.seq - b.seq);
}

/**
 * Returns true if candidate scoreboard is at or ahead of the current match snapshot.
 * Prevents replayed older balls from overwriting a newer snapshot fetched on reconnect.
 */
function isScoreboardForward(candidate, current) {
  if (!candidate) return false;
  if (!current) return true;

  const candCycle = Number(candidate.matchCycle || 1);
  const currCycle = Number(current.matchCycle || 1);
  if (candCycle !== currCycle) return candCycle > currCycle;

  const candInn = Number(candidate.innings || 1);
  const currInn = Number(current.innings || 1);
  if (candInn !== currInn) return candInn > currInn;

  const candLegal = Number(candidate.legalBalls ?? -1);
  const currLegal = Number(current.legalBalls ?? -1);
  if (candLegal >= 0 && currLegal >= 0 && candLegal !== currLegal) {
    return candLegal > currLegal;
  }

  const candRuns = Number(candidate.runs ?? 0);
  const currRuns = Number(current.runs ?? 0);
  if (candRuns !== currRuns) return candRuns > currRuns;

  const candWkts = Number(candidate.wickets ?? 0);
  const currWkts = Number(current.wickets ?? 0);
  return candWkts >= currWkts;
}

export function useMatchSocket(matchId) {
  const [match, setMatch] = useState(null);
  const [balls, setBalls] = useState([]);
  const [chats, setChats] = useState([]);
  const [scorecard, setScorecard] = useState(null);
  const [connected, setConnected] = useState(false);
  const [usingCache, setUsingCache] = useState(false);
  const [cachedAt, setCachedAt] = useState(null);
  const [isOffline, setIsOffline] = useState(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );
  const [error, setError] = useState('');

  const lastSeq = useRef(0);
  const scorecardSeq = useRef(0);
  const ballsRef = useRef([]);
  const matchRef = useRef(null);
  const scorecardRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    let ws = null;
    let retryTimer = null;
    let bootstrapRetryTimer = null;
    let bootstrapped = false;
    let hasOpenedOnce = false;
    let reconnecting = false;

    lastSeq.current = 0;
    scorecardSeq.current = 0;
    ballsRef.current = [];
    matchRef.current = null;
    scorecardRef.current = null;

    setChats([]);
    setError('');
    setConnected(false);

    // 1. Hydrate immediately from last-known localStorage snapshot if available
    const cached = readCache(matchId);
    const hasCache = Boolean(cached && (cached.match || cached.scorecard));
    if (hasCache) {
      const cachedBalls = Array.isArray(cached.balls)
        ? dedupeAndSortBalls(cached.balls).slice(-MAX_CACHED_BALLS)
        : [];
      const cachedSeq = Number(
        cached.lastSeq || cachedBalls.reduce((max, b) => Math.max(max, b.seq || 0), 0)
      );
      matchRef.current = cached.match || null;
      scorecardRef.current = cached.scorecard || null;
      ballsRef.current = cachedBalls;
      lastSeq.current = cachedSeq;
      scorecardSeq.current = cachedSeq;

      setMatch(cached.match || null);
      setScorecard(cached.scorecard || null);
      setBalls(cachedBalls);
      setUsingCache(true);
      setCachedAt(cached.savedAt || null);
    } else {
      setMatch(null);
      setScorecard(null);
      setBalls([]);
      setUsingCache(false);
      setCachedAt(null);
    }

    function persistSnapshot() {
      const savedAt = Date.now();
      writeCache(matchId, {
        match: matchRef.current,
        scorecard: scorecardRef.current,
        balls: ballsRef.current.slice(-MAX_CACHED_BALLS),
        lastSeq: lastSeq.current,
        savedAt,
      });
      setCachedAt(savedAt);
    }

    function mergeScoreboard(prev, sb) {
      if (!sb) return prev;
      const base = prev || { id: matchId };
      return {
        ...base,
        runs: sb.runs,
        wickets: sb.wickets,
        legalBalls: sb.legalBalls ?? base.legalBalls,
        overs: sb.overs,
        runRate: sb.runRate,
        innings: sb.innings,
        matchCycle: sb.matchCycle ?? base.matchCycle,
        battingTeam: sb.battingTeam || base.battingTeam,
        bowlingTeam: sb.bowlingTeam || base.bowlingTeam,
        striker: sb.striker || base.striker,
        nonStriker: sb.nonStriker || base.nonStriker,
        bowler: sb.bowler || base.bowler,
        target: sb.target !== undefined ? sb.target : base.target,
      };
    }

    function scheduleBootstrapRetry() {
      if (cancelled || bootstrapRetryTimer) return;
      bootstrapRetryTimer = setTimeout(() => {
        bootstrapRetryTimer = null;
        if (!cancelled && !bootstrapped) {
          bootstrap();
        }
      }, 3000);
    }

    function scheduleReconnect() {
      if (cancelled || retryTimer) return;
      retryTimer = setTimeout(() => {
        retryTimer = null;
        if (!cancelled) reconnectWithSnapshot();
      }, 1200);
    }

    async function bootstrap() {
      try {
        const [m, b, c, sc] = await Promise.all([
          api(`/api/matches/${matchId}`),
          api(`/api/matches/${matchId}/balls?since=0`),
          api(`/api/matches/${matchId}/chat`).catch(() => ({ messages: [] })),
          api(`/api/matches/${matchId}/scorecard`).catch(() => null),
        ]);
        if (cancelled) return;

        const list = dedupeAndSortBalls(b.balls || []);
        const maxSeq = list.reduce((max, ball) => Math.max(max, ball.seq), 0);
        const latestBall = list.length ? list[list.length - 1] : null;

        let initialMatch = m.match;
        if (
          latestBall?.scoreboard &&
          latestBall.scoreboard.innings === initialMatch.innings &&
          (latestBall.scoreboard.matchCycle || 1) === (initialMatch.matchCycle || 1) &&
          isScoreboardForward(latestBall.scoreboard, initialMatch)
        ) {
          initialMatch = mergeScoreboard(initialMatch, latestBall.scoreboard);
        }

        matchRef.current = initialMatch;
        ballsRef.current = list;
        lastSeq.current = maxSeq;
        setMatch(initialMatch);
        setBalls(list);
        setChats(c.messages || []);

        if (sc) {
          scorecardRef.current = sc;
          scorecardSeq.current = maxSeq;
          setScorecard(sc);
        }

        bootstrapped = true;
        if (bootstrapRetryTimer) {
          clearTimeout(bootstrapRetryTimer);
          bootstrapRetryTimer = null;
        }
        setUsingCache(false);
        setIsOffline(false);
        setError('');
        persistSnapshot();
        openSocket();
      } catch (err) {
        if (cancelled) return;
        if (matchRef.current || scorecardRef.current) {
          // Stay on cached score while offline / API unreachable and retry in background
          setUsingCache(true);
          setError('');
        } else {
          setError(err.message);
        }
        scheduleBootstrapRetry();
      }
    }

    function sleep(ms) {
      return new Promise((resolve) => setTimeout(resolve, ms));
    }

    async function fetchBallsWithRetry(sinceSeq, attempts = 3) {
      let lastErr;
      for (let i = 0; i < attempts; i += 1) {
        if (cancelled) return { balls: [] };
        try {
          return await api(`/api/matches/${matchId}/balls?since=${sinceSeq}`);
        } catch (err) {
          lastErr = err;
          // Retry briefly on HTTP 503 (DB temporarily unavailable) or transient network errors
          const retryable = !err?.status || err.status === 503 || err.status === 502 || err.status === 504;
          if (!retryable || i === attempts - 1) throw err;
          await sleep(i === 0 ? 700 : 1400);
        }
      }
      throw lastErr;
    }

    function applyBallsBatch(batch) {
      if (!Array.isArray(batch) || batch.length === 0) return { highestSeq: lastSeq.current, latestBall: null };
      const prevLastSeq = lastSeq.current;
      const merged = dedupeAndSortBalls([...ballsRef.current, ...batch]);
      const highestSeq = merged.reduce((max, item) => Math.max(max, item.seq || 0), prevLastSeq);
      const latestBall = merged[merged.length - 1] || null;

      ballsRef.current = merged;
      setBalls(merged);
      lastSeq.current = highestSeq;

      if (latestBall?.scoreboard && isScoreboardForward(latestBall.scoreboard, matchRef.current)) {
        const updated = mergeScoreboard(matchRef.current, latestBall.scoreboard);
        matchRef.current = updated;
        setMatch(updated);
      }

      if (latestBall?.scorecard && highestSeq >= scorecardSeq.current) {
        scorecardRef.current = latestBall.scorecard;
        scorecardSeq.current = highestSeq;
        setScorecard(latestBall.scorecard);
      }

      if (highestSeq >= prevLastSeq) {
        setUsingCache(false);
        persistSnapshot();
      }
      return { highestSeq, latestBall };
    }

    /**
     * Atomically catch up on reconnect: fetch the latest match snapshot,
     * scorecard, and missed balls (?since=<lastSeq>, retrying briefly on 503)
     * BEFORE opening the WebSocket, merge balls in a single setBalls update,
     * advance lastSeq.current to the highest seq in that merged batch, keep
     * match guarded by isScoreboardForward, then open /ws?matchId=...&since=<lastSeq>&batch=1.
     */
    async function reconnectWithSnapshot() {
      if (cancelled || reconnecting) return;
      reconnecting = true;
      if (retryTimer) {
        clearTimeout(retryTimer);
        retryTimer = null;
      }

      const sinceSeq = lastSeq.current;
      let catchupSucceeded = false;
      try {
        const [m, sc, b] = await Promise.all([
          api(`/api/matches/${matchId}`),
          api(`/api/matches/${matchId}/scorecard`).catch(() => null),
          fetchBallsWithRetry(sinceSeq, 3),
        ]);
        if (cancelled) return;

        const batch = Array.isArray(b?.balls) ? b.balls : [];
        let highestSeq = lastSeq.current;
        let latestBall = null;
        if (batch.length > 0) {
          const merged = dedupeAndSortBalls([...ballsRef.current, ...batch]);
          highestSeq = merged.reduce((max, item) => Math.max(max, item.seq || 0), highestSeq);
          latestBall = merged[merged.length - 1] || null;
          ballsRef.current = merged;
          setBalls(merged);
          lastSeq.current = highestSeq;
        }

        if (m?.match) {
          let nextMatch = m.match;
          if (
            latestBall?.scoreboard &&
            latestBall.scoreboard.innings === nextMatch.innings &&
            (latestBall.scoreboard.matchCycle || 1) === (nextMatch.matchCycle || 1) &&
            isScoreboardForward(latestBall.scoreboard, nextMatch)
          ) {
            nextMatch = mergeScoreboard(nextMatch, latestBall.scoreboard);
          }

          if (isScoreboardForward(nextMatch, matchRef.current)) {
            matchRef.current = nextMatch;
            setMatch(nextMatch);
          }
        }

        if (sc) {
          const prevSc = scorecardRef.current;
          const scCycle = Number(sc.matchCycle || 1);
          const prevCycle = Number(prevSc?.matchCycle || 1);
          const scInn = Number(sc.currentInnings || 1);
          const prevInn = Number(prevSc?.currentInnings || 1);
          const scorecardIsNewer =
            !prevSc ||
            highestSeq >= scorecardSeq.current ||
            scCycle > prevCycle ||
            (scCycle === prevCycle && scInn > prevInn);

          if (scorecardIsNewer) {
            scorecardRef.current = sc;
            scorecardSeq.current = Math.max(scorecardSeq.current, highestSeq);
            setScorecard(sc);
          }
        }

        catchupSucceeded = true;
        setUsingCache(false);
        setIsOffline(false);
        setError('');
        persistSnapshot();
      } catch {
        // HTTP catch-up (e.g. 503 or offline) failed after retries — retry reconnect instead of opening stale WS
        if (!cancelled) {
          setUsingCache(Boolean(matchRef.current || scorecardRef.current));
          scheduleReconnect();
        }
      } finally {
        reconnecting = false;
        if (!cancelled && catchupSucceeded) {
          openSocket(lastSeq.current);
        }
      }
    }

    function applyBall(ball) {
      if (!ball || !Number.isFinite(ball.seq)) return;
      const prevLastSeq = lastSeq.current;
      const next = dedupeAndSortBalls([...ballsRef.current, ball]);
      const highestSeq = next.reduce((max, b) => Math.max(max, b.seq || 0), prevLastSeq);

      ballsRef.current = next;
      setBalls(next);
      lastSeq.current = highestSeq;

      // Never allow an older replayed ball to overwrite a newer scoreboard snapshot
      const shouldUpdateScoreboard =
        ball.seq >= prevLastSeq &&
        ball.scoreboard &&
        isScoreboardForward(ball.scoreboard, matchRef.current);

      if (shouldUpdateScoreboard) {
        const updated = mergeScoreboard(matchRef.current, ball.scoreboard);
        matchRef.current = updated;
        setMatch(updated);
      }

      if (ball.scorecard && ball.seq >= scorecardSeq.current) {
        scorecardRef.current = ball.scorecard;
        scorecardSeq.current = ball.seq;
        setScorecard(ball.scorecard);
      }

      if (ball.seq >= prevLastSeq) {
        setUsingCache(false);
        persistSnapshot();
      }
    }

    function openSocket(sinceArg = lastSeq.current) {
      if (cancelled) return;
      if (retryTimer) {
        clearTimeout(retryTimer);
        retryTimer = null;
      }
      if (ws) {
        ws.onopen = null;
        ws.onclose = null;
        ws.onerror = null;
        ws.onmessage = null;
        ws.close();
      }

      const sinceSeq = Math.max(0, lastSeq.current, Number(sinceArg) || 0);
      lastSeq.current = sinceSeq;
      const socket = new WebSocket(`${wsUrl(matchId, sinceSeq)}&batch=1`);
      ws = socket;

      socket.onopen = () => {
        if (cancelled || ws !== socket) return;
        hasOpenedOnce = true;
        setConnected(true);
        setIsOffline(false);
        setError('');
      };

      socket.onclose = () => {
        if (cancelled || ws !== socket) return;
        setConnected(false);
        if (hasOpenedOnce) {
          scheduleReconnect();
        } else {
          // Initial connect failed; retry opening shortly
          retryTimer = setTimeout(() => {
            retryTimer = null;
            if (!cancelled) reconnectWithSnapshot();
          }, 1200);
        }
      };

      socket.onerror = () => {
        if (ws === socket) socket.close();
      };

      socket.onmessage = (ev) => {
        if (cancelled || ws !== socket) return;
        let msg;
        try {
          msg = JSON.parse(ev.data);
        } catch {
          return;
        }
        if (msg.type === 'balls' && Array.isArray(msg.balls)) {
          applyBallsBatch(msg.balls);
        } else if (msg.type === 'ball') {
          applyBall(msg);
        } else if (msg.type === 'scorecard' && msg.scorecard) {
          const seq = Number(msg.seq ?? 0);
          if (seq >= scorecardSeq.current) {
            scorecardSeq.current = seq;
            lastSeq.current = Math.max(lastSeq.current, seq);
            scorecardRef.current = msg.scorecard;
            setScorecard(msg.scorecard);
            setUsingCache(false);
            persistSnapshot();
          }
        } else if (msg.type === 'commentary') {
          let changed = false;
          const updatedBalls = ballsRef.current.map((b) => {
            if (b.seq === msg.seq) {
              changed = true;
              return { ...b, commentary: msg.commentary };
            }
            return b;
          });
          if (changed) {
            ballsRef.current = updatedBalls;
            setBalls(updatedBalls);
            persistSnapshot();
          }
        } else if (msg.type === 'chat') {
          setChats((prev) => [...prev.filter((c) => c.id !== msg.id), msg]);
        }
      };
    }

    const handleOnline = () => {
      if (cancelled) return;
      setIsOffline(false);
      setError('');
      if (!bootstrapped) {
        bootstrap();
      } else {
        reconnectWithSnapshot();
      }
    };

    const handleOffline = () => {
      if (cancelled) return;
      setIsOffline(true);
      setConnected(false);
      if (matchRef.current || scorecardRef.current) {
        setUsingCache(true);
      }
    };

    const handleVisibility = () => {
      if (cancelled || document.visibilityState !== 'visible') return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      if (!bootstrapped) {
        bootstrap();
      } else if (!ws || ws.readyState !== WebSocket.OPEN) {
        reconnectWithSnapshot();
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('visibilitychange', handleVisibility);

    bootstrap();
    return () => {
      cancelled = true;
      setConnected(false);
      if (retryTimer) clearTimeout(retryTimer);
      if (bootstrapRetryTimer) clearTimeout(bootstrapRetryTimer);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibility);
      if (ws) {
        ws.onopen = null;
        ws.onclose = null;
        ws.onerror = null;
        ws.onmessage = null;
        ws.close();
      }
    };
  }, [matchId]);

  return { match, balls, chats, scorecard, connected, usingCache, cachedAt, isOffline, error, lastSeq };
}
