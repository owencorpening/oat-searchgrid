#!/usr/bin/env node
// Has YouTube changed something Search Grid goes by? Run by hand, never on a schedule:
//
//   npm run check:youtube
//
// Opens the three public pages below in a new, signed-out browser, one at a time with
// a pause, and counts on how many videos content.js's own readers find what they look
// for. No scrolling, and pictures and videos aren't loaded. At the first sign that
// YouTube refuses, it stops. It never tries to get past a refusal.
//
// Ends with 0 when everything was found, 1 when something changed, 2 when it couldn't check.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolvePlaywright } from '../test/playwright.mjs';

const ROOT = new URL('../', import.meta.url);
const CONTENT_JS = fs.readFileSync(new URL('content.js', ROOT), 'utf8');
const GRID_CSS = fs.readFileSync(new URL('grid.css', ROOT), 'utf8');

// "wants" is what each page is there to show. The first usually mixes single Shorts with videos,
// which is where Hide Shorts once missed some. The language is fixed: the words for the
// others are in docs/ages-by-language.md, with how they were checked.
export const PAGES = [
  { name: 'Search: cooking', url: 'https://www.youtube.com/results?search_query=cooking&hl=en&gl=US', wants: ['age', 'length', 'views', 'channel', 'grid', 'shorts'] },
  { name: 'Search: live news', url: 'https://www.youtube.com/results?search_query=live+news&hl=en&gl=US', wants: ['age', 'length', 'views', 'channel', 'grid', 'live'] },
  { name: 'Channel: NASA, Live tab', url: 'https://www.youtube.com/@NASA/streams?hl=en&gl=US', wants: ['age', 'length', 'views', 'live', 'streams'] },
];
const ENOUGH = 5; // videos on a page, below which it says nothing either way
const PART = 0.25; // more than this share unread is a change too

