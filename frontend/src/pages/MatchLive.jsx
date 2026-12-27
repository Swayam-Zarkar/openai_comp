import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  MessageSquare,
  Mic,
  Radio,
  Send,
  ShieldCheck,
  Sparkles,
  Table2,
  Target,
  Trophy,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { api } from '../api.js';
import { useAuth } from '../AuthContext.jsx';
import ScorecardPanel from '../components/ScorecardPanel.jsx';
import { useMatchSocket } from '../hooks/useMatchSocket.js';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';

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

function formatBallOver(ball) {
  if (ball.scoreboard?.overs) return ball.scoreboard.overs;
  const completed = Math.max(0, (ball.over || 1) - 1);
  if (ball.legalBallInOver >= 6) return `${completed + 1}.0`;
  return `${completed}.${ball.legalBallInOver || 0}`;
}

function getBallMeta(ball) {
  if (ball.isWicket) {
    return {
      label: `WICKET (${ball.wicketType || 'out'})`,
      pill: 'W',
      variant: 'live',
      circleCls: 'border-live/60 bg-live/20 text-[#FF6B63]',
    };
  }
  const total = (ball.runs || 0) + (ball.extras || 0);
  if (ball.extraType === 'wide') {
    return {
      label: `${total} WIDE`,
      pill: `${total}wd`,
      variant: 'amber',
      circleCls: 'border-amber-500/50 bg-amber-500/15 text-amber-300',
    };
  }
  if (ball.extraType === 'noball') {
    return {
      label: `${total} NO-BALL`,
      pill: `${total}nb`,
      variant: 'amber',
      circleCls: 'border-amber-500/50 bg-amber-500/15 text-amber-300',
    };
  }
  if (ball.extraType === 'bye') {
    return {
      label: `${ball.extras} BYE${ball.extras === 1 ? '' : 'S'}`,
      pill: `${ball.extras}b`,
      variant: 'blue',
      circleCls: 'border-sky-400/50 bg-sky-500/15 text-sky-300',
    };
  }
  if (ball.extraType === 'legbye') {
    return {
      label: `${ball.extras} LEG-BYE${ball.extras === 1 ? '' : 'S'}`,
      pill: `${ball.extras}lb`,
      variant: 'blue',
      circleCls: 'border-sky-400/50 bg-sky-500/15 text-sky-300',
    };
  }
  if (ball.runs === 6) {
    return {
      label: '6 RUNS',
      pill: '6',
      variant: 'cyan',
      circleCls: 'border-cyan-400/70 bg-cyan-500/20 text-cyan-300 font-bold',
    };
  }
  if (ball.runs === 4) {
    return {
      label: '4 RUNS',
      pill: '4',
      variant: 'gold',
      circleCls: 'border-gold/70 bg-gold/20 text-gold font-bold',
    };
  }
  if (ball.runs === 2 || ball.runs === 3) {
    return {
      label: `${ball.runs} RUNS`,
      pill: String(ball.runs),
      variant: 'blue',
      circleCls: 'border-sky-400/50 bg-sky-500/15 text-sky-300',
    };
  }
  if (ball.runs === 1) {
    return {
      label: '1 RUN',
      pill: '1',
      variant: 'emerald',
      circleCls: 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300',
    };
  }
  return {
    label: '0 RUNS • Dot',
    pill: '0',
    variant: 'muted',
    circleCls: 'border-border bg-secondary/70 text-muted-foreground',
  };
}

function avatarColor(name) {
  const palette = [
    'bg-emerald-500/20 text-emerald-300 border-emerald-500/35',
    'bg-amber-500/20 text-amber-300 border-amber-500/35',
    'bg-cyan-500/20 text-cyan-300 border-cyan-500/35',
    'bg-sky-500/20 text-sky-300 border-sky-500/35',
    'bg-purple-500/20 text-purple-300 border-purple-500/35',
    'bg-rose-500/20 text-rose-300 border-rose-500/35',
  ];
  let hash = 0;
  const s = String(name || '');
  for (let i = 0; i < s.length; i += 1) hash = (hash * 31 + s.charCodeAt(i)) % palette.length;
  return palette[Math.abs(hash) % palette.length];
}

