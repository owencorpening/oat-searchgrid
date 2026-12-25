#!/usr/bin/env node
// How long content.js works each time YouTube adds 20 results, up to 600. Not part of npm test.
//
//   node scripts/measure-many-results.mjs [--runs 3] [--slow 4] [--content <another content.js>] [--profile]
//
// Prints one row per layout and settings, in milliseconds: the middle value of the runs, from the
// start of content.js's work to the page being laid out. The "no content.js" rows are the layout
// alone, which Chrome does anyway; content.js costs the difference.
// The results are kept in docs/many-results.md. Close other programs first: a busy machine
// gives larger numbers. --profile shows which functions take the time at 600 instead.
import fs from 'node:fs';
import { resolvePlaywright } from '../test/playwright.mjs';
import { addBatch, addBatchAlone, BATCH, LAYOUTS, NO_CONTENT, openLongPage, SETTINGS } from '../test/many-results.mjs';

const option = (name, otherwise) => {
  const i = process.argv.indexOf('--' + name);
  return i === -1 ? otherwise : process.argv[i + 1];
};
const RUNS = Number(option('runs', 3));
const SLOW = Number(option('slow', 4));
const contentJs = fs.readFileSync(option('content', new URL('../content.js', import.meta.url)), 'utf8');
const SHOWN = [20, 100, 200, 300, 400, 500, 600];
const middle = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
const sum = (list) => list.reduce((a, b) => a + b, 0);

async function withPage(browser, layout, settings, work, script = contentJs) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  try {
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await openLongPage(page, layout, settings, script);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: SLOW });
    return await work(page, cdp);
  } finally { await context.close(); }
}

// The page's own layout of each batch, without content.js.
async function measureAlone(browser, layout) {
  const runs = [];
  for (let run = 0; run < RUNS; run++) {
    runs.push(await withPage(browser, layout, 'off', async (page) => {
      const batches = [];
      for (let n = BATCH; n <= 600; n += BATCH) batches.push(sum((await addBatchAlone(page)).passes));
      return batches;
    }, NO_CONTENT));
  }
  return SHOWN.map((n) => middle(runs.map((r) => r[n / BATCH - 1])));
}

async function measure(browser, layout, settings) {
  const runs = [];
  for (let run = 0; run < RUNS; run++) {
    runs.push(await withPage(browser, layout, settings, async (page) => {
      const batches = [];
      for (let n = BATCH; n <= 600; n += BATCH) batches.push(await addBatch(page));
      // Any other change on the page, such as a preview opening, also sets content.js off.
      const other = await page.evaluate(() => { document.body.append(document.createElement('div')); return window.settle(); });
      return { batches, other };
    }));
  }
  const at = (n, what) => middle(runs.map((r) => what(r.batches[n / BATCH - 1])));
  return {
    time: SHOWN.map((n) => at(n, (b) => sum(b.passes))),
    longest: Math.max(...SHOWN.map((n) => at(n, (b) => Math.max(...b.passes)))),
    passes: at(600, (b) => b.passes.length),
    observer: at(600, (b) => b.observerRuns),
    other: middle(runs.map((r) => sum(r.other.passes))),
  };
}

async function profile(browser, layout, settings) {
  return withPage(browser, layout, settings, async (page, cdp) => {
    for (let n = BATCH; n < 600; n += BATCH) await addBatch(page);
    await cdp.send('Profiler.enable');
    await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
    await cdp.send('Profiler.start');
    for (let i = 0; i < 5; i++) await addBatch(page);
    const { profile: p } = await cdp.send('Profiler.stop');
    const nodes = new Map(p.nodes.map((n) => [n.id, { ...n, self: 0 }]));
    p.samples.forEach((id, i) => { nodes.get(id).self += p.timeDeltas[i] / 1000; });
    // With everything a function calls. Counted once where it calls itself.
    const total = new Map();
    const walk = (node, above) => {
      const name = node.callFrame.functionName || '(unnamed)';
      const time = node.self + sum((node.children || []).map((c) => walk(nodes.get(c), new Set([...above, name]))));
      if (!above.has(name)) total.set(name, (total.get(name) || 0) + time);
      return time;
    };
    walk(nodes.get(p.nodes[0].id), new Set());
    return [...total].filter(([name]) => !/^\((root|idle|program)\)$/.test(name)).sort((a, b) => b[1] - a[1]).slice(0, 18).map(([name, t]) => `  ${(t / 5).toFixed(1).padStart(8)}  ${name}`);
  });
}

const { chromium } = resolvePlaywright();
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome' });
try {
  console.log(`Chrome ${browser.version()}, processor slowed ${SLOW} times, ${RUNS} runs\n`);
  if (!process.argv.includes('--profile')) {
    console.log(`| Page | Settings | ${SHOWN.map((n) => `At ${n}`).join(' | ')} | Longest pause | Passes | Observer runs | Any other change |`);
    console.log(`|${' --- |'.repeat(SHOWN.length + 6)}`);
  }
  const ms = (v) => (v < 10 ? v.toFixed(1) : Math.round(v));
  for (const layout of LAYOUTS) {
    if (!process.argv.includes('--profile')) console.log(`| ${layout} | no content.js | ${(await measureAlone(browser, layout)).map(ms).join(' | ')} | | | | |`);
    for (const settings of Object.keys(SETTINGS)) {
      if (process.argv.includes('--profile')) {
        console.log(`${layout}, ${settings}: ms for one batch at 600\n${(await profile(browser, layout, settings)).join('\n')}`);
        continue;
      }
      const r = await measure(browser, layout, settings);
      console.log(`| ${layout} | ${settings} | ${r.time.map(ms).join(' | ')} | ${ms(r.longest)} | ${r.passes} | ${r.observer} | ${ms(r.other)} |`);
    }
  }
} finally { await browser.close(); }