// Runs in the page, after content.js and in its world. Takes the same look as Hide
// Shorts does, and collects the texts of cards whose age isn't read, as a lead.
function look(css) {
  const style = document.createElement('style');
  style.textContent = css;
  document.head.append(style);
  const card = document.querySelector('ytd-search :is(ytd-video-renderer, yt-lockup-view-model)');
  let grid = card;
  while (grid && getComputedStyle(grid).display !== 'grid') grid = grid.parentElement;
  const shorts = () => [...document.querySelectorAll(SEARCH_GRID + ' > *')]
    .filter((cell) => isShort(cell) && !cell.matches(ADS + ', ytd-channel-renderer') && cell.getClientRects().length);
  const before = shorts().length;
  document.documentElement.classList.add('yt-grid-no-shorts');
  const after = shorts().length;
  document.documentElement.classList.remove('yt-grid-no-shorts');
  // By its first link, the thumbnail's. Anything but a video or a Short is new to Search Grid.
  const strange = [...document.querySelectorAll('ytd-search ytd-video-renderer')].filter((card) => inPlay(card) &&
    !/\/(watch\?|shorts\/)/.test(card.querySelector('a[href]')?.href)).length;
  const unread = [...document.querySelectorAll(CARDS)].filter((card) => inPlay(card) && !isShort(card) && !isUnfinished(card) && ageOf(card).age === null);
  const texts = unread.flatMap((card) => [...card.querySelectorAll('span, badge-shape')].filter((el) => !el.children.length || el.matches('badge-shape'))
    .map((el) => el.textContent.trim()).filter((text) => text && text.length < 30 && /\p{N}/u.test(text)));
  return { ...whatIsRead(), grid: !card || !!grid, // a page of shelves only has nothing to lay out shorts: before, shortsLeft: after, strange, texts: [...new Set(texts)].slice(0, 6) };
}

const STUB = `globalThis.chrome = { storage: {
  sync: { get: (d, cb) => cb(d), set() {} }, local: { get: (d, cb) => cb(d), set() {} }, onChanged: { addListener() {} } } };`;

// In a world of its own, as an extension runs, so the page's rules on scripts don't matter.
async function readPage(context, page) {
  const cdp = await context.newCDPSession(page);
  const { frameTree } = await cdp.send('Page.getFrameTree');
  const { executionContextId: contextId } = await cdp.send('Page.createIsolatedWorld', { frameId: frameTree.frame.id, worldName: 'search-grid-check' });
  const run = async (expression) => {
    const { result, exceptionDetails } = await cdp.send('Runtime.evaluate', { expression, contextId, returnByValue: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
    return result.value;
  };
  await run(STUB + CONTENT_JS);
  return run(`(${look})(${JSON.stringify(GRID_CSS)})`);
}

const NAMES = { age: 'age', length: 'length', views: 'view count', channel: 'channel link' };

// What is wrong on one page, in plain words. Nothing when all is as it was.
export function changes(seen, wants) {
  if (seen.videos === 0 && seen.loose >= ENOUGH) return [`no video card recognized, though the page links to ${seen.loose} videos`];
  const out = [];
  if (seen.judged >= ENOUGH) {
    for (const fact of ['age', 'length', 'views', 'channel'].filter((f) => wants.includes(f))) {
      const lacking = seen.judged - seen[fact];
      if (lacking / seen.judged > PART) out.push(`no ${NAMES[fact]} found on ${lacking} of ${seen.judged} videos`);
    }
  }
  if (wants.includes('live') && !seen.live) out.push(`no live mark found on any of ${seen.videos} videos, on a page that should have live ones`);
  // With no ages at all, this would only say the same thing twice.
  if (wants.includes('streams') && seen.age && !seen.streams) out.push(`no "Streamed ..." found on any of ${seen.judged} finished videos of a Live tab`);
  if (seen.strange) out.push(`${seen.strange} results link to neither a video nor a Short`);
  if (seen.shortsLeft) out.push(`Hide Shorts leaves ${seen.shortsLeft} of ${seen.shorts} rows with Shorts`);
  if (wants.includes('grid') && !seen.grid) out.push("the results aren't laid out as a grid");
  return out;
}

// Why a page can't be used, or ''. A consent or "unusual traffic" page is on another address.
function refusal(status, address) {
  const { hostname, pathname } = new URL(address);
  if (status >= 400) return `it answered ${status}`;
  return hostname === 'www.youtube.com' && !pathname.startsWith('/sorry') ? '' : `it went to ${hostname}${pathname} instead`;
}

export async function checkYouTube(context, { pages = PAGES, pause = 10000, patience = 20000, say = console.log } = {}) {
  let changed = 0;
  let checked = 0;
  await context.route('**/*', (route) => (['image', 'media', 'font'].includes(route.request().resourceType()) ? route.abort() : route.fallback()));
  for (const [i, { name, url, wants }] of pages.entries()) {
    if (i) await new Promise((done) => setTimeout(done, pause));
    const page = await context.newPage();
    try {
      let response;
      try { response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 }); } catch (err) {
        say(`${name}\n  Not checked: the page didn't open (${err.message.split('\n')[0]}).`);
        return 2;
      }
      await page.waitForFunction((n) => document.querySelectorAll('a[href*="/watch?v="], a[href*="/shorts/"]').length >= n, 12, { timeout: patience }).catch(() => {});
      await page.waitForTimeout(Math.min(2000, pause));
      const why = refusal(response.status(), page.url());
      if (why) {
        say(`${name}\n  Stopped: YouTube refused, ${why}. Nothing more was opened. Try again another day.`);
        return 2;
      }
      const seen = await readPage(context, page);
      const came = Math.max(seen.videos + seen.shorts, seen.loose);
      if (came < ENOUGH) {
        say(`${name}\n  Not checked: only ${came} videos came. That says nothing about Search Grid.`);
        continue;
      }
      // YouTube gives the same search Shorts one time and none the next, so none is no change.
      const noShorts = wants.includes('shorts') && !seen.shorts;
      if (!noShorts) checked++;
      const wrong = changes(seen, wants);
      changed += wrong.length;
      say(`${name}\n  ${seen.videos} videos, ${seen.judged} of them finished: age on ${seen.age}, length on ${seen.length}, views on ${seen.views}, channel on ${seen.channel}. ` +
        `${seen.live} live, ${seen.streams} past streams${wants.includes('shorts') ? `, ${seen.shorts} rows with Shorts` : ''}.`);
      if (noShorts) say('  No Shorts came this time, so Hide Shorts was not checked.');
      wrong.forEach((line) => say(`  CHANGED: ${line}.`));
      if (wrong.length && seen.texts.length) say(`  Texts on videos without an age: ${seen.texts.map((t) => `"${t}"`).join(', ')}`);
    } finally { await page.close(); }
  }
  say(changed ? `\n${changed} ${changed === 1 ? 'thing has' : 'things have'} changed. Look at the page in a browser before you change content.js: one page can be unusual.`
    : checked === pages.length ? '\nNothing changed: Search Grid finds everything it looks for.'
      : `\nNo change seen, but only ${checked} of ${pages.length} pages could be checked in full.`);
  return changed ? 1 : checked === pages.length ? 0 : 2;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const { chromium } = resolvePlaywright();
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome' });
  try {
    process.exitCode = await checkYouTube(await browser.newContext({ locale: 'en-US', viewport: { width: 1400, height: 1000 } }));
  } finally { await browser.close(); }
}
