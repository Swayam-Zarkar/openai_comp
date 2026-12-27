import { useEffect, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

function formatRate(val) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return '0.0';
  return Number(val).toFixed(1);
}

function formatEcon(val) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return '0.00';
  return Number(val).toFixed(2);
}

function InningsCard({ inn, target, isCurrent }) {
  const extrasText = `w ${inn.extras?.wide || 0}, nb ${inn.extras?.noball || 0}, b ${inn.extras?.bye || 0}, lb ${inn.extras?.legbye || 0}`;
  const runsNeeded = target != null ? Math.max(0, target - inn.runs) : null;
  const ballsLeft = Math.max(0, 120 - (inn.legalBalls || 0));
  const rrr = runsNeeded != null && ballsLeft > 0 ? ((runsNeeded / ballsLeft) * 6).toFixed(2) : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-pitch-950/70 px-3.5 py-2.5">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-semibold text-foreground">
              Innings {inn.innings} · {inn.battingTeam}
            </p>
            {isCurrent ? (
              <Badge variant="emerald" className="uppercase tracking-wide">
                Batting
              </Badge>
            ) : null}
          </div>
          <p className="text-xs text-muted-foreground">vs {inn.bowlingTeam}</p>
        </div>
        <div className="text-right font-mono">
          <p className="text-lg font-bold text-foreground tabular-nums">
            {inn.runs} / {inn.wickets}
          </p>
          <p className="text-xs text-muted-foreground tabular-nums">
            {inn.overs} ov · CRR {formatEcon(inn.runRate)}
          </p>
        </div>
      </div>

      {inn.innings === 2 && target != null ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/30 bg-primary/10 px-3.5 py-2 text-xs text-emerald-200">
          <span>
            Target <strong className="font-mono text-foreground">{target}</strong> ·{' '}
            {runsNeeded === 0
              ? `${inn.battingTeam} reached the target`
              : `Need ${runsNeeded} off ${ballsLeft} balls`}
          </span>
          {rrr && runsNeeded > 0 ? (
            <Badge variant="amber" className="font-mono">
              RRR {rrr}
            </Badge>
          ) : null}
        </div>
      ) : null}

      {/* Batting Table */}
      <div className="overflow-x-auto rounded-xl border border-border bg-pitch-950/60">
        <table className="w-full min-w-[320px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-border bg-secondary/70 text-[11px] uppercase tracking-wider text-muted-foreground">
              <th className="px-3.5 py-2.5 font-medium">Batter</th>
              <th className="px-2 py-2.5 text-right font-medium">R</th>
              <th className="px-2 py-2.5 text-right font-medium">B</th>
              <th className="px-2 py-2.5 text-right font-medium">4s</th>
              <th className="px-2 py-2.5 text-right font-medium">6s</th>
              <th className="px-3.5 py-2.5 text-right font-medium">SR</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/70">
            {inn.batters.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-3.5 py-4 text-center text-muted-foreground">
                  No batting data yet.
                </td>
              </tr>
            ) : (
              inn.batters.map((b) => (
                <tr key={b.name} className={b.isStriker || b.isNonStriker ? 'bg-primary/5' : ''}>
                  <td className="px-3.5 py-2.5">
                    <div className="font-medium text-foreground">
                      {b.name}
                      {b.isStriker ? <span className="ml-0.5 font-bold text-primary">*</span> : null}
                    </div>
                    <div className="text-[11px] text-muted-foreground">{b.status}</div>
                  </td>
                  <td className="px-2 py-2.5 text-right font-mono font-bold text-foreground tabular-nums">
                    {b.runs}
                  </td>
                  <td className="px-2 py-2.5 text-right font-mono text-muted-foreground tabular-nums">
                    {b.balls}
                  </td>
                  <td className="px-2 py-2.5 text-right font-mono text-amber-300 tabular-nums">
                    {b.fours}
                  </td>
                  <td className="px-2 py-2.5 text-right font-mono text-cyan-300 tabular-nums">
                    {b.sixes}
                  </td>
                  <td className="px-3.5 py-2.5 text-right font-mono text-muted-foreground tabular-nums">
                    {formatRate(b.sr)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
          <tfoot>
            <tr className="border-t border-border bg-secondary/40">
              <td className="px-3.5 py-2 text-foreground/85">Extras</td>
              <td className="px-2 py-2 text-right font-mono font-semibold text-foreground tabular-nums">
                {inn.extras?.total || 0}
              </td>
              <td colSpan={4} className="px-3.5 py-2 text-[11px] text-muted-foreground">
                ({extrasText})
              </td>
            </tr>
            <tr className="border-t border-border bg-secondary/80">
              <td className="px-3.5 py-2.5 font-semibold text-foreground">Total</td>
              <td colSpan={5} className="px-3.5 py-2.5 text-right font-mono text-foreground">
                <span className="font-bold text-emerald-300">
                  {inn.runs} / {inn.wickets}
                </span>{' '}
                <span className="text-muted-foreground">
                  ({inn.overs} ov, CRR {formatEcon(inn.runRate)})
                </span>
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      {inn.yetToBat?.length > 0 ? (
        <div className="rounded-xl border border-border bg-pitch-950/60 px-3.5 py-2.5 text-xs">
          <span className="font-semibold text-muted-foreground">Yet to bat: </span>
          <span className="text-foreground/90">{inn.yetToBat.join(', ')}</span>
        </div>
      ) : null}

      {inn.fallOfWickets?.length > 0 ? (
        <div className="rounded-xl border border-border bg-pitch-950/60 px-3.5 py-2.5 text-xs">
          <span className="font-semibold text-muted-foreground">Fall of wickets: </span>
          <span className="text-foreground/90">
            {inn.fallOfWickets.map((f) => `${f.score} (${f.batsman}, ${f.overs})`).join(' · ')}
          </span>
        </div>
      ) : null}

      {/* Bowling Table */}
      <div className="overflow-x-auto rounded-xl border border-border bg-pitch-950/60">
        <table className="w-full min-w-[300px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-border bg-secondary/70 text-[11px] uppercase tracking-wider text-muted-foreground">
              <th className="px-3.5 py-2.5 font-medium">Bowler</th>
              <th className="px-2 py-2.5 text-right font-medium">O</th>
              <th className="px-2 py-2.5 text-right font-medium">R</th>
              <th className="px-2 py-2.5 text-right font-medium">W</th>
              <th className="px-3.5 py-2.5 text-right font-medium">ECON</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/70">
            {inn.bowlers.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-3.5 py-4 text-center text-muted-foreground">
                  No bowling data yet.
                </td>
              </tr>
            ) : (
              inn.bowlers.map((bw) => (
                <tr key={bw.name}>
                  <td className="px-3.5 py-2.5 font-medium text-foreground">{bw.name}</td>
                  <td className="px-2 py-2.5 text-right font-mono text-muted-foreground tabular-nums">
                    {bw.overs}
                  </td>
                  <td className="px-2 py-2.5 text-right font-mono text-muted-foreground tabular-nums">
                    {bw.runs}
                  </td>
                  <td className="px-2 py-2.5 text-right font-mono font-bold text-emerald-300 tabular-nums">
                    {bw.wickets}
                  </td>
                  <td className="px-3.5 py-2.5 text-right font-mono text-muted-foreground tabular-nums">
                    {formatEcon(bw.econ)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function ScorecardPanel({ scorecard }) {
  const [selectedInnings, setSelectedInnings] = useState(scorecard?.currentInnings || 1);

  useEffect(() => {
    if (scorecard?.currentInnings) {
      setSelectedInnings(scorecard.currentInnings);
    }
  }, [scorecard?.currentInnings, scorecard?.matchCycle]);

  if (!scorecard) {
    return <p className="text-sm text-muted-foreground">Loading scorecard…</p>;
  }

  const inningsList = scorecard.innings || [];
  if (!inningsList.length) {
    return (
      <p className="text-sm text-muted-foreground">
        Scorecard will appear once the first ball is bowled.
      </p>
    );
  }

  const active = inningsList.find((i) => i.innings === selectedInnings) || inningsList[0];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Innings switcher">
        {inningsList.map((inn) => {
          const isSelected = inn.innings === active.innings;
          return (
            <Button
              key={inn.innings}
              type="button"
              size="sm"
              variant={isSelected ? 'default' : 'outline'}
              onClick={() => setSelectedInnings(inn.innings)}
              className="font-mono text-xs"
            >
              Inn {inn.innings}: {inn.battingTeam} {inn.runs}/{inn.wickets} ({inn.overs})
            </Button>
          );
        })}
        {inningsList.length === 1 ? (
          <Badge variant="muted">Inn 2: {scorecard.bowlingTeam} yet to bat</Badge>
        ) : null}
      </div>

      <InningsCard
        inn={active}
        target={scorecard.target}
        isCurrent={active.innings === scorecard.currentInnings}
      />
    </div>
  );
}
