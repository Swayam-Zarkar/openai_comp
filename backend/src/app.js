import express from 'express';
import cors from 'cors';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  DB_UNAVAILABLE_MESSAGE,
  formatErrorSummary,
  isMongoNetworkError,
} from './lib/db.js';
import authRoutes from './routes/auth.js';
import matchRoutes from './routes/matches.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// backend/src/app.js -> ../../frontend/dist
const frontendDist = path.resolve(__dirname, '../../frontend/dist');
const frontendIndex = path.join(frontendDist, 'index.html');

const app = express();
app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '64kb' }));

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.use('/api/auth', authRoutes);
app.use('/api/matches', matchRoutes);

// Return JSON 404 for unknown API routes instead of falling through to the SPA
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API route not found' });
});

// Serve built React frontend in production (placed after all /api routes, before server.listen)
if (fs.existsSync(frontendIndex)) {
  app.use(express.static(frontendDist));
  app.get('*', (req, res, next) => {
    if (
      req.path === '/api' ||
      req.path.startsWith('/api/') ||
      req.path === '/ws' ||
      req.path.startsWith('/ws/')
    ) {
      return next();
    }
    return res.sendFile(frontendIndex);
  });
}

// Global error handler — structured JSON { error } for DB, validation, conflict, and unexpected errors
app.use((err, _req, res, _next) => {
  if (res.headersSent) return;

  if (isMongoNetworkError(err)) {
    console.error('DB unavailable:', formatErrorSummary(err));
    return res.status(503).json({ error: DB_UNAVAILABLE_MESSAGE });
  }
  if (err?.code === 11000) {
    return res.status(409).json({ error: 'Duplicate resource conflict' });
  }
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON payload' });
  }
  if (err?.name === 'ValidationError' || err?.name === 'CastError') {
    return res.status(400).json({ error: err.message || 'Invalid request' });
  }
  const status = Number(err?.status || err?.statusCode || 500);
  if (status >= 400 && status < 500) {
    return res.status(status).json({ error: err.message || 'Request failed' });
  }

  console.error('Unhandled API error:', formatErrorSummary(err));
  return res.status(500).json({ error: 'Internal server error' });
});

export default app;
