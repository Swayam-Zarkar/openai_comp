import { Router } from 'express';
import Ball from '../models/Ball.js';
import ChatMessage from '../models/ChatMessage.js';
import Match from '../models/Match.js';
import Prediction, { BUCKETS } from '../models/Prediction.js';
import User from '../models/User.js';
import { askMatch } from '../lib/aggregates.js';
import {
  asyncHandler,
  DB_UNAVAILABLE_MESSAGE,
  isMongoNetworkError,
  requireDb,
} from '../lib/db.js';
import { emitNextBall } from '../lib/emitBall.js';
import { MATCH_EVENTS_CHANNEL, publishEvent } from '../redis.js';
import { moderateText } from '../lib/moderation.js';
import { allowChat } from '../lib/rateLimit.js';
import { computeScorecard } from '../lib/scorecard.js';
import { serializeBall, serializeMatch } from '../lib/cricket.js';
import { optionalAuth, requireAdmin, requireAuth } from '../middleware/auth.js';

const router = Router();

// Fail fast with HTTP 503 if MongoDB is disconnected or reconnecting
router.use(requireDb);

router.get(
  '/',
  asyncHandler(async (_req, res) => {
    const matches = await Match.find().sort({ _id: 1 }).lean();
    res.json(matches.map(serializeMatch));
  })
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const match = await Match.findById(req.params.id).lean();
    if (!match) return res.status(404).json({ error: 'Match not found' });
    res.json({ match: serializeMatch(match) });
  })
);

router.get(
  '/:id/scorecard',
  asyncHandler(async (req, res) => {
    const scorecard = await computeScorecard(req.params.id);
    if (!scorecard) return res.status(404).json({ error: 'Match not found' });
    res.json(scorecard);
  })
);

router.get(
  '/:id/balls',
  asyncHandler(async (req, res) => {
    const match = await Match.findById(req.params.id).lean();
    if (!match) return res.status(404).json({ error: 'Match not found' });
    const since = Number(req.query.since ?? 0);
    const seqSince = Number.isFinite(since) ? since : 0;
    const balls = await Ball.find({ matchId: req.params.id, seq: { $gt: seqSince } })
      .sort({ seq: 1 })
      .lean();
    res.json({ balls: balls.map(serializeBall) });
  })
);

router.post(
  '/:id/predictions',
  requireAuth,
  asyncHandler(async (req, res, next) => {
    try {
      const matchId = req.params.id;
      const match = await Match.findById(matchId);
      if (!match) return res.status(404).json({ error: 'Match not found' });

      const innings = Number(req.body?.innings);
      const over = Number(req.body?.over);
      const bucket = String(req.body?.bucket || '');
      if (!Number.isInteger(innings) || innings < 1 || innings > 2) {
        return res.status(400).json({ error: 'innings must be 1 or 2' });
      }
      if (!Number.isInteger(over) || over < 1) {
        return res.status(400).json({ error: 'over must be a 1-based positive integer' });
      }
      if (!BUCKETS.includes(bucket)) {
        return res.status(400).json({ error: 'bucket must be "0-5", "6-10", or "11+"' });
      }

      const cycle = match.matchCycle || 1;
      const cycleFilter =
        cycle === 1
          ? { $or: [{ matchCycle: 1 }, { matchCycle: { $exists: false } }] }
          : { matchCycle: cycle };
      const started = await Ball.exists({ matchId, innings, over, ...cycleFilter });
      if (started) {
        return res.status(409).json({ error: 'Over is locked — it has already started or completed' });
      }

      const prediction = await Prediction.create({
        matchId,
        userId: req.user._id,
        innings,
        over,
        bucket,
      });
      return res.status(201).json({
        prediction: {
          id: String(prediction._id),
          matchId,
          innings,
          over,
          bucket,
          points: prediction.points,
          scored: prediction.scored,
        },
      });
    } catch (err) {
      if (err.code === 11000) {
        return res.status(409).json({ error: 'You already predicted this over' });
      }
      if (isMongoNetworkError(err)) {
        return res.status(503).json({ error: DB_UNAVAILABLE_MESSAGE });
      }
      return next(err);
    }
  })
);