function computeBowlerMaidens(balls, innings, bowlerName, matchCycle) {
  if (!bowlerName) return 0;
  const byOver = new Map();
  for (const b of balls) {
    if (b.innings !== innings) continue;
    if ((b.matchCycle || 1) !== (matchCycle || 1)) continue;
    if (b.bowler !== bowlerName) continue;
    if (!byOver.has(b.over)) byOver.set(b.over, { legal: 0, runs: 0 });
    const entry = byOver.get(b.over);
    if (b.isLegal) entry.legal += 1;
    const charged = (b.runs || 0) + (b.extraType === 'wide' || b.extraType === 'noball' ? b.extras || 0 : 0);
    entry.runs += charged;
  }
  let maidens = 0;
  for (const o of byOver.values()) {
    if (o.legal >= 6 && o.runs === 0) maidens += 1;
  }
  return maidens;
}

function useNextPredictionOver(match, balls) {
  return useMemo(() => {
    if (!match) return null;
    const cycle = match.matchCycle || 1;
    const inningsBalls = balls.filter(
      (b) => b.innings === match.innings && (b.matchCycle || 1) === cycle
    );
    const currentOver = inningsBalls.length
      ? Math.max(...inningsBalls.map((b) => b.over))
      : 0;
    const overStarted = inningsBalls.some((b) => b.over === currentOver);
    const nextOver = overStarted || currentOver === 0 ? (currentOver || 0) + 1 : currentOver;
    return { innings: match.innings, over: nextOver };
  }, [match, balls]);
}

function BallCard({ ball }) {
  const meta = getBallMeta(ball);
  const displayOver = formatBallOver(ball);
  return (
    <li>
      <Card className="transition hover:border-primary/45">
        <CardContent className="p-3.5 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={meta.variant} className="rounded-md px-2 py-0.5 uppercase tracking-wide">
                {meta.label}
              </Badge>
              <Badge variant="muted" className="rounded-md px-1.5 py-0.5 font-mono text-[10px]">
                #{ball.seq}
              </Badge>
              <span className="text-xs font-medium text-foreground/90">
                {ball.batsman} <span className="text-muted-foreground">vs</span> {ball.bowler}
              </span>
            </div>
            <span className="font-mono text-xs font-medium text-muted-foreground tabular-nums">
              Inn {ball.innings} · {displayOver} ov
            </span>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-foreground">
            {ball.commentary || 'Commentary pending…'}
          </p>
          {!ball.isLegal ? (
            <p className="mt-1.5 text-[11px] text-amber-300/90">
              Extra delivery — does not count as a legal ball
            </p>
          ) : null}
        </CardContent>
      </Card>
    </li>
  );
}

