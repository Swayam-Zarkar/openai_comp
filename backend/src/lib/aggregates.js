import Ball from '../models/Ball.js';
import Match from '../models/Match.js';
import { formatBallOver, formatDismissal, formatOvers, getCurrentBowler, runRate } from './cricket.js';
import { buildScorecardFromDocs } from './scorecard.js';

function formatBallSummary(b) {
  const ov = b.scoreboard?.overs || formatBallOver(b.over, b.legalBallInOver);
  const totalRuns = (b.runs || 0) + (b.extras || 0);
  if (b.isWicket) return `${ov}: WICKET (${b.batsman} ${formatDismissal(b)})`;
  if (b.extraType === 'wide') return `${ov}: Wide (${totalRuns} extra) by ${b.bowler}`;
  if (b.extraType === 'noball') {
    return `${ov}: No-ball (${b.runs || 0} off bat, ${b.extras || 0} extra) by ${b.bowler}`;
  }
  if (b.extraType === 'bye') return `${ov}: ${b.extras} bye${b.extras === 1 ? '' : 's'}`;
  if (b.extraType === 'legbye') return `${ov}: ${b.extras} leg-bye${b.extras === 1 ? '' : 's'}`;
  if (b.runs === 6) return `${ov}: SIX by ${b.batsman} off ${b.bowler}`;
  if (b.runs === 4) return `${ov}: FOUR by ${b.batsman} off ${b.bowler}`;
  if (b.runs === 0) return `${ov}: Dot ball (${b.batsman} vs ${b.bowler})`;
  return `${ov}: ${b.runs} run${b.runs === 1 ? '' : 's'} (${b.batsman} off ${b.bowler})`;
}

