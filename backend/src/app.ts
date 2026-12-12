import express, { NextFunction, Request, Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { ZodError } from 'zod';
import { HttpError, zodToHttp } from './lib.js';
import { auth } from './routes/auth.js';
import { workspaces } from './routes/workspaces.js';
import { projects } from './routes/projects.js';
import { misc } from './routes/misc.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(helmet());
  const rawOrigin = process.env.CORS_ORIGIN || 'http://localhost:5173';
  const origins = rawOrigin === '*' ? '*' : rawOrigin.split(',').map((s) => s.trim());
  app.use(cors({ origin: origins }));
  app.use(express.json({ limit: '100kb' }));

  app.get('/health', (_req, res) => res.json({ ok: true }));
  app.get('/api/v1/health', (_req, res) => res.json({ ok: true }));
  app.use('/api/v1/auth', auth);
  app.use('/api/v1', workspaces);
  app.use('/api/v1', projects);
  app.use('/api/v1', misc);

  app.use((_req, res) => res.status(404).json({ success: false, message: 'Endpoint tidak ditemukan' }));
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const e = err instanceof ZodError ? zodToHttp(err) : err;
    if (e instanceof HttpError) return res.status(e.status).json({ success: false, message: e.message, ...(e.errors ? { errors: e.errors } : {}) });
    if ((e as { type?: string })?.type === 'entity.parse.failed') return res.status(400).json({ success: false, message: 'JSON tidak valid' });
    console.error(e instanceof Error ? e.message : 'unknown error', e instanceof Error ? e.stack : '');
    res.status(500).json({ success: false, message: 'Terjadi kesalahan pada server' });
  });
  return app;
}