router.get(
  '/:id/leaderboard',
  asyncHandler(async (req, res) => {
    const matchId = req.params.id;
    const match = await Match.findById(matchId).lean();
    if (!match) return res.status(404).json({ error: 'Match not found' });

    const rows = await Prediction.aggregate([
      { $match: { matchId, scored: true } },
      { $group: { _id: '$userId', points: { $sum: '$points' } } },
      { $sort: { points: -1 } },
    ]);

    const users = await User.find({ _id: { $in: rows.map((r) => r._id) } })
      .select('name email')
      .lean();
    const byId = new Map(users.map((u) => [String(u._id), u]));

    const leaderboard = rows.map((r, i) => {
      const u = byId.get(String(r._id));
      return {
        rank: i + 1,
        userId: String(r._id),
        name: u?.name || 'Fan',
        points: r.points,
      };
    });
    res.json({ leaderboard });
  })
);

router.get(
  '/:id/chat',
  asyncHandler(async (req, res) => {
    const matchId = req.params.id;
    const match = await Match.findById(matchId).lean();
    if (!match) return res.status(404).json({ error: 'Match not found' });
    const messages = await ChatMessage.find({ matchId }).sort({ createdAt: -1 }).limit(50).lean();
    res.json({
      messages: messages.reverse().map((m) => ({
        type: 'chat',
        id: String(m._id),
        matchId: m.matchId,
        userId: String(m.userId),
        name: m.name,
        text: m.text,
        createdAt: m.createdAt,
      })),
    });
  })
);

router.post(
  '/:id/chat',
  requireAuth,
  asyncHandler(async (req, res) => {
    const matchId = req.params.id;
    const match = await Match.findById(matchId).lean();
    if (!match) return res.status(404).json({ error: 'Match not found' });
    const text = String(req.body?.text || '').trim();
    if (!text) return res.status(400).json({ error: 'text is required' });
    if (text.length > 500) return res.status(400).json({ error: 'text too long' });

    if (!allowChat(req.user._id)) {
      return res.status(429).json({ error: 'Rate limit: max 5 messages per 10 seconds' });
    }

    const moderation = await moderateText(text);
    if (!moderation.allowed) {
      return res.status(422).json({ error: 'Message blocked by moderation' });
    }

    const saved = await ChatMessage.create({
      matchId,
      userId: req.user._id,
      name: req.user.name,
      text,
    });
    const payload = {
      type: 'chat',
      id: String(saved._id),
      matchId,
      userId: String(req.user._id),
      name: req.user.name,
      text,
      createdAt: saved.createdAt,
    };
    await publishEvent(MATCH_EVENTS_CHANNEL, payload);
    res.status(201).json({ message: payload });
  })
);

router.post(
  '/:id/ask',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const matchId = req.params.id;
    const match = await Match.findById(matchId).lean();
    if (!match) return res.status(404).json({ error: 'Match not found' });
    const question = String(req.body?.question || '').trim();
    if (!question) return res.status(400).json({ error: 'question is required' });
    const { answer } = await askMatch(matchId, question);
    res.json({ answer });
  })
);

router.post(
  '/:id/simulate',
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res, next) => {
    try {
      const payload = await emitNextBall(req.params.id);
      if (!payload) {
        return res.status(409).json({ error: 'Concurrent delivery in progress, please retry.' });
      }
      res.status(201).json({ ball: payload });
    } catch (err) {
      if (err.message === 'Match not found') return res.status(404).json({ error: err.message });
      if (isMongoNetworkError(err)) {
        return res.status(503).json({ error: DB_UNAVAILABLE_MESSAGE });
      }
      return next(err);
    }
  })
);

export default router;
