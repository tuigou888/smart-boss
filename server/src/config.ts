import { fileURLToPath } from 'node:url';

const env = process.env;

export const config = {
  port: Number(env.PORT ?? 8787),
  jwtSecret: env.JWT_SECRET ?? 'dev-secret-change-me',
  dbPath: env.DB_PATH ?? fileURLToPath(new URL('../data/smart-boss.db', import.meta.url)),
  ai: {
    apiKey: env.AI_API_KEY ?? '',
    baseUrl: (env.AI_BASE_URL ?? 'https://api.openai.com/v1').replace(/\/+$/, ''),
    model: env.AI_MODEL ?? 'gpt-4o-mini',
    timeoutMs: Number(env.AI_TIMEOUT_MS ?? 45_000),
  },
  scheduler: {
    tickMs: Number(env.SCHEDULER_TICK_MS ?? 30_000),
    // A project with no activity for this long gets an autonomous AI follow-up.
    idleHours: Number(env.IDLE_HOURS ?? 24),
  },
  webDist: fileURLToPath(new URL('../../web/dist', import.meta.url)),
};

export const aiEnabled = () => config.ai.apiKey.length > 0;
