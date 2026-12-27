import express from 'express';
import cors from 'cors';
import {
  DB_UNAVAILABLE_MESSAGE,
  formatErrorSummary,
  isMongoNetworkError,
} from './lib/db.js';
import authRoutes from './routes/auth.js';
import matchRoutes from './routes/matches.js';

const app = express();
app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '64kb' }));

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.use('/api/auth', authRoutes);
app.use('/api/matches', matchRoutes);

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
