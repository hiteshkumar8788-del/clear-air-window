import { build } from 'esbuild';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const outdir = resolve('dist', 'server');
mkdirSync(outdir, { recursive: true });

await build({
  entryPoints: [resolve('dev-server', 'index.ts')],
  outfile: resolve(outdir, 'index.mjs'),
  bundle: true,
  packages: 'external',
  platform: 'node',
  target: 'node20',
  format: 'esm',
  sourcemap: true,
  minify: true,
});

console.log('Built dist/server/index.mjs');
