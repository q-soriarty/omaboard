// The server's entry point: wiring only. It reads the environment, opens the database on the data
// volume and listens.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { serve } from '@hono/node-server';
import pkg from '../package.json' with { type: 'json' };
import { createApp } from './app';
import { openDatabase } from './db';
import { migrate } from './schema';

const port = Number(process.env['PORT'] ?? 8787);
const dataDir = process.env['OMABOARD_DATA_DIR'] ?? './data';

mkdirSync(dataDir, { recursive: true });
const db = openDatabase(join(dataDir, 'omaboard.sqlite'));
migrate(db);

const server = serve({ fetch: createApp({ version: pkg.version }).fetch, port }, (info) => {
  console.log(`omaboard server ${pkg.version} listening on port ${info.port}`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    server.close();
    db.close();
    process.exit(0);
  });
}