function PredictCard({ match, balls, token, user }) {
  const [bucket, setBucket] = useState('6-10');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const target = useNextPredictionOver(match, balls);

  async function submit(e) {
    e.preventDefault();
    if (!target) return;
    setErr('');
    setMsg('');
    setBusy(true);
    try {
      await api(`/api/matches/${match.id}/predictions`, {
        method: 'POST',
        token,
        body: { innings: target.innings, over: target.over, bucket },
      });
      setMsg(`Locked in ${bucket} runs for Innings ${target.innings}, Over ${target.over}.`);
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Target className="h-4 w-4 text-primary" aria-hidden="true" />
            <CardTitle>
              Over {target?.over ?? '—'} Prediction
            </CardTitle>
          </div>
          <Badge variant="emerald">Inn {target?.innings ?? match?.innings}</Badge>
        </div>
        <CardDescription>
          Pick runs for the next unlocked over. Locks when the first ball is bowled.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {!user ? (
          <p className="text-xs text-muted-foreground">
            <Link className="font-semibold text-primary underline underline-offset-4 hover:text-emerald-300" to="/login">
              Log in
            </Link>{' '}
            to lock in your prediction.
          </p>
        ) : (
          <form onSubmit={submit} className="space-y-3">
            <fieldset>
              <legend className="sr-only">Runs bucket</legend>
              <div className="grid grid-cols-3 gap-2">
                {['0-5', '6-10', '11+'].map((b) => {
                  const active = bucket === b;
                  return (
                    <label
                      key={b}
                      className={cn(
                        'flex cursor-pointer flex-col items-center justify-center rounded-lg border px-2.5 py-2 text-xs font-semibold transition',
                        active
                          ? 'border-primary bg-primary/15 text-emerald-300'
                          : 'border-border bg-pitch-950/70 text-muted-foreground hover:border-primary/40 hover:text-foreground'
                      )}
                    >
                      <input
                        type="radio"
                        name="bucket"
                        value={b}
                        checked={active}
                        onChange={() => setBucket(b)}
                        className="sr-only"
                      />
                      <span className="font-mono text-sm">{b}</span>
                      <span className="text-[10px] font-normal text-muted-foreground">runs</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
            {err ? (
              <p role="alert" className="text-xs text-[#FCA5A5]">
                {err}
              </p>
            ) : null}
            {msg ? <p className="text-xs text-emerald-300">{msg}</p> : null}
            <Button type="submit" disabled={busy} className="w-full font-semibold">
              {busy ? 'Locking…' : 'Lock Prediction'}
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}

function LeaderboardCard({ matchId, balls }) {
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    let cancelled = false;
    api(`/api/matches/${matchId}/leaderboard`)
      .then((data) => {
        if (!cancelled) setRows(data.leaderboard || []);
      })
      .catch((ex) => {
        if (!cancelled) setErr(ex.message);
      });
    return () => {
      cancelled = true;
    };
  }, [matchId, balls.length]);

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Trophy className="h-4 w-4 text-gold" aria-hidden="true" />
            <CardTitle>Top Predictors</CardTitle>
          </div>
          <Badge variant="gold">Live</Badge>
        </div>
        <CardDescription>10 pts exact bucket · 3 pts adjacent bucket</CardDescription>
      </CardHeader>
      <CardContent>
        {err ? <p className="text-xs text-[#FCA5A5]">{err}</p> : null}
        {!err && !rows ? (
          <p className="text-xs text-muted-foreground">Loading leaderboard…</p>
        ) : null}
        {!err && rows && !rows.length ? (
          <p className="text-xs text-muted-foreground">No scored predictions yet.</p>
        ) : null}
        {!err && rows && rows.length > 0 ? (
          <ol className="space-y-1.5 text-xs">
            {rows.map((r) => (
              <li
                key={r.userId}
                className="flex items-center justify-between rounded-lg border border-border bg-pitch-950/70 px-3 py-2"
              >
                <span className="flex items-center gap-2 text-foreground">
                  <Badge variant={r.rank === 1 ? 'gold' : 'muted'} className="h-5 px-1.5 font-mono text-[10px]">
                    #{r.rank}
                  </Badge>
                  <span className="font-medium">{r.name}</span>
                </span>
                <span className="font-mono font-bold text-emerald-300 tabular-nums">
                  {r.points} pts
                </span>
              </li>
            ))}
          </ol>
        ) : null}
      </CardContent>
    </Card>
  );
}

function ChatCard({ matchId, chats, token, user }) {
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const endRef = useRef(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [chats.length]);

  async function send(e) {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;
    setErr('');
    setBusy(true);
    try {
      await api(`/api/matches/${matchId}/chat`, { method: 'POST', token, body: { text: trimmed } });
      setText('');
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <MessageSquare className="h-4 w-4 text-primary" aria-hidden="true" />
            <CardTitle>Live Fan Chat</CardTitle>
          </div>
          <Badge
            variant="emerald"
            title="AI + keyword moderation enabled. Max 5 msgs / 10s. Abuse returns HTTP 422."
          >
            <ShieldCheck className="h-3 w-3" />
            Moderate
          </Badge>
        </div>
        <CardDescription>Max 5 messages / 10s · profanity blocked (HTTP 422)</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <ul
          className="krik-scroll max-h-72 min-h-[160px] space-y-2.5 overflow-y-auto rounded-xl border border-border bg-pitch-950/75 p-3"
          aria-live="polite"
        >
          {chats.length === 0 ? (
            <li className="py-8 text-center text-xs text-muted-foreground">
              No messages yet. Cheer your team!
            </li>
          ) : null}
          {chats.map((c) => {
            const initials = (c.name || 'F').charAt(0).toUpperCase();
            return (
              <li key={c.id || `${c.name}-${c.createdAt}`} className="flex items-start gap-2.5">
                <span
                  className={cn(
                    'mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-[11px] font-bold',
                    avatarColor(c.name)
                  )}
                  aria-hidden="true"
                >
                  {initials}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-xs font-semibold text-emerald-300">
                      {c.name}
                    </span>
                    {c.createdAt ? (
                      <span className="shrink-0 text-[10px] text-muted-foreground">
                        {new Date(c.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-0.5 break-words text-xs leading-relaxed text-foreground">
                    {c.text}
                  </p>
                </div>
              </li>
            );
          })}
          <div ref={endRef} />
        </ul>

        {user ? (
          <form onSubmit={send} className="flex items-center gap-2">
            <label htmlFor={`chat-text-${matchId}`} className="sr-only">
              Chat message
            </label>
            <Input
              id={`chat-text-${matchId}`}
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={500}
              required
              placeholder="Say something nice… (5 / 10s)"
              className="flex-1 text-xs"
            />
            <Button
              type="submit"
              size="icon"
              disabled={busy}
              aria-label="Send chat message"
              title="Send message"
            >
              <Send className="h-4 w-4" />
            </Button>
          </form>
        ) : (
          <p className="text-center text-xs text-muted-foreground">
            <Link to="/login" className="font-semibold text-primary underline underline-offset-4">
              Log in
            </Link>{' '}
            to join the fan chat.
          </p>
        )}
        {err ? (
          <p
            role="alert"
            className="rounded-lg border border-destructive/40 bg-destructive/15 px-2.5 py-1.5 text-xs text-[#FCA5A5]"
          >
            {err}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}

function getSpeechRecognitionCtor() {
  if (typeof window === 'undefined') return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

const ASK_SUGGESTIONS = [
  'Who is the top scorer?',
  'Show fall of wickets',
  'Last 6 balls',
  'Extras breakdown',
];

function AskMatchBody({ matchId, token, inputId = 'ask-input' }) {
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [listening, setListening] = useState(false);
  const [voiceErr, setVoiceErr] = useState('');
  const recognitionRef = useRef(null);
  const speechSupported = useMemo(() => Boolean(getSpeechRecognitionCtor()), []);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.abort();
      } catch {
        // ignore cleanup errors
      }
    };
  }, []);

  function toggleVoice() {
    setVoiceErr('');
    if (!speechSupported) return;

    if (listening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        setListening(false);
      }
      return;
    }

    const SpeechRecognition = getSpeechRecognitionCtor();
    if (!SpeechRecognition) return;

    const recognition = new SpeechRecognition();
    recognition.lang = 'en-IN';
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.maxAlternatives = 1;

    let finalTranscript = '';

    recognition.onstart = () => setListening(true);

    recognition.onresult = (event) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const piece = event.results[i][0]?.transcript || '';
        if (event.results[i].isFinal) {
          finalTranscript += piece;
        } else {
          interim += piece;
        }
      }
      const text = (finalTranscript || interim).trim();
      if (text) setQuestion(text);
    };

    recognition.onerror = (event) => {
      setListening(false);
      const code = event?.error;
      if (code === 'not-allowed' || code === 'service-not-allowed') {
        setVoiceErr('Microphone permission denied. Allow mic access in browser settings.');
      } else if (code === 'no-speech') {
        setVoiceErr('No speech detected. Try speaking again.');
      } else if (code === 'audio-capture') {
        setVoiceErr('No microphone found on this device.');
      } else if (code !== 'aborted') {
        setVoiceErr('Voice input failed. Please type your question or try again.');
      }
    };

    recognition.onend = () => {
      setListening(false);
      recognitionRef.current = null;
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      setListening(false);
      setVoiceErr('Could not start voice recognition.');
    }
  }

  async function runAsk(rawQuestion) {
    const trimmed = String(rawQuestion || '').trim();
    if (!trimmed) {
      setErr('Please enter or speak a question first.');
      return;
    }
    setQuestion(trimmed);
    setBusy(true);
    setErr('');
    setVoiceErr('');
    try {
      const data = await api(`/api/matches/${matchId}/ask`, {
        method: 'POST',
        token,
        body: { question: trimmed },
      });
      setAnswer(data.answer);
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setBusy(false);
    }
  }

  function onSubmit(e) {
    e.preventDefault();
    runAsk(question);
  }

  return (
    <form onSubmit={onSubmit} className="space-y-2.5">
      <label htmlFor={inputId} className="sr-only">
        Ask anything about the match
      </label>
      <div className="flex items-center gap-1.5">
        <Input
          id={inputId}
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask anything about the match…"
          className="flex-1 text-xs"
        />
        <Button
          type="button"
          variant={listening ? 'destructive' : 'outline'}
          size="icon"
          onClick={toggleVoice}
          disabled={!speechSupported || busy}
          aria-pressed={listening}
          aria-label={
            !speechSupported
              ? 'Voice input not supported in this browser'
              : listening
                ? 'Stop listening'
                : 'Ask by voice'
          }
          title={
            !speechSupported
              ? 'Voice input requires SpeechRecognition support (Chrome/Edge).'
              : listening
                ? 'Listening… click to stop'
                : 'Speak your question (en-IN)'
          }
        >
          {listening ? (
            <span className="h-2.5 w-2.5 rounded-full bg-live animate-pulse" aria-hidden="true" />
          ) : (
            <Mic className="h-4 w-4" />
          )}
        </Button>
        <Button type="submit" disabled={busy} size="sm" className="h-9 px-3.5 font-semibold">
          {busy ? '…' : 'Ask'}
        </Button>
      </div>

      {listening ? (
        <p className="flex items-center gap-1.5 text-[11px] font-medium text-[#FF6B63]">
          <span className="h-1.5 w-1.5 rounded-full bg-live animate-pulse" aria-hidden="true" />
          Listening… speak your question
        </p>
      ) : null}

      <div className="flex flex-wrap gap-1.5">
        {ASK_SUGGESTIONS.map((chip) => (
          <Button
            key={chip}
            type="button"
            variant="secondary"
            size="xs"
            disabled={busy}
            onClick={() => runAsk(chip)}
            className="rounded-full font-normal text-muted-foreground hover:border-primary/40 hover:text-emerald-300"
          >
            {chip}
          </Button>
        ))}
      </div>

      {voiceErr ? (
        <p role="status" className="text-[11px] text-amber-300">
          {voiceErr}
        </p>
      ) : null}
      {err ? (
        <p role="alert" className="text-xs text-[#FCA5A5]">
          {err}
        </p>
      ) : null}
      {answer ? (
        <div className="rounded-xl border border-primary/30 bg-pitch-950/80 p-3 text-xs leading-relaxed text-foreground">
          {answer}
        </div>
      ) : null}
    </form>
  );
}

function AskCard({ matchId, token }) {
  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />
            <CardTitle>Ask the Match</CardTitle>
          </div>
          <Badge variant="emerald">Stats only</Badge>
        </div>
        <CardDescription>
          Grounded answers from stored ball-by-ball data. Type or use voice.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <AskMatchBody matchId={matchId} token={token} inputId="ask-input-desktop" />
      </CardContent>
    </Card>
  );
}

export default function MatchLive() {
  const { id } = useParams();
  const { user, token } = useAuth();
  const { match, balls, chats, scorecard, connected, usingCache, cachedAt, isOffline, error } =
    useMatchSocket(id);
  const [activeTab, setActiveTab] = useState('commentary');
  const [askSheetOpen, setAskSheetOpen] = useState(false);
  const [simBusy, setSimBusy] = useState(false);
  const [simErr, setSimErr] = useState('');

  // Keep active tab valid when resizing from mobile (predict/chat tabs) to desktop (commentary/scorecard tabs)
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const handleChange = () => {
      if (mq.matches) {
        setActiveTab((prev) => (prev === 'predict' || prev === 'chat' ? 'commentary' : prev));
      }
    };
    handleChange();
    mq.addEventListener('change', handleChange);
    return () => mq.removeEventListener('change', handleChange);
  }, []);

  async function simulate() {
    setSimErr('');
    setSimBusy(true);
    try {
      await api(`/api/matches/${id}/simulate`, { method: 'POST', token });
    } catch (ex) {
      setSimErr(ex.message);
    } finally {
      setSimBusy(false);
    }
  }

  const currentInningsData = useMemo(() => {
    if (!scorecard?.innings?.length || !match) return null;
    return (
      scorecard.innings.find((i) => i.innings === match.innings) ||
      scorecard.innings[scorecard.innings.length - 1]
    );
  }, [scorecard, match]);

  const miniStats = useMemo(() => {
    if (!match) return { striker: null, nonStriker: null, bowler: null, maidens: 0 };
    const batters = currentInningsData?.batters || [];
    const bowlers = currentInningsData?.bowlers || [];
    const striker = batters.find((b) => b.name === match.striker) || {
      name: match.striker,
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
    };
    const nonStriker = batters.find((b) => b.name === match.nonStriker) || {
      name: match.nonStriker,
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
    };
    const bowlerName = match.bowler || bowlers[bowlers.length - 1]?.name;
    const bowler =
      bowlers.find((bw) => bw.name === bowlerName) ||
      (bowlerName
        ? {
            name: bowlerName,
            overs: '0.0',
            runs: 0,
            wickets: 0,
          }
        : null);
    const maidens = computeBowlerMaidens(balls, match.innings, bowler?.name, match.matchCycle);
    return { striker, nonStriker, bowler, maidens };
  }, [match, currentInningsData, balls]);

  const recentOverBalls = useMemo(() => {
    if (!match) return [];
    const cycle = match.matchCycle || 1;
    return balls
      .filter((b) => b.innings === match.innings && (b.matchCycle || 1) === cycle)
      .slice(-8);
  }, [balls, match]);

  if (error) {
    return (
      <Card className="border-destructive/40 bg-destructive/15">
        <CardContent className="p-4 text-sm text-[#FCA5A5]" role="alert">
          {error}
        </CardContent>
      </Card>
    );
  }
  if (!match) {
    return (
      <Card>
        <CardContent className="p-8 text-center text-sm text-muted-foreground">
          Connecting to the match…
        </CardContent>
      </Card>
    );
  }

  const maxOvers = match.maxOvers || 20;
  const projected =
    match.innings === 1 && match.legalBalls > 0
      ? Math.round(Number(match.runRate || 0) * maxOvers)
      : null;
  const runsNeeded =
    match.innings === 2 && match.target != null ? Math.max(0, match.target - match.runs) : null;
  const ballsRemaining = Math.max(0, maxOvers * 6 - (match.legalBalls || 0));
  const rrr =
    runsNeeded != null && ballsRemaining > 0
      ? ((runsNeeded / ballsRemaining) * 6).toFixed(2)
      : null;
  const reversed = [...balls].reverse().slice(0, 40);

  return (
    <article className="space-y-4">
      {/* Scoreboard Card */}
      <Card className="shadow-lg shadow-black/25">
        <CardContent className="p-4 sm:p-5">
          {/* Top badges row */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <Badge variant="muted" className="gap-1.5 px-2.5 py-1 text-sm">
                <span aria-hidden="true">{teamFlag(match.teamA)}</span>
                <span className="text-[10px] font-semibold uppercase text-muted-foreground">vs</span>
                <span aria-hidden="true">{teamFlag(match.teamB)}</span>
              </Badge>
              <h1 className="text-base font-bold tracking-tight text-foreground sm:text-lg">
                {match.title}
              </h1>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="live" className="uppercase tracking-wider">
                <span className="h-1.5 w-1.5 rounded-full bg-live animate-pulse" aria-hidden="true" />
                LIVE
              </Badge>
              <Badge
                variant={connected ? 'emerald' : 'amber'}
                aria-live="polite"
              >
                {connected ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
                {connected ? 'WS Connected' : 'Reconnecting…'}
              </Badge>
            </div>
          </div>

          {usingCache || isOffline || !connected ? (
            <Badge variant="amber" role="status" className="mt-3 px-3 py-1 text-xs">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-400" aria-hidden="true" />
              Offline — showing last saved score
              {cachedAt
                ? ` (${new Date(cachedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`
                : ''}
            </Badge>
          ) : null}

          {/* Big Score + Mini Stats */}
          <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_320px] lg:items-center">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
                  {teamFlag(match.battingTeam)} {match.battingTeam} batting
                </span>
                <Badge variant="secondary">Innings {match.innings}</Badge>
                {match.innings === 2 && match.target != null ? (
                  <Badge variant="gold" className="font-mono">
                    Target {match.target}
                  </Badge>
                ) : null}
              </div>

              <div className="mt-1.5 flex flex-wrap items-baseline gap-x-4 gap-y-1" aria-live="polite">
                <p className="font-mono text-4xl font-extrabold tracking-tight text-foreground tabular-nums sm:text-5xl">
                  {match.runs} <span className="text-muted-foreground">/</span> {match.wickets}
                </p>
                <p className="font-mono text-lg font-medium text-muted-foreground tabular-nums">
                  {match.overs} ov
                </p>
              </div>

              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <Badge variant="muted" className="font-mono text-xs text-foreground">
                  CRR <strong className="ml-1 text-emerald-300">{Number(match.runRate || 0).toFixed(2)}</strong>
                </Badge>
                {rrr && runsNeeded > 0 ? (
                  <Badge variant="amber" className="font-mono text-xs">
                    RRR {rrr}
                  </Badge>
                ) : null}
                {projected != null ? (
                  <Badge variant="gold" className="font-mono text-xs">
                    Projected: {projected}
                  </Badge>
                ) : runsNeeded != null ? (
                  <Badge variant="secondary" className="font-mono text-xs">
                    Need {runsNeeded} off {ballsRemaining}b
                  </Badge>
                ) : null}
              </div>
            </div>

            {/* Nested Mini Batting/Bowling Stats */}
            <div className="rounded-xl border border-border bg-pitch-950/75 p-3 text-xs">
              <div className="space-y-1.5">
                {miniStats.striker ? (
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-semibold text-foreground">
                      {miniStats.striker.name}
                      <span className="text-primary">*</span>
                    </span>
                    <span className="shrink-0 font-mono text-muted-foreground tabular-nums">
                      <strong className="text-foreground">{miniStats.striker.runs}</strong> (
                      {miniStats.striker.balls}b) • {miniStats.striker.fours}x4,{' '}
                      {miniStats.striker.sixes}x6
                    </span>
                  </div>
                ) : null}
                {miniStats.nonStriker ? (
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-foreground/85">{miniStats.nonStriker.name}</span>
                    <span className="shrink-0 font-mono text-muted-foreground tabular-nums">
                      <strong className="text-foreground/90">{miniStats.nonStriker.runs}</strong> (
                      {miniStats.nonStriker.balls}b) • {miniStats.nonStriker.fours}x4,{' '}
                      {miniStats.nonStriker.sixes}x6
                    </span>
                  </div>
                ) : null}
              </div>
              {miniStats.bowler ? (
                <div className="mt-2 flex items-center justify-between gap-2 border-t border-border pt-2">
                  <span className="truncate font-medium text-emerald-300">
                    {miniStats.bowler.name}
                  </span>
                  <span className="shrink-0 font-mono text-foreground/90 tabular-nums">
                    {miniStats.bowler.overs}-{miniStats.maidens}-{miniStats.bowler.runs}-
                    {miniStats.bowler.wickets}
                  </span>
                </div>
              ) : null}
            </div>
          </div>

          {/* Recent Over Tracker + Admin Simulate */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Recent
              </span>
              {recentOverBalls.length === 0 ? (
                <span className="text-xs text-muted-foreground">Waiting for first ball…</span>
              ) : (
                recentOverBalls.map((b) => {
                  const style = getBallMeta(b);
                  return (
                    <span
                      key={b.seq}
                      title={`#${b.seq}: ${style.label} (${b.batsman} vs ${b.bowler})`}
                      className={cn(
                        'inline-flex h-7 min-w-[28px] items-center justify-center rounded-full border px-1.5 font-mono text-[11px] font-semibold tabular-nums',
                        style.circleCls
                      )}
                    >
                      {style.pill}
                    </span>
                  );
                })
              )}
            </div>

            {user?.role === 'admin' ? (
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="gold"
                  size="sm"
                  onClick={simulate}
                  disabled={simBusy}
                >
                  {simBusy ? 'Bowling…' : 'Simulate next ball'}
                </Button>
                {simErr ? (
                  <span role="alert" className="text-xs text-[#FCA5A5]">
                    {simErr}
                  </span>
                ) : null}
              </div>
            ) : null}
          </div>
        </CardContent>
      </Card>

      {/* Main Responsive Two-Column Layout */}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,65%)_minmax(0,35%)] lg:items-start">
        {/* Left Column: shadcn Tabs (Commentary | Scorecard on desktop; Commentary | Scorecard | Predict | Chat on mobile) */}
        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList aria-label="Match sections">
            <TabsTrigger value="commentary">
              <Radio className="h-3.5 w-3.5" />
              <span>Commentary</span>
            </TabsTrigger>
            <TabsTrigger value="scorecard">
              <Table2 className="h-3.5 w-3.5" />
              <span>Scorecard</span>
            </TabsTrigger>
            <TabsTrigger value="predict" className="lg:hidden">
              <Target className="h-3.5 w-3.5" />
              <span>Predict</span>
            </TabsTrigger>
            <TabsTrigger value="chat" className="lg:hidden">
              <MessageSquare className="h-3.5 w-3.5" />
              <span>Chat</span>
            </TabsTrigger>
          </TabsList>

          <TabsContent value="commentary" className="space-y-2.5">
            <div className="flex items-center justify-between gap-2 pt-1">
              <h2 className="text-base font-bold text-foreground">Ball-by-Ball Feed</h2>
              <Badge variant="muted">
                Latest {reversed.length} deliver{reversed.length === 1 ? 'y' : 'ies'}
              </Badge>
            </div>
            {reversed.length === 0 ? (
              <Card>
                <CardContent className="p-6 text-center text-sm text-muted-foreground">
                  Waiting for the first delivery…
                </CardContent>
              </Card>
            ) : (
              <ol className="space-y-2.5" reversed>
                {reversed.map((b) => (
                  <BallCard key={b.seq} ball={b} />
                ))}
              </ol>
            )}
          </TabsContent>

          <TabsContent value="scorecard">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Full Scorecard</CardTitle>
                <CardDescription>Batting and bowling figures from stored deliveries</CardDescription>
              </CardHeader>
              <CardContent>
                <ScorecardPanel scorecard={scorecard} />
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="predict" className="space-y-4 lg:hidden">
            <PredictCard match={match} balls={balls} token={token} user={user} />
            <LeaderboardCard matchId={id} balls={balls} />
          </TabsContent>

          <TabsContent value="chat" className="lg:hidden">
            <ChatCard matchId={id} chats={chats} token={token} user={user} />
          </TabsContent>
        </Tabs>

        {/* Right Column (Desktop 35% Sidebar): Ask the Match, Over Prediction, Top Predictors, Live Fan Chat */}
        <aside className="hidden space-y-4 lg:block lg:sticky lg:top-20">
          <AskCard matchId={id} token={token} />
          <PredictCard match={match} balls={balls} token={token} user={user} />
          <LeaderboardCard matchId={id} balls={balls} />
          <ChatCard matchId={id} chats={chats} token={token} user={user} />
        </aside>
      </div>

      {/* Mobile Floating "Ask the Match" FAB opening shadcn Sheet */}
      <div className="fixed bottom-5 right-4 z-40 lg:hidden">
        <Sheet open={askSheetOpen} onOpenChange={setAskSheetOpen}>
          <SheetTrigger
            render={
              <Button
                variant="default"
                size="fab"
                aria-label="Open Ask the Match"
                className="gap-2 bg-primary text-primary-foreground ring-2 ring-primary/30 hover:bg-emerald-400"
              />
            }
          >
            <Sparkles className="h-4 w-4" />
            <span>Ask the Match</span>
          </SheetTrigger>
          <SheetContent side="bottom" className="pb-6">
            <SheetHeader className="pr-12">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />
                <SheetTitle>Ask the Match</SheetTitle>
                <Badge variant="emerald">Stats only</Badge>
              </div>
              <SheetDescription>
                Ask anything about the live match — answers use stored stats only.
              </SheetDescription>
            </SheetHeader>
            <div className="px-4 pt-2">
              <AskMatchBody matchId={id} token={token} inputId="ask-input-mobile" />
            </div>
          </SheetContent>
        </Sheet>
      </div>
    </article>
  );
}
