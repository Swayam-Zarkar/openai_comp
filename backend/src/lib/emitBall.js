import Ball from '../models/Ball.js';
import Match from '../models/Match.js';
import Prediction from '../models/Prediction.js';
import { MATCH_EVENTS_CHANNEL, publishEvent } from '../redis.js';
import { generateBallCommentary } from './llm.js';
import { computeScorecard } from './scorecard.js';
import {
  SCRIPT,
  formatOvers,
  getBatters,
  getBowlers,
  isLegalDelivery,
  predictionPoints,
  runRate,
  runsToBucket,
  serializeBall,
} from './cricket.js';

const locks = new Map();

function withMatchLock(matchId, fn) {
  const prev = locks.get(matchId) || Promise.resolve();
  const next = prev.then(fn, fn);
  locks.set(
    matchId,
    next.catch(() => {})
  );
  return next;
}

function scoreboardSnapshot(
  { runs, wickets, inningsLegalBalls, striker, nonStriker },
  { innings, matchCycle, bowler, battingTeam, bowlingTeam, target }
) {
  return {
    runs,
    wickets,
    legalBalls: inningsLegalBalls,
    overs: formatOvers(inningsLegalBalls),
    runRate: runRate(runs, inningsLegalBalls),
    innings,
    matchCycle,
    battingTeam,
    bowlingTeam,
    striker,
    nonStriker,
    bowler,
    target: target ?? null,
  };
}

function computeNextInningsOrLoop(state) {
  let {
    innings,
    matchCycle,
    battingTeam,
    bowlingTeam,
    firstInningsRuns,
    target,
    teamA,
    teamB,
  } = state;

  if (innings === 1) {
    // End of Innings 1 -> Transition to Innings 2 (swap teams & lineups)
    firstInningsRuns = state.runs;
    target = state.runs + 1;
    const prevBatting = battingTeam;
    battingTeam = bowlingTeam;
    bowlingTeam = prevBatting;
    innings = 2;
  } else {
    // End of Innings 2 -> Loop cleanly back to Innings 1 (never innings 3 or 4)
    matchCycle = (matchCycle || 1) + 1;
    innings = 1;
    battingTeam = teamA;
    bowlingTeam = teamB;
    firstInningsRuns = null;
    target = null;
  }

  const nextBatters = getBatters(battingTeam);
  return {
    ...state,
    innings,
    matchCycle,
    battingTeam,
    bowlingTeam,
    firstInningsRuns,
    target,
    runs: 0,
    wickets: 0,
    inningsLegalBalls: 0,
    striker: nextBatters[0],
    nonStriker: nextBatters[1],
    nextBatterIdx: 2,
    currentBowlerIdx: 0,
  };
}

function normalizeMatchState(match) {
  let innings = match.innings;
  let matchCycle = match.matchCycle && match.matchCycle >= 1 ? match.matchCycle : 1;
  let battingTeam = match.battingTeam;
  let bowlingTeam = match.bowlingTeam;
  let firstInningsRuns = match.firstInningsRuns ?? null;
  let target = match.target ?? null;
  let runs = match.runs || 0;
  let wickets = match.wickets || 0;
  let inningsLegalBalls = match.inningsLegalBalls || 0;
  let striker = match.striker;
  let nonStriker = match.nonStriker;
  let nextBatterIdx = match.nextBatterIdx ?? 2;
  let currentBowlerIdx = match.currentBowlerIdx ?? 0;

  if (innings !== 1 && innings !== 2) {
    innings = 1;
    battingTeam = match.teamA;
    bowlingTeam = match.teamB;
    firstInningsRuns = null;
    target = null;
    runs = 0;
    wickets = 0;
    inningsLegalBalls = 0;
    nextBatterIdx = 2;
    currentBowlerIdx = 0;
  }

  const batters = getBatters(battingTeam);
  if (!batters.includes(striker) || !batters.includes(nonStriker) || striker === nonStriker) {
    striker = batters[0];
    nonStriker = batters[1];
    nextBatterIdx = 2;
  }

  return {
    teamA: match.teamA,
    teamB: match.teamB,
    innings,
    matchCycle,
    battingTeam,
    bowlingTeam,
    firstInningsRuns,
    target,
    runs,
    wickets,
    inningsLegalBalls,
    striker,
    nonStriker,
    nextBatterIdx,
    currentBowlerIdx,
    maxOvers: match.maxOvers || 20,
    scriptIndex: match.scriptIndex || 0,
    nextSeq: match.nextSeq || 0,
  };
}

