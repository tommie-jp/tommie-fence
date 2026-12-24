import * as esbuild from 'esbuild';
import { bundleSimWorker } from './scripts/bundle.mjs';

await esbuild.build({
  entryPoints: ['src/cli/main.ts'],
  outfile: 'dist/cli.cjs',
  bundle: true,
  format: 'cjs',
  platform: 'node',
  target: 'node20',
  logLevel: 'warning',
});
await bundleSimWorker('dist/sim-worker.mjs');
