import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildServer } from './build-server.mjs';

const serverBundle = resolve('dist', 'server', 'index.mjs');

if (!existsSync(serverBundle)) {
  console.log('dist/server/index.mjs not found; building production server bundle...');
  await buildServer();
}

await import(pathToFileURL(serverBundle).href);
