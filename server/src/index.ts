import { createServer_ } from './app.js';
import { aiEnabled, config } from './config.js';
import { runTick } from './scheduler.js';

const server = createServer_();

server.listen(config.port, () => {
  console.log(`Smart Boss server on http://localhost:${config.port} (AI: ${aiEnabled() ? 'llm' : 'rules'})`);
});

const timer = setInterval(() => {
  runTick().catch((err) => console.error('[scheduler]', err));
}, config.scheduler.tickMs);
timer.unref?.();

runTick().catch((err) => console.error('[scheduler]', err));
