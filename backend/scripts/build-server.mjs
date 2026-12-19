import { build } from 'esbuild';
import { existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export async function buildServer() {
  const entryPoint = resolve('dev-server', 'index.ts');
  const outdir = resolve('dist', 'server');
  const outfile = resolve(outdir, 'index.mjs');

  if (!existsSync(entryPoint)) {
    return outfile;
  }

  mkdirSync(outdir, { recursive: true });
  await build({
    entryPoints: [entryPoint],
    outfile,
    bundle: true,
    packages: 'external',
    platform: 'node',
    target: 'node20',
    format: 'esm',
    sourcemap: true,
    minify: true,
  });

  console.log('Built dist/server/index.mjs');
  return outfile;
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  await buildServer();
}
