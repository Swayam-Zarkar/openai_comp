import bcrypt from 'bcryptjs';
import Ball from '../models/Ball.js';
import Match from '../models/Match.js';
import Prediction from '../models/Prediction.js';
import User from '../models/User.js';
import { TEAM_LINEUPS, getBatters } from './cricket.js';

function cleanDemoState() {
  const indiaBatters = getBatters('India');
  return {
    title: 'India vs Australia — Exhibition T20',
    teamA: 'India',
    teamB: 'Australia',
    battingTeam: 'India',
    bowlingTeam: 'Australia',
    status: 'live',
    matchCycle: 1,
    innings: 1,
    runs: 0,
    wickets: 0,
    inningsLegalBalls: 0,
    firstInningsRuns: null,
    target: null,
    nextSeq: 0,
    scriptIndex: 0,
    striker: indiaBatters[0],
    nonStriker: indiaBatters[1],
    nextBatterIdx: 2,
    currentBowlerIdx: 0,
    maxOvers: 20,
  };
}

async function detectCorruptDemoData(demo) {
  if (demo.innings > 2 || demo.innings < 1) {
    return `invalid innings=${demo.innings}`;
  }

  const badInningsBall = await Ball.exists({ matchId: 'demo', innings: { $gt: 2 } });
  if (badInningsBall) {
    return 'found old balls with innings > 2';
  }

  const indiaOnlyBatters = [...TEAM_LINEUPS.India.batters, 'Mohammed Shami'];
  const ausOnlyBatters = TEAM_LINEUPS.Australia.batters;

  // Detect old buggy innings 2 balls where Indian batters batted for Australia
  const wrongInn2Ball = await Ball.exists({
    matchId: 'demo',
    innings: 2,
    batsman: { $in: indiaOnlyBatters },
  });
  if (wrongInn2Ball) {
    return 'found innings 2 balls with India batters instead of Australia';
  }

  const wrongInn1Ball = await Ball.exists({
    matchId: 'demo',
    innings: 1,
    batsman: { $in: ausOnlyBatters },
  });
  if (wrongInn1Ball) {
    return 'found innings 1 balls with Australia batters instead of India';
  }

  const expectedBatters = getBatters(demo.battingTeam);
  if (!expectedBatters.includes(demo.striker) || !expectedBatters.includes(demo.nonStriker)) {
    return `striker/nonStriker (${demo.striker}, ${demo.nonStriker}) do not belong to ${demo.battingTeam}`;
  }

  return null;
}

export async function seedAdminAndDemo() {
  const email = (process.env.ADMIN_EMAIL || 'admin@krikbuzz.live').toLowerCase().trim();
  const password = process.env.ADMIN_PASSWORD || 'AdminPass123';
  const existing = await User.findOne({ email });
  if (!existing) {
    const hash = await bcrypt.hash(password, 10);
    await User.create({
      email,
      password: hash,
      name: 'Match Admin',
      role: 'admin',
    });
    console.log(`Seeded admin account: ${email}`);
  } else if (existing.role !== 'admin') {
    existing.role = 'admin';
    await existing.save();
    console.log(`Promoted ${email} to admin`);
  }

  let demo = await Match.findById('demo');
  if (!demo) {
    demo = await Match.create({
      _id: 'demo',
      ...cleanDemoState(),
    });
    console.log('Seeded always-live match id=demo');
    return demo;
  }

  const corruptReason = await detectCorruptDemoData(demo);
  if (corruptReason) {
    console.log(`Resetting demo match (${corruptReason})...`);
    await Ball.deleteMany({ matchId: 'demo' });
    await Prediction.deleteMany({ matchId: 'demo' });
    Object.assign(demo, cleanDemoState());
    await demo.save();
    console.log('Demo match reset cleanly to Innings 1 (India batting vs Australia bowling)');
  }

  return demo;
}