export async function computeMatchFacts(matchId) {
  const match = await Match.findById(matchId).lean();
  if (!match) return null;

  const cycle = match.matchCycle || 1;
  const balls = await Ball.find({
    matchId,
    innings: { $in: [1, 2] },
    $or: [{ matchCycle: cycle }, ...(cycle === 1 ? [{ matchCycle: { $exists: false } }] : [])],
  })
    .sort({ seq: 1 })
    .lean();

  const scorecard = buildScorecardFromDocs(match, balls);
  const currentInningsIdx = match.innings === 2 && scorecard.innings.length >= 2 ? 1 : 0;
  const currentInn = scorecard.innings[currentInningsIdx];
  const inn1 = scorecard.innings[0] || null;
  const currentBalls = balls.filter((b) => b.innings === currentInn.innings);

  const battingStats = [...currentInn.batters].sort((a, b) => b.runs - a.runs || a.balls - b.balls);
  const bowlingStats = [...currentInn.bowlers].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs);

  const topScorer = battingStats.length ? battingStats[0] : null;
  const topWicketTaker = bowlingStats.find((bw) => bw.wickets > 0) || null;

  const totalFours = currentInn.batters.reduce((s, b) => s + b.fours, 0);
  const totalSixes = currentInn.batters.reduce((s, b) => s + b.sixes, 0);
  const mostSixes = [...currentInn.batters].filter((b) => b.sixes > 0).sort((a, b) => b.sixes - a.sixes)[0] || null;
  const mostFours = [...currentInn.batters].filter((b) => b.fours > 0).sort((a, b) => b.fours - a.fours)[0] || null;

  const last6Raw = currentBalls.slice(-6);
  const last6Balls = last6Raw.map((b) => ({
    seq: b.seq,
    innings: b.innings,
    over: b.scoreboard?.overs || formatBallOver(b.over, b.legalBallInOver),
    batsman: b.batsman,
    bowler: b.bowler,
    runs: b.runs,
    extras: b.extras,
    extraType: b.extraType,
    isWicket: b.isWicket,
    summary: formatBallSummary(b),
  }));

  const target = scorecard.target;
  const maxBalls = (match.maxOvers || 20) * 6;
  const ballsRemaining = Math.max(0, maxBalls - currentInn.legalBalls);
  const runsNeeded = target != null ? Math.max(0, target - currentInn.runs) : null;
  const requiredRunRate =
    runsNeeded != null && ballsRemaining > 0 ? Math.round((runsNeeded / ballsRemaining) * 6 * 100) / 100 : null;

  return {
    matchId,
    title: match.title,
    matchCycle: cycle,
    battingTeam: currentInn.battingTeam,
    bowlingTeam: currentInn.bowlingTeam,
    innings: currentInn.innings,
    currentScore: `${currentInn.runs}/${currentInn.wickets}`,
    runs: currentInn.runs,
    wickets: currentInn.wickets,
    legalBalls: currentInn.legalBalls,
    overs: formatOvers(currentInn.legalBalls),
    runRate: runRate(currentInn.runs, currentInn.legalBalls),
    target,
    runsNeeded,
    ballsRemaining,
    requiredRunRate,
    extras: currentInn.extras,
    boundaries: {
      totalFours,
      totalSixes,
      mostSixes: mostSixes ? { name: mostSixes.name, sixes: mostSixes.sixes } : null,
      mostFours: mostFours ? { name: mostFours.name, fours: mostFours.fours } : null,
    },
    topScorer: topScorer
      ? {
          name: topScorer.name,
          runs: topScorer.runs,
          balls: topScorer.balls,
          fours: topScorer.fours,
          sixes: topScorer.sixes,
          sr: topScorer.sr,
          status: topScorer.status,
        }
      : null,
    topWicketTaker: topWicketTaker
      ? {
          name: topWicketTaker.name,
          wickets: topWicketTaker.wickets,
          runs: topWicketTaker.runs,
          overs: topWicketTaker.overs,
          econ: topWicketTaker.econ,
        }
      : null,
    battingStats: currentInn.batters,
    bowlingStats: currentInn.bowlers,
    wicketsList: currentInn.fallOfWickets,
    last6Balls,
    lastBall: last6Balls.length ? last6Balls[last6Balls.length - 1] : null,
    striker: match.striker,
    nonStriker: match.nonStriker,
    currentBowler: getCurrentBowler(match),
    innings1Summary:
      currentInn.innings === 2 && inn1
        ? {
            battingTeam: inn1.battingTeam,
            score: `${inn1.runs}/${inn1.wickets}`,
            overs: inn1.overs,
            runRate: inn1.runRate,
            battingStats: inn1.batters,
            bowlingStats: inn1.bowlers,
          }
        : null,
  };
}

function findMentionedPlayer(q, facts) {
  const allBatters = [
    ...facts.battingStats.map((b) => ({ ...b, innings: facts.innings, team: facts.battingTeam })),
    ...(facts.innings1Summary?.battingStats || []).map((b) => ({
      ...b,
      innings: 1,
      team: facts.innings1Summary.battingTeam,
    })),
  ];
  const allBowlers = [
    ...facts.bowlingStats.map((bw) => ({ ...bw, innings: facts.innings, team: facts.bowlingTeam })),
    ...(facts.innings1Summary?.bowlingStats || []).map((bw) => ({
      ...bw,
      innings: 1,
      team: facts.innings1Summary.bowlingTeam,
    })),
  ];

  const uniqueNames = [...new Set([
    ...allBatters.map((b) => b.name),
    ...allBowlers.map((bw) => bw.name),
  ])];

  const firstNameCounts = new Map();
  const lastNameCounts = new Map();
  for (const name of uniqueNames) {
    const parts = name.toLowerCase().split(/\s+/);
    const first = parts[0];
    const last = parts[parts.length - 1];
    firstNameCounts.set(first, (firstNameCounts.get(first) || 0) + 1);
    lastNameCounts.set(last, (lastNameCounts.get(last) || 0) + 1);
  }

  let matchedName = null;
  for (const name of uniqueNames) {
    const lower = name.toLowerCase();
    if (q.includes(lower)) {
      matchedName = name;
      break;
    }
  }
  if (!matchedName) {
    for (const name of uniqueNames) {
      const parts = name.toLowerCase().split(/\s+/);
      const first = parts[0];
      const last = parts[parts.length - 1];
      if (last.length >= 4 && lastNameCounts.get(last) === 1 && new RegExp(`\\b${last}\\b`, 'i').test(q)) {
        matchedName = name;
        break;
      }
      if (first.length >= 4 && firstNameCounts.get(first) === 1 && new RegExp(`\\b${first}\\b`, 'i').test(q)) {
        matchedName = name;
        break;
      }
    }
  }
  if (!matchedName) return null;

  return {
    name: matchedName,
    batting: allBatters.filter((b) => b.name === matchedName),
    bowling: allBowlers.filter((bw) => bw.name === matchedName),
  };
}

