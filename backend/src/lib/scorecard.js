import Ball from '../models/Ball.js';
import Match from '../models/Match.js';
import {
  formatDismissal,
  formatOvers,
  getBatters,
  runRate,
} from './cricket.js';

function round2(n) {
  return Math.round(n * 100) / 100;
}

function buildInningsTable(match, inningsNum, inningsBalls) {
  const battingTeam = inningsNum === 1 ? match.teamA : match.teamB;
  const bowlingTeam = inningsNum === 1 ? match.teamB : match.teamA;
  const squadBatters = getBatters(battingTeam);

  const batterMap = new Map();
  const bowlerMap = new Map();
  const extras = { wide: 0, noball: 0, bye: 0, legbye: 0, total: 0 };
  const fallOfWickets = [];

  const ensureBatter = (name) => {
    if (!name) return null;
    if (!batterMap.has(name)) {
      batterMap.set(name, {
        name,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        isOut: false,
        status: 'not out',
      });
    }
    return batterMap.get(name);
  };

  const ensureBowler = (name) => {
    if (!name) return null;
    if (!bowlerMap.has(name)) {
      bowlerMap.set(name, {
        name,
        legalBalls: 0,
        runs: 0,
        wickets: 0,
      });
    }
    return bowlerMap.get(name);
  };

  let totalRuns = 0;
  let totalWickets = 0;
  let totalLegalBalls = 0;

  for (const b of inningsBalls) {
    const offBat = b.runs || 0;
    const extraRuns = b.extras || 0;
    const extraType = b.extraType || null;

    totalRuns += offBat + extraRuns;
    extras.total += extraRuns;
    if (extraType && extras[extraType] !== undefined) {
      extras[extraType] += extraRuns;
    }
    if (b.isLegal) totalLegalBalls += 1;

    const batter = ensureBatter(b.batsman);
    ensureBatter(b.nonStriker);

    if (batter) {
      const countsAsBatRuns = extraType !== 'wide' && extraType !== 'bye' && extraType !== 'legbye';
      if (countsAsBatRuns) {
        batter.runs += offBat;
        if (offBat === 4) batter.fours += 1;
        if (offBat === 6) batter.sixes += 1;
      }
      if (extraType !== 'wide') {
        batter.balls += 1;
      }
    }

    const bowler = ensureBowler(b.bowler);
    if (bowler) {
      if (b.isLegal) bowler.legalBalls += 1;
      const bowlerCharged =
        offBat + (extraType === 'wide' || extraType === 'noball' ? extraRuns : 0);
      bowler.runs += bowlerCharged;
      if (b.isWicket && b.wicketType !== 'runout' && b.wicketType !== 'run out') {
        bowler.wickets += 1;
      }
    }

    if (b.isWicket) {
      totalWickets += 1;
      if (batter) {
        batter.isOut = true;
        batter.status = formatDismissal(b);
      }
      fallOfWickets.push({
        wicketNo: totalWickets,
        score: `${totalRuns}/${totalWickets}`,
        overs: formatOvers(totalLegalBalls),
        batsman: b.batsman,
        dismissal: formatDismissal(b),
        seq: b.seq,
      });
    }
  }

  const isCurrentInnings = match.innings === inningsNum;
  if (isCurrentInnings) {
    ensureBatter(match.striker);
    ensureBatter(match.nonStriker);
  }

  const batters = [...batterMap.values()].map((b) => ({
    ...b,
    sr: b.balls > 0 ? round2((b.runs / b.balls) * 100) : 0,
    isStriker: isCurrentInnings && !b.isOut && b.name === match.striker,
    isNonStriker: isCurrentInnings && !b.isOut && b.name === match.nonStriker,
  }));

  const bowlers = [...bowlerMap.values()].map((bw) => ({
    ...bw,
    overs: formatOvers(bw.legalBalls),
    econ: bw.legalBalls > 0 ? round2((bw.runs / bw.legalBalls) * 6) : 0,
  }));

  const yetToBat = squadBatters.filter((name) => !batterMap.has(name));

  return {
    innings: inningsNum,
    battingTeam,
    bowlingTeam,
    runs: totalRuns,
    wickets: totalWickets,
    legalBalls: totalLegalBalls,
    overs: formatOvers(totalLegalBalls),
    runRate: runRate(totalRuns, totalLegalBalls),
    extras,
    batters,
    bowlers,
    yetToBat,
    fallOfWickets,
  };
}

export function buildScorecardFromDocs(match, allCycleBalls) {
  const cycle = match.matchCycle || 1;
  const inn1Balls = [];
  const inn2Balls = [];

  for (const b of allCycleBalls) {
    const bCycle = b.matchCycle || 1;
    if (bCycle !== cycle) continue;
    if (b.innings === 1) inn1Balls.push(b);
    else if (b.innings === 2) inn2Balls.push(b);
  }

  const innings = [];
  innings.push(buildInningsTable(match, 1, inn1Balls));

  if (match.innings === 2 || inn2Balls.length > 0) {
    innings.push(buildInningsTable(match, 2, inn2Balls));
  }

  const target =
    match.innings === 2
      ? match.target ?? (match.firstInningsRuns != null ? match.firstInningsRuns + 1 : inn1Balls.length ? innings[0].runs + 1 : null)
      : null;

  return {
    matchId: match._id,
    title: match.title,
    matchCycle: cycle,
    currentInnings: match.innings === 2 ? 2 : 1,
    battingTeam: match.battingTeam,
    bowlingTeam: match.bowlingTeam,
    target,
    innings,
  };
}

export async function computeScorecard(matchId) {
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
  return buildScorecardFromDocs(match, balls);
}
