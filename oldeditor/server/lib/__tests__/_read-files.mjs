import { readFileSync, writeFileSync } from 'fs';

const files = [
  'server/index.ts',
  'server/lib/route-handlers.ts',
  'server/lib/__tests__/route-handlers.test.ts',
  'package.json',
  'vitest.config.ts',
  'server/tsconfig.json',
];

const base = '/Users/rmompo/Documents/socialdance_repo/website-creator';
const outDir = `${base}/server/lib/__tests__/_file-dumps`;

import { mkdirSync } from 'fs';
try { mkdirSync(outDir, { recursive: true }); } catch {}

for (const f of files) {
  try {
    const content = readFileSync(`${base}/${f}`, 'utf8');
    const safeName = f.replace(/\//g, '__');
    writeFileSync(`${outDir}/${safeName}`, content);
    console.log(`OK: ${f} (${content.length} bytes)`);
  } catch (e) {
    console.log(`FAIL: ${f}: ${e.message}`);
  }
}