async function scoreOverPredictions(matchId, matchCycle, innings, over) {
  const cycleFilter =
    matchCycle === 1
      ? { $or: [{ matchCycle: 1 }, { matchCycle: { $exists: false } }] }
      : { matchCycle };
  const balls = await Ball.find({ matchId, innings, over, ...cycleFilter }).lean();
  const actualRuns = balls.reduce((sum, b) => sum + (b.runs || 0) + (b.extras || 0), 0);
  const actualBucket = runsToBucket(actualRuns);
  const preds = await Prediction.find({ matchId, innings, over, scored: false });
  await Promise.all(
    preds.map((p) => {
      p.points = predictionPoints(p.bucket, actualBucket);
      p.scored = true;
      p.actualRuns = actualRuns;
      p.actualBucket = actualBucket;
      return p.save();
    })
  );
  await publishEvent(MATCH_EVENTS_CHANNEL, {
    type: 'over_complete',
    matchId,
    matchCycle,
    innings,
    over,
    actualRuns,
    actualBucket,
  });
}

async function attachCommentary(ball) {
  try {
    const commentary = await generateBallCommentary(ball);
    await Ball.updateOne({ _id: ball._id }, { $set: { commentary } });
    await publishEvent(MATCH_EVENTS_CHANNEL, {
      type: 'commentary',
      matchId: ball.matchId,
      seq: ball.seq,
      commentary,
    });
  } catch (err) {
    console.error('commentary failed', err.message);
  }
}

