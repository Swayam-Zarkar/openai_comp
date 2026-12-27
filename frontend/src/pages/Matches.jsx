import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { RefreshCw, WifiOff } from 'lucide-react';
import { api } from '../api.js';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

const MATCHES_CACHE_KEY = 'krikbuzz:matches:v1';

function readCachedMatches() {
  try {
    const raw = window.localStorage.getItem(MATCHES_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.matches)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeCachedMatches(matches) {
  try {
    window.localStorage.setItem(
      MATCHES_CACHE_KEY,
      JSON.stringify({ matches, savedAt: Date.now() })
    );
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

function teamFlag(team) {
  const t = String(team || '').toLowerCase();
  if (t.includes('india')) return '🇮🇳';
  if (t.includes('australia')) return '🇦🇺';
  if (t.includes('england')) return '🏴';
  if (t.includes('pakistan')) return '🇵🇰';
  if (t.includes('new zealand')) return '🇳🇿';
  if (t.includes('south africa')) return '🇿🇦';
  return '🏏';
}

export default function Matches() {
  const location = useLocation();
  const [matches, setMatches] = useState(() => readCachedMatches()?.matches || null);
  const [cachedAt, setCachedAt] = useState(() => readCachedMatches()?.savedAt || null);
  const [usingCache, setUsingCache] = useState(() => Boolean(readCachedMatches()?.matches?.length));
  const [isOffline, setIsOffline] = useState(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );
  const [reconnecting, setReconnecting] = useState(false);
  const [error, setError] = useState('');
  const mountedRef = useRef(true);
  const requestIdRef = useRef(0);

  const fetchMatches = useCallback(async ({ showReconnecting = false } = {}) => {
    const reqId = ++requestIdRef.current;
    if (showReconnecting) setReconnecting(true);
    try {
      const data = await api('/api/matches');
      if (!mountedRef.current || reqId !== requestIdRef.current) return;
      const list = Array.isArray(data) ? data : data.matches || [];
      setMatches(list);
      setError('');
      setUsingCache(false);
      setIsOffline(false);
      setCachedAt(Date.now());
      writeCachedMatches(list);
    } catch (err) {
      if (!mountedRef.current || reqId !== requestIdRef.current) return;
      setError(err.message || 'Could not connect to server.');
      setUsingCache((prev) => prev || Boolean(readCachedMatches()?.matches?.length));
    } finally {
      if (mountedRef.current && reqId === requestIdRef.current) {
        setReconnecting(false);
      }
    }
  }, []);

  // Re-run whenever the Matches route is activated (including returning from another route)
  useEffect(() => {
    mountedRef.current = true;
    fetchMatches({ showReconnecting: Boolean(error) });
    return () => {
      mountedRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.key, fetchMatches]);

  // Recover automatically on browser online/offline & tab visibility changes
  useEffect(() => {
    const handleOnline = () => {
      setIsOffline(false);
      setError('');
      fetchMatches({ showReconnecting: true });
    };
    const handleOffline = () => {
      setIsOffline(true);
      setUsingCache(Boolean(matches?.length || readCachedMatches()?.matches?.length));
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        fetchMatches({ showReconnecting: Boolean(error) });
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [fetchMatches, error, matches?.length]);

  const showOfflineBanner = isOffline || (usingCache && Boolean(error));

  return (
    <section className="mx-auto max-w-3xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Live matches</h1>
        <div className="flex items-center gap-2">
          {reconnecting ? (
            <Badge variant="amber">
              <RefreshCw className="h-3 w-3 animate-spin" />
              Reconnecting…
            </Badge>
          ) : null}
          {matches?.length ? (
            <Badge variant="live" className="uppercase tracking-wide">
              <span className="h-1.5 w-1.5 rounded-full bg-live animate-pulse" aria-hidden="true" />
              {matches.length} Live
            </Badge>
          ) : null}
        </div>
      </div>

      {showOfflineBanner ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
          <span className="inline-flex items-center gap-2" role="status">
            <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-400" />
            <span>
              {isOffline
                ? 'Offline — showing cached matches'
                : 'Reconnecting… showing cached matches'}
              {cachedAt
                ? ` (${new Date(cachedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`
                : ''}
            </span>
          </span>
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() => fetchMatches({ showReconnecting: true })}
            disabled={reconnecting}
          >
            Retry
          </Button>
        </div>
      ) : null}

      {error && !matches?.length ? (
        <Card className="border-destructive/40 bg-destructive/15">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm text-[#FCA5A5]" role="alert">
            <span>Could not load matches: {error}</span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => fetchMatches({ showReconnecting: true })}
              disabled={reconnecting}
            >
              {reconnecting ? 'Reconnecting…' : 'Retry'}
            </Button>
          </CardContent>
        </Card>
      ) : null}

      {!error && !matches ? (
        <p className="text-sm text-muted-foreground">Loading matches…</p>
      ) : null}

      {!error && matches && !matches.length ? (
        <p className="text-sm text-muted-foreground">No matches yet.</p>
      ) : null}

      {matches && matches.length > 0 ? (
        <ul className="space-y-3">
          {matches.map((m) => (
            <li key={m.id}>
              <Link to={`/matches/${m.id}`} className="block group">
                <Card className="transition hover:border-primary/60 hover:bg-secondary/70">
                  <CardContent className="p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-lg" aria-hidden="true">
                          {teamFlag(m.teamA)} {teamFlag(m.teamB)}
                        </span>
                        <h2 className="font-semibold text-foreground transition group-hover:text-emerald-300">
                          {m.title}
                        </h2>
                      </div>
                      <Badge variant="live" className="uppercase tracking-wide">
                        <span className="h-1.5 w-1.5 rounded-full bg-live animate-pulse" aria-hidden="true" />
                        {m.status}
                      </Badge>
                    </div>
                    <div className="mt-3 flex flex-wrap items-baseline justify-between gap-2">
                      <p className="font-mono text-2xl font-bold text-foreground tabular-nums">
                        {m.runs} / {m.wickets}
                        <span className="ml-2 text-sm font-normal text-muted-foreground">
                          ({m.overs} ov) · CRR {Number(m.runRate || 0).toFixed(2)}
                        </span>
                      </p>
                      <Badge variant="emerald">
                        {m.battingTeam} batting · Inn {m.innings} →
                      </Badge>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