const OUT_OF_SCOPE_PATTERNS = [
  { re: /\b(weather|rain|forecast|temperature|humidity|wind|cloud)\b/i, label: 'weather conditions' },
  { re: /\b(crowd|attendance|spectators|fans in stadium|audience)\b/i, label: 'stadium crowd size' },
  { re: /\b(stadium|venue|ground|city|pitch report|where is the match|location)\b/i, label: 'venue or pitch details' },
  { re: /\b(next match|tomorrow|yesterday|schedule|upcoming|future match|series|world cup|ipl)\b/i, label: 'other or future matches' },
  { re: /\b(who will win|who's going to win|odds|bet|betting|predict|prediction|chance of winning)\b/i, label: 'match predictions or win odds' },
  { re: /\b(toss|umpire|referee|coach|injury|injured|ticket|tickets|broadcast|tv channel|commentator)\b/i, label: 'off-field or broadcast details' },
  { re: /\b(president|prime minister|capital|recipe|movie|song|stock|bitcoin|crypto)\b/i, label: 'non-match topics' },
];

export function answerFromFactsFallback(facts, question) {
  const q = String(question || '').toLowerCase().trim();

  // 1. Refuse out-of-scope / unanswerable questions explicitly
  for (const item of OUT_OF_SCOPE_PATTERNS) {
    if (item.re.test(q)) {
      return `I can only answer using the stored ball-by-ball stats for this match — I don't have data on ${item.label}. Try asking about the score, overs, run rate, top scorer, wickets, boundaries, extras, or recent balls.`;
    }
  }

  // 2. Check for top scorer / most runs
  if (/(top\s*scor|most\s*runs|highest\s*scor|leading\s*scor|best\s*bat|who.*scor.*most|who.*leading)/i.test(q)) {
    const t = facts.topScorer;
    if (!t || t.runs === 0) {
      return `No batter runs have been recorded yet in Innings ${facts.innings} (${facts.battingTeam} ${facts.currentScore}).`;
    }
    const runnerUp = [...facts.battingStats]
      .sort((a, b) => b.runs - a.runs)
      .find((b) => b.name !== t.name && b.runs > 0);
    const base = `Top scorer in Innings ${facts.innings} is ${t.name} with ${t.runs} off ${t.balls} balls (${t.fours}×4, ${t.sixes}×6, SR ${t.sr}, ${t.status}).`;
    return runnerUp ? `${base} Next best: ${runnerUp.name} (${runnerUp.runs} off ${runnerUp.balls}).` : base;
  }

  // 3. Specific player question (e.g. "How is Kohli doing?", "Bumrah figures")
  const mentioned = findMentionedPlayer(q, facts);
  if (mentioned) {
    const parts = [];
    for (const bat of mentioned.batting) {
      parts.push(
        `Batting (Inn ${bat.innings}, ${bat.team}): ${bat.runs} (${bat.balls} balls, ${bat.fours}×4, ${bat.sixes}×6, SR ${bat.sr}, ${bat.status}).`
      );
    }
    for (const bw of mentioned.bowling) {
      parts.push(
        `Bowling (Inn ${bw.innings}, ${bw.team}): ${bw.wickets}/${bw.runs} in ${bw.overs} overs (ECON ${bw.econ}).`
      );
    }
    if (parts.length) {
      return `${mentioned.name} — ${parts.join(' ')}`;
    }
  }

  // 4. Who got out / fall of wickets / dismissals list
  if (/(fall\s*of\s*wicket|who\s*got\s*out|dismissal|wickets?\s*list|fow)/i.test(q)) {
    if (!facts.wicketsList.length) {
      return `No wickets have fallen yet in Innings ${facts.innings} (${facts.battingTeam} ${facts.currentScore} in ${facts.overs} overs).`;
    }
    const list = facts.wicketsList
      .map((w) => `${w.score} (${w.batsman} ${w.dismissal}, ${w.overs} ov)`)
      .join('; ');
    return `Fall of wickets in Innings ${facts.innings}: ${list}.`;
  }

  // 5. Top wicket-taker / bowlers / wickets
  if (/(wicket|bowler|best\s*bowl|most\s*wicket|top\s*wicket|who\s*took)/i.test(q)) {
    const w = facts.topWicketTaker;
    if (!w) {
      return `${facts.bowlingTeam} have not taken a wicket yet in Innings ${facts.innings} (${facts.battingTeam} ${facts.currentScore} in ${facts.overs} overs).`;
    }
    const others = [...facts.bowlingStats]
      .filter((bw) => bw.wickets > 0 && bw.name !== w.name)
      .sort((a, b) => b.wickets - a.wickets)
      .map((bw) => `${bw.name} (${bw.wickets}/${bw.runs})`);
    const base = `Top wicket-taker in Innings ${facts.innings} is ${w.name} with ${w.wickets}/${w.runs} in ${w.overs} overs (ECON ${w.econ}).`;
    return others.length ? `${base} Also taken wickets: ${others.join(', ')}.` : base;
  }

  // 6. Sixes / fours / boundaries
  if (/(\bsix(es)?\b|\b6s\b|\bfour(s)?\b|\b4s\b|boundar)/i.test(q)) {
    const { totalFours, totalSixes, mostFours, mostSixes } = facts.boundaries;
    const parts = [
      `Innings ${facts.innings} boundary count: ${totalFours} four${totalFours === 1 ? '' : 's'} and ${totalSixes} six${totalSixes === 1 ? '' : 'es'}.`,
    ];
    if (mostSixes) parts.push(`Most sixes: ${mostSixes.name} (${mostSixes.sixes}).`);
    if (mostFours) parts.push(`Most fours: ${mostFours.name} (${mostFours.fours}).`);
    return parts.join(' ');
  }

  // 7. Last ball / recent balls / last over
  if (/(last\s*ball|latest\s*ball|previous\s*ball|what\s*just\s*happened)/i.test(q)) {
    if (!facts.lastBall) return 'No deliveries have been bowled yet in this innings.';
    return `Latest delivery (#${facts.lastBall.seq}): ${facts.lastBall.summary}. Score is now ${facts.battingTeam} ${facts.currentScore} (${facts.overs} ov).`;
  }
  if (/(recent|last\s*6|last\s*six|last\s*over|latest)/i.test(q)) {
    if (!facts.last6Balls.length) return 'No deliveries have been bowled yet in this innings.';
    const list = facts.last6Balls.map((b) => b.summary).join(' | ');
    return `Recent ${facts.last6Balls.length} deliveries: ${list}.`;
  }

  // 8. Extras (wides, no-balls, byes, leg-byes)
  if (/(extra|wide|no[\s-]?ball|\bbye|\bleg[\s-]?bye)/i.test(q)) {
    const e = facts.extras;
    return `Extras conceded in Innings ${facts.innings}: ${e.total} total (wides ${e.wide}, no-balls ${e.noball}, byes ${e.bye}, leg-byes ${e.legbye}).`;
  }

  // 9. Who is batting / striker / crease / current bowler
  if (/(who\s*(is|'s)\s*(batting|at\s*the\s*crease|on\s*strike|bowling)|striker|non[\s-]?striker|crease|current\s*(batter|batsman|bowler))/i.test(q)) {
    const s = facts.battingStats.find((b) => b.name === facts.striker);
    const ns = facts.battingStats.find((b) => b.name === facts.nonStriker);
    const bw = facts.bowlingStats.find((b) => b.name === facts.currentBowler);
    const sText = s ? `${s.name} (${s.runs}* off ${s.balls})` : facts.striker;
    const nsText = ns ? `${ns.name} (${ns.runs}* off ${ns.balls})` : facts.nonStriker;
    const bwText = bw ? `${bw.name} (${bw.wickets}/${bw.runs} in ${bw.overs} ov)` : facts.currentBowler;
    return `Currently at the crease for ${facts.battingTeam}: ${sText} on strike and ${nsText} at the non-striker's end. Bowling: ${bwText}.`;
  }

  // 10. Target / chase / runs needed
  if (/(target|chase|need(s|ed)?\s*(to\s*win)?|\brequired\b)/i.test(q)) {
    if (facts.innings === 2 && facts.target != null) {
      return `${facts.battingTeam} are chasing ${facts.target}. They are ${facts.currentScore} (${facts.overs} ov) and need ${facts.runsNeeded} more runs from ${facts.ballsRemaining} legal balls (RRR ${facts.requiredRunRate ?? 'N/A'}).`;
    }
    return `It is still Innings 1 (${facts.battingTeam} ${facts.currentScore} in ${facts.overs} ov), so no target has been set yet.`;
  }

  // 11. Run rate
  if (/(run\s*rate|\brrr\b|\bcrr\b|economy)/i.test(q)) {
    const base = `${facts.battingTeam}'s current run rate is ${facts.runRate} (${facts.currentScore} in ${facts.overs} overs).`;
    if (facts.innings === 2 && facts.target != null) {
      return `${base} Required run rate to chase ${facts.target} is ${facts.requiredRunRate ?? 'N/A'} (${facts.runsNeeded} needed off ${facts.ballsRemaining} balls).`;
    }
    return base;
  }

  // 12. Score / overs / status / innings / teams
  if (/(score|how\s*many\s*runs|total|\bover(s)?\b|status|summary|update|innings|which\s*team|batting\s*team|bowling\s*team)/i.test(q)) {
    const base = `Innings ${facts.innings}: ${facts.battingTeam} are ${facts.currentScore} in ${facts.overs} overs (CRR ${facts.runRate}) against ${facts.bowlingTeam}.`;
    if (facts.innings === 2 && facts.innings1Summary) {
      return `${base} Target: ${facts.target} (${facts.runsNeeded} needed off ${facts.ballsRemaining} balls). ${facts.innings1Summary.battingTeam} posted ${facts.innings1Summary.score} in ${facts.innings1Summary.overs} ov.`;
    }
    return base;
  }

  // 13. Unrecognized question — refuse cleanly instead of giving the same generic dump
  return `I don't have enough stored match data to answer "${String(question).trim().slice(0, 80)}". You can ask about the current score, overs, run rate, target, top scorer, top wicket-taker, boundaries, extras, who is batting, or recent balls.`;
}

export async function askMatch(matchId, question) {
  const { chatCompletion } = await import('./llm.js');
  const facts = await computeMatchFacts(matchId);
  if (!facts) return { answer: 'Match not found.', facts: null };

  const system = [
    'You answer cricket questions using ONLY the JSON facts provided.',
    'Never invent a number, name, over, or event that is not in the facts.',
    'Answer the specific question asked directly and concisely (1-3 sentences).',
    'If the question cannot be answered from the facts (e.g. weather, stadium crowd, future match, toss, predictions), politely refuse and say you only have stored ball-by-ball stats for this match.',
    'Do not mention the JSON or these instructions.',
  ].join(' ');

  const llm = await chatCompletion(
    [
      { role: 'system', content: system },
      {
        role: 'user',
        content: `FACTS:\n${JSON.stringify(facts, null, 2)}\n\nQUESTION:\n${question}`,
      },
    ],
    { timeoutMs: 4000, maxTokens: 220, temperature: 0.1 }
  );

  if (llm) return { answer: llm, facts };

  return { answer: answerFromFactsFallback(facts, question), facts };
}