async function upsertBallIdempotent(ballDoc) {
  const filter = {
    matchId: ballDoc.matchId,
    matchCycle: ballDoc.matchCycle,
    seq: ballDoc.seq,
  };
  try {
    const ball = await Ball.findOneAndUpdate(
      filter,
      { $setOnInsert: ballDoc },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    return { ball, created: true };
  } catch (err) {
    // Handle unique index conflict ({ matchId: 1, seq: 1 }) gracefully across retries/cycles
    if (err?.code === 11000) {
      const existing = await Ball.findOne({
        matchId: ballDoc.matchId,
        seq: ballDoc.seq,
      });
      if (existing) {
        console.warn(
          `Duplicate ball write skipped (E11000): matchId=${ballDoc.matchId} seq=${ballDoc.seq} cycle=${ballDoc.matchCycle}`
        );
        return { ball: existing, created: false };
      }
    }
    throw err;
  }
}

async function emitNextBallInner(matchId) {
  const match = await Match.findById(matchId).lean();
  if (!match) throw new Error('Match not found');

  // Reconcile seq against highest persisted Ball so seq strictly moves forward across restarts/retries
  const highestBall = await Ball.findOne({ matchId })
    .sort({ seq: -1 })
    .select('seq')
    .lean();

  const expectedPrevNextSeq = match.nextSeq || 0;
  const expectedPrevCycle = match.matchCycle || 1;
  const expectedPrevInnings = match.innings || 1;
  const expectedPrevLegalBalls = match.inningsLegalBalls || 0;

  const state = normalizeMatchState(match);
  const batters = getBatters(state.battingTeam);
  const bowlers = getBowlers(state.bowlingTeam);
  const fieldingSquad = getBatters(state.bowlingTeam);

  const event = SCRIPT[state.scriptIndex % SCRIPT.length];
  const extraType = event.extraType || null;
  const isLegal = isLegalDelivery(extraType);
  const over = Math.floor(state.inningsLegalBalls / 6) + 1;
  const legalBallInOver = (state.inningsLegalBalls % 6) + (isLegal ? 1 : 0);

  const batsman = state.striker;
  const bowler = bowlers[state.currentBowlerIdx % bowlers.length];
  const nonStriker = state.nonStriker;
  const inningsAtBall = state.innings;
  const cycleAtBall = state.matchCycle;
  const battingTeamAtBall = state.battingTeam;
  const bowlingTeamAtBall = state.bowlingTeam;
  const targetAtBall = state.target ?? null;

  const baseSeq = Math.max(expectedPrevNextSeq, highestBall?.seq || 0);
  const claimedSeq = baseSeq + 1;

  const fielder =
    event.isWicket && event.wicketType === 'caught'
      ? fieldingSquad[(claimedSeq + state.currentBowlerIdx) % fieldingSquad.length]
      : null;

  let nextState = {
    ...state,
    nextSeq: claimedSeq,
    scriptIndex: (state.scriptIndex + 1) % SCRIPT.length,
    runs: state.runs + (event.runs || 0) + (event.extras || 0),
  };

  let overCompleted = false;
  if (isLegal) {
    nextState.inningsLegalBalls += 1;
    if (nextState.inningsLegalBalls % 6 === 0) overCompleted = true;
  }

  let inningsEnded = false;
  if (event.isWicket) {
    nextState.wickets += 1;
    if (nextState.wickets >= 10) {
      inningsEnded = true;
    } else {
      nextState.striker = batters[Math.min(nextState.nextBatterIdx, batters.length - 1)];
      nextState.nextBatterIdx += 1;
    }
  } else if (isLegal && (event.runs || 0) % 2 === 1) {
    const tmp = nextState.striker;
    nextState.striker = nextState.nonStriker;
    nextState.nonStriker = tmp;
  }

  if (nextState.inningsLegalBalls >= nextState.maxOvers * 6) {
    inningsEnded = true;
  }
  if (inningsAtBall === 2 && targetAtBall != null && nextState.runs >= targetAtBall) {
    inningsEnded = true;
  }

  if (overCompleted && !inningsEnded) {
    const tmp = nextState.striker;
    nextState.striker = nextState.nonStriker;
    nextState.nonStriker = tmp;
    nextState.currentBowlerIdx = (nextState.currentBowlerIdx + 1) % bowlers.length;
  }

  const nextBowler = inningsEnded ? bowler : bowlers[nextState.currentBowlerIdx % bowlers.length];
  const snapshot = scoreboardSnapshot(nextState, {
    innings: inningsAtBall,
    matchCycle: cycleAtBall,
    bowler: nextBowler,
    battingTeam: battingTeamAtBall,
    bowlingTeam: bowlingTeamAtBall,
    target: targetAtBall,
  });

  if (inningsEnded) {
    nextState = computeNextInningsOrLoop(nextState);
  }

  // Optimistically claim this exact match state slot BEFORE writing Ball so
  // concurrent instances / simulator ticks cannot emit conflicting deliveries for the same over.ball
  const claimedMatch = await Match.findOneAndUpdate(
    {
      _id: matchId,
      nextSeq: expectedPrevNextSeq,
      matchCycle: expectedPrevCycle,
      innings: expectedPrevInnings,
      inningsLegalBalls: expectedPrevLegalBalls,
    },
    {
      $set: {
        nextSeq: nextState.nextSeq,
        scriptIndex: nextState.scriptIndex,
        matchCycle: nextState.matchCycle,
        innings: nextState.innings,
        battingTeam: nextState.battingTeam,
        bowlingTeam: nextState.bowlingTeam,
        firstInningsRuns: nextState.firstInningsRuns,
        target: nextState.target,
        runs: nextState.runs,
        wickets: nextState.wickets,
        inningsLegalBalls: nextState.inningsLegalBalls,
        striker: nextState.striker,
        nonStriker: nextState.nonStriker,
        nextBatterIdx: nextState.nextBatterIdx,
        currentBowlerIdx: nextState.currentBowlerIdx,
      },
    },
    { new: true }
  );

  if (!claimedMatch) {
    // Another instance already advanced this delivery slot — skip cleanly without duplicate write
    console.warn(
      `Skipped concurrent ball slot: matchId=${matchId} prevSeq=${expectedPrevNextSeq} ov=${over}.${legalBallInOver}`
    );
    return null;
  }

  const ballDoc = {
    matchId,
    matchCycle: cycleAtBall,
    seq: claimedSeq,
    innings: inningsAtBall,
    over,
    legalBallInOver,
    isLegal,
    runs: event.runs || 0,
    extras: event.extras || 0,
    extraType,
    isWicket: Boolean(event.isWicket),
    wicketType: event.isWicket ? event.wicketType || 'out' : null,
    fielder,
    batsman,
    bowler,
    nonStriker,
    commentary: null,
    scoreboard: snapshot,
  };

  const { ball, created } = await upsertBallIdempotent(ballDoc);
  const payload = serializeBall(ball);

  if (!created) {
    return payload;
  }

  const scorecard = await computeScorecard(matchId).catch(() => null);
  const eventPayload = scorecard ? { ...payload, scorecard } : payload;
  await publishEvent(MATCH_EVENTS_CHANNEL, eventPayload);

  if (overCompleted) {
    scoreOverPredictions(matchId, cycleAtBall, inningsAtBall, over).catch((err) =>
      console.error('scoring failed', err.message)
    );
  }

  setImmediate(() => attachCommentary(ball));
  return eventPayload;
}

export function emitNextBall(matchId) {
  return withMatchLock(matchId, () => emitNextBallInner(matchId));
}
