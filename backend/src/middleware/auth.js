import jwt from 'jsonwebtoken';
import { DB_UNAVAILABLE_MESSAGE, isDbConnected, isMongoNetworkError } from '../lib/db.js';
import User, { publicUser } from '../models/User.js';

function tokenFromHeader(req) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) return null;
  return token;
}

export function signToken(user) {
  return jwt.sign(
    { sub: String(user._id), role: user.role },
    process.env.JWT_SECRET || 'dev-secret-change-me',
    { expiresIn: '7d' }
  );
}

export async function requireAuth(req, res, next) {
  const token = tokenFromHeader(req);
  if (!token) return res.status(401).json({ error: 'Authentication required' });
  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET || 'dev-secret-change-me');
  } catch {
    return res.status(401).json({ error: 'Invalid token' });
  }
  if (!isDbConnected()) {
    return res.status(503).json({ error: DB_UNAVAILABLE_MESSAGE });
  }
  try {
    const user = await User.findById(payload.sub);
    if (!user) return res.status(401).json({ error: 'Invalid token' });
    req.user = user;
    req.publicUser = publicUser(user);
    return next();
  } catch (err) {
    if (isMongoNetworkError(err)) {
      return res.status(503).json({ error: DB_UNAVAILABLE_MESSAGE });
    }
    return res.status(401).json({ error: 'Invalid token' });
  }
}

export async function optionalAuth(req, res, next) {
  const token = tokenFromHeader(req);
  if (!token || !isDbConnected()) return next();
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET || 'dev-secret-change-me');
    const user = await User.findById(payload.sub);
    if (user) {
      req.user = user;
      req.publicUser = publicUser(user);
    }
  } catch {
    /* ignore optional auth failures */
  }
  return next();
}

export function requireAdmin(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Authentication required' });
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin only' });
  return next();
}
