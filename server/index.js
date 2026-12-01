import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';
import { createStore } from './store.js';
import { createPlanner } from './planner.js';
import { createGithub } from './github.js';
import { createApp } from './app.js';
if (existsSync('.env.local')) loadEnvFile('.env.local');
const store = createStore(process.env.RELAY_DB || 'data/relay.sqlite');
const server = createApp({ store, planner: createPlanner(), github: createGithub() }).listen(
  Number(process.env.PORT || 4317),
  '127.0.0.1',
  () => console.log(`Relay is running at http://127.0.0.1:${process.env.PORT || 4317}`),
);
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () =>
    server.close(() => {
      store.close();
      process.exit(0);
    }),
  );
