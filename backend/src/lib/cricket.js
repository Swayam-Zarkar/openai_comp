export function formatOvers(legalBalls) {
  const overs = Math.floor(legalBalls / 6);
  const balls = legalBalls % 6;
  return `${overs}.${balls}`;
}

export function runRate(runs, legalBalls) {
  if (!legalBalls) return 0;
  return Math.round((runs / legalBalls) * 6 * 100) / 100;
}

export function runsToBucket(runs) {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

export function predictionPoints(guess, actual) {
  if (guess === actual) return 10;
  const adjacent = {
    '0-5': ['6-10'],
    '6-10': ['0-5', '11+'],
    '11+': ['6-10'],
  };
  if ((adjacent[guess] || []).includes(actual)) return 3;
  return 0;
}

export function isLegalDelivery(extraType) {
  return extraType !== 'wide' && extraType !== 'noball';
}

export const TEAM_LINEUPS = {
  India: {
    batters: [
      'Rohit Sharma',
      'Shubman Gill',
      'Virat Kohli',
      'Suryakumar Yadav',
      'Rishabh Pant',
      'Hardik Pandya',
      'Ravindra Jadeja',
      'Axar Patel',
      'Kuldeep Yadav',
      'Mohammed Siraj',
      'Jasprit Bumrah',
    ],
    bowlers: [
      'Jasprit Bumrah',
      'Arshdeep Singh',
      'Mohammed Siraj',
      'Hardik Pandya',
      'Ravindra Jadeja',
      'Kuldeep Yadav',
    ],
  },
  Australia: {
    batters: [
      'David Warner',
      'Travis Head',
      'Mitchell Marsh',
      'Glenn Maxwell',
      'Marcus Stoinis',
      'Tim David',
      'Josh Inglis',
      'Pat Cummins',
      'Mitchell Starc',
      'Adam Zampa',
      'Josh Hazlewood',
    ],
    bowlers: [
      'Mitchell Starc',
      'Josh Hazlewood',
      'Pat Cummins',
      'Adam Zampa',
      'Glenn Maxwell',
      'Mitchell Marsh',
    ],
  },
};

export const BATSMEN = TEAM_LINEUPS.India.batters;
export const BOWLERS = TEAM_LINEUPS.Australia.bowlers;

export function getBatters(team) {
  return TEAM_LINEUPS[team]?.batters || TEAM_LINEUPS.India.batters;
}

export function getBowlers(team) {
  return TEAM_LINEUPS[team]?.bowlers || TEAM_LINEUPS.Australia.bowlers;
}

export function getCurrentBowler(match) {
  const bowlers = getBowlers(match.bowlingTeam);
  const idx = Number.isInteger(match.currentBowlerIdx) ? match.currentBowlerIdx : 0;
  return bowlers[idx % bowlers.length];
}

export function shortPlayerName(name) {
  if (!name) return '';
  const parts = String(name).trim().split(/\s+/);
  return parts[parts.length - 1];
}

export function formatDismissal(ball) {
  if (!ball?.isWicket) return 'not out';
  const bowlerShort = shortPlayerName(ball.bowler);
  const fielderShort = shortPlayerName(ball.fielder);
  const wt = (ball.wicketType || 'out').toLowerCase();
  if (wt === 'bowled') return `b ${bowlerShort}`;
  if (wt === 'caught') {
    if (ball.fielder && ball.fielder === ball.bowler) return `c & b ${bowlerShort}`;
    if (fielderShort) return `c ${fielderShort} b ${bowlerShort}`;
    return `caught b ${bowlerShort}`;
  }
  if (wt === 'lbw') return `lbw b ${bowlerShort}`;
  if (wt === 'stumped') return fielderShort ? `st ${fielderShort} b ${bowlerShort}` : `st b ${bowlerShort}`;
  if (wt === 'runout' || wt === 'run out') return fielderShort ? `run out (${fielderShort})` : 'run out';
  return `${wt} b ${bowlerShort}`;
}

export function formatBallOver(over, legalBallInOver) {
  const completedOvers = Math.max(0, (over || 1) - 1);
  if (legalBallInOver >= 6) return `${completedOvers + 1}.0`;
  return `${completedOvers}.${legalBallInOver || 0}`;
}

/** Pre-scripted exhibition deliveries. Legal balls increment overs; wides/no-balls do not. */
export const SCRIPT = [
  { runs: 0, extras: 0, extraType: null, isWicket: false },
  { runs: 1, extras: 0, extraType: null, isWicket: false },
  { runs: 4, extras: 0, extraType: null, isWicket: false },
  { runs: 0, extras: 1, extraType: 'wide', isWicket: false },
  { runs: 2, extras: 0, extraType: null, isWicket: false },
  { runs: 6, extras: 0, extraType: null, isWicket: false },
  { runs: 0, extras: 0, extraType: null, isWicket: false },
  { runs: 1, extras: 1, extraType: 'noball', isWicket: false },
  { runs: 3, extras: 0, extraType: null, isWicket: false },
  { runs: 1, extras: 0, extraType: null, isWicket: false },
  { runs: 0, extras: 0, extraType: null, isWicket: true, wicketType: 'caught' },
  { runs: 4, extras: 0, extraType: null, isWicket: false },
  { runs: 0, extras: 0, extraType: null, isWicket: false },
  { runs: 2, extras: 0, extraType: null, isWicket: false },
  { runs: 0, extras: 1, extraType: 'wide', isWicket: false },
  { runs: 1, extras: 0, extraType: null, isWicket: false },
  { runs: 6, extras: 0, extraType: null, isWicket: false },
  { runs: 0, extras: 2, extraType: 'bye', isWicket: false },
  { runs: 1, extras: 0, extraType: null, isWicket: false },
  { runs: 0, extras: 0, extraType: null, isWicket: false },
  { runs: 4, extras: 0, extraType: null, isWicket: false },
  { runs: 2, extras: 0, extraType: null, isWicket: false },
  { runs: 0, extras: 1, extraType: 'legbye', isWicket: false },
  { runs: 1, extras: 0, extraType: null, isWicket: false },
  { runs: 0, extras: 0, extraType: null, isWicket: true, wicketType: 'bowled' },
  { runs: 0, extras: 0, extraType: null, isWicket: false },
  { runs: 6, extras: 0, extraType: null, isWicket: false },
  { runs: 1, extras: 0, extraType: null, isWicket: false },
  { runs: 4, extras: 0, extraType: null, isWicket: false },
  { runs: 2, extras: 0, extraType: null, isWicket: false },
  { runs: 0, extras: 1, extraType: 'noball', isWicket: false },
  { runs: 1, extras: 0, extraType: null, isWicket: false },
  { runs: 0, extras: 0, extraType: null, isWicket: false },
  { runs: 3, extras: 0, extraType: null, isWicket: false },
  { runs: 1, extras: 0, extraType: null, isWicket: false },
  { runs: 4, extras: 0, extraType: null, isWicket: false },
];

export function serializeBall(ball) {
  const doc = typeof ball.toObject === 'function' ? ball.toObject() : ball;
  return {
    type: 'ball',
    seq: doc.seq,
    matchId: doc.matchId,
    matchCycle: doc.matchCycle || 1,
    innings: doc.innings,
    over: doc.over,
    legalBallInOver: doc.legalBallInOver,
    isLegal: doc.isLegal,
    runs: doc.runs,
    extras: doc.extras,
    extraType: doc.extraType,
    isWicket: doc.isWicket,
    wicketType: doc.wicketType,
    fielder: doc.fielder || null,
    batsman: doc.batsman,
    bowler: doc.bowler,
    nonStriker: doc.nonStriker,
    commentary: doc.commentary,
    scoreboard: doc.scoreboard,
  };
}

export function serializeMatch(match) {
  const legal = match.inningsLegalBalls || 0;
  return {
    id: match._id,
    title: match.title,
    teamA: match.teamA,
    teamB: match.teamB,
    battingTeam: match.battingTeam,
    bowlingTeam: match.bowlingTeam,
    status: match.status,
    matchCycle: match.matchCycle || 1,
    innings: match.innings,
    runs: match.runs,
    wickets: match.wickets,
    overs: formatOvers(legal),
    legalBalls: legal,
    runRate: runRate(match.runs, legal),
    striker: match.striker,
    nonStriker: match.nonStriker,
    bowler: getCurrentBowler(match),
    target: match.target ?? null,
    firstInningsRuns: match.firstInningsRuns ?? null,
    maxOvers: match.maxOvers,
  };
}
