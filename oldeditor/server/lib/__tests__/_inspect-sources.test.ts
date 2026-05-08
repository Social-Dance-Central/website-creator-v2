import { describe, it, expect } from 'vitest';
import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import { resolve } from 'path';

const base = resolve(__dirname, '../../..');
const outDir = resolve(__dirname, '_file-dumps');

describe('inspect source files', () => {
  it('reads source files and writes them for inspection', () => {
    mkdirSync(outDir, { recursive: true });

    const files = [
      'server/index.ts',
      'server/lib/route-handlers.ts',
      'server/lib/__tests__/route-handlers.test.ts',
      'package.json',
      'server/tsconfig.json',
    ];

    const results: string[] = [];
    for (const f of files) {
      try {
        const content = readFileSync(resolve(base, f), 'utf8');
        const safeName = f.replace(/\//g, '__');
        writeFileSync(resolve(outDir, safeName), content);
        results.push(`OK: ${f} (${content.length} bytes)`);
      } catch (e: any) {
        results.push(`FAIL: ${f}: ${e.message}`);
      }
    }

    console.log(results.join('\n'));
    expect(results.length).toBeGreaterThan(0);
  });
});
