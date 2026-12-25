// Finds playwright-core for the tests and the measuring script.
import { createRequire } from 'node:module';
import path from 'node:path';

export function resolvePlaywright() {
  const require = createRequire(import.meta.url);
  // Prefer a locally installed playwright-core; fall back to the copy bundled
  // with @playwright/mcp, which this machine already has globally.
  const candidates = [
    'playwright-core',
    '@playwright/mcp/node_modules/playwright-core',
  ];
  for (const id of candidates) {
    try { return require(id); } catch { /* try next */ }
  }
  for (const base of (process.env.NODE_PATH || '').split(path.delimiter).filter(Boolean)) {
    try { return require(path.join(base, 'playwright-core')); } catch { /* next */ }
  }
  // Last resort: scan the global npm root for the bundled copy.
  try {
    const { execSync } = require('node:child_process');
    const globalRoot = execSync('npm root -g', { encoding: 'utf8' }).trim();
    const p = path.join(globalRoot, '@playwright/mcp/node_modules/playwright-core');
    return require(p);
  } catch { /* fall through */ }
  throw new Error(
    'playwright-core not found. Install it with `npm i -D playwright-core`, ' +
    'or set NODE_PATH to a node_modules dir that has it.'
  );
}
