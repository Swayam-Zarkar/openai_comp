import { Router } from 'express';
import bcrypt from 'bcryptjs';
import {
  asyncHandler,
  DB_UNAVAILABLE_MESSAGE,
  isMongoNetworkError,
  requireDb,
} from '../lib/db.js';
import User, { publicUser } from '../models/User.js';
import { requireAuth, signToken } from '../middleware/auth.js';

const router = Router();

router.post(
  '/signup',
  requireDb,
  asyncHandler(async (req, res, next) => {
    try {
      const email = String(req.body?.email || '').toLowerCase().trim();
      const password = String(req.body?.password || '');
      const name = String(req.body?.name || '').trim();
      if (!email || !password || !name) {
        return res.status(400).json({ error: 'email, password, and name are required' });
      }
      if (password.length < 6) {
        return res.status(400).json({ error: 'Password must be at least 6 characters' });
      }
      const exists = await User.findOne({ email });
      if (exists) return res.status(409).json({ error: 'Email already registered' });
      const hash = await bcrypt.hash(password, 10);
      const user = await User.create({ email, password: hash, name, role: 'fan' });
      const token = signToken(user);
      return res.json({ token, user: publicUser(user) });
    } catch (err) {
      if (err.code === 11000) return res.status(409).json({ error: 'Email already registered' });
      if (isMongoNetworkError(err)) {
        return res.status(503).json({ error: DB_UNAVAILABLE_MESSAGE });
      }
      return next(err);
    }
  })
);

router.post(
  '/login',
  requireDb,
  asyncHandler(async (req, res) => {
    const email = String(req.body?.email || '').toLowerCase().trim();
    const password = String(req.body?.password || '');
    if (!email || !password) return res.status(400).json({ error: 'email and password are required' });
    const user = await User.findOne({ email });
    if (!user) return res.status(401).json({ error: 'Invalid credentials' });
    const ok = await bcrypt.compare(password, user.password);
    if (!ok) return res.status(401).json({ error: 'Invalid credentials' });
    const token = signToken(user);
    return res.json({ token, user: publicUser(user) });
  })
);

router.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.publicUser });
});

export default router;
