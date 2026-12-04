import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import express from 'express';
import { requireAuth } from './auth.js';
import { aiEnabled, config } from './config.js';
import { attachRealtime } from './realtime.js';
import { authRouter } from './routes/auth.js';
import { inboxRouter } from './routes/inbox.js';
import { projectsRouter } from './routes/projects.js';
import { voiceRouter } from './routes/voice.js';

export function createServer_() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => res.json({ ok: true, ai: aiEnabled() ? 'llm' : 'rules' }));
  app.use('/api/auth', authRouter);
  app.use('/api/projects', requireAuth, projectsRouter);
  app.use('/api', requireAuth, inboxRouter);
  app.use('/api', requireAuth, voiceRouter);

  if (existsSync(config.webDist)) {
    app.use(express.static(config.webDist));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) return next();
      res.sendFile(join(config.webDist, 'index.html'));
    });
  }

  app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('[server]', err);
    res.status(500).json({ error: '服务器出错了' });
  });

  const server = createServer(app);
  attachRealtime(server);
  return server;
}
