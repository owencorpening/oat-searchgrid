// Tries the Firefox package in a real, headless Firefox with a temporary
// profile, on made-up pages served as www.youtube.com. Nothing reaches YouTube.
//
// Run: npm run test:firefox          (FIREFOX_PATH picks another Firefox)
//      npm run test:firefox -- live  one signed-out search on the real YouTube
//
// Not part of npm test. It talks WebDriver BiDi to Firefox directly, so it needs
// no packages. Unlike the Chrome tests, the extension is really installed here:
// real storage, the real popup page, and content.js in its own world.

import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { version } = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
const PACKAGE = path.join(ROOT, 'dist', `search-grid-${version}-firefox.zip`);
const UUID = '11111111-2222-4333-8444-555555555555';
const ID = 'search-grid@owensappliedthinking.com';
const LIVE = process.argv.includes('live');
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

// Inside the repo, because a Firefox installed as a snap can't see /tmp.
const profile = fs.mkdtempSync(path.join(ROOT, 'dist', 'firefox-profile-'));
fs.writeFileSync(path.join(profile, 'user.js'), [
  ['extensions.webextensions.uuids', JSON.stringify({ [ID]: UUID })], // so the popup's address is known
  ['browser.shell.checkDefaultBrowser', false],
  ['datareporting.policy.dataSubmissionEnabled', false],
  ['app.update.enabled', false],
].map(([k, v]) => `user_pref(${JSON.stringify(k)}, ${JSON.stringify(v)});\n`).join(''));

const firefox = spawn(process.env.FIREFOX_PATH || 'firefox',
  ['--headless', '--no-remote', '--profile', profile, '--remote-debugging-port', '0', '--width', '1280', '--height', '1000'],
  {
    detached: true,
    stdio: ['ignore', 'ignore', 'pipe'],
    // Without this Firefox won't let a test open an extension's own page (the popup).
    env: { ...process.env, MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: '1' },
  });
let closed = false;
async function close() {
  if (closed) return;
  closed = true;
  try { process.kill(-firefox.pid, 'SIGTERM'); } catch { /* already gone */ }
  if (firefox.exitCode === null) await Promise.race([new Promise((done) => firefox.once('exit', done)), sleep(10000)]);
  try { process.kill(-firefox.pid, 'SIGKILL'); } catch { /* already gone */ }
  fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
process.on('SIGINT', () => close().then(() => process.exit(130)));

let failed = 0;
function check(test, got, expect) {
  const ok = JSON.stringify(got) === JSON.stringify(expect);
  if (!ok) failed++;
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${test}${ok ? '' : `: got ${JSON.stringify(got)}, expected ${JSON.stringify(expect)}`}`);
}

// --- WebDriver BiDi ---

const address = await new Promise((done, fail) => {
  let said = '';
  firefox.stderr.on('data', (data) => {
    said += data;
    const m = said.match(/WebDriver BiDi listening on (ws:\S+)/);
    if (m) done(m[1]);
  });
  firefox.once('error', fail);
  firefox.once('exit', () => fail(new Error('Firefox closed: ' + said.slice(-500))));
  setTimeout(() => fail(new Error('Firefox did not start in 60 seconds: ' + said.slice(-500))), 60000).unref();
}).catch(async (e) => { await close(); throw e; });

const socket = new WebSocket(address + '/session');
await new Promise((done, fail) => { socket.onopen = done; socket.onerror = () => fail(new Error('No connection to Firefox')); });
const waiting = new Map();
let count = 0;
const pages = new Map(); // address -> html
socket.onmessage = ({ data }) => {
  const message = JSON.parse(data);
  if (message.type === 'event') {
    if (message.method === 'network.beforeRequestSent' && message.params.isBlocked) answer(message.params.request);
    return;
  }
  const { done, fail } = waiting.get(message.id);
  waiting.delete(message.id);
  if (message.type === 'error') fail(new Error(`${message.error}: ${message.message}`));
  else done(message.result);
};
function send(method, params = {}) {
  const id = ++count;
  return new Promise((done, fail) => {
    waiting.set(id, { done, fail });
    socket.send(JSON.stringify({ id, method, params }));
  });
}
function answer({ request, url }) {
  const html = pages.get(url);
  send('network.provideResponse', {
    request,
    statusCode: html ? 200 : 404,
    reasonPhrase: html ? 'OK' : 'Not Found',
    headers: [{ name: 'Content-Type', value: { type: 'string', value: 'text/html; charset=utf-8' } }],
    body: { type: 'string', value: html || '' },
  }).catch((e) => console.log('  (could not answer ' + url + ': ' + e.message + ')'));
}
async function run(context, expression) {
  const r = await send('script.evaluate', {
    expression: `(async () => JSON.stringify(await (${expression})))()`,
    target: { context }, awaitPromise: true, resultOwnership: 'none', userActivation: true });
  if (r.type === 'exception') throw new Error(r.exceptionDetails.text);
  return r.result.value === undefined ? undefined : JSON.parse(r.result.value);
}
async function until(context, expression, seconds = 10) {
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await sleep(50)) if (await run(context, expression)) return true;
  return false;
}
const open = async () => (await send('browsingContext.create', { type: 'tab' })).context;
const go = (context, url) => send('browsingContext.navigate', { context, url, wait: 'complete' });

// --- what is on the page ---

const CARDS = 'ytd-search #contents.ytd-item-section-renderer > *';
const shown = (tab) => run(tab, `[...document.querySelectorAll('${CARDS}')].filter((c) => c.id && getComputedStyle(c).display !== 'none')
  .map((c) => ({ id: c.id, box: c.getBoundingClientRect() })).sort((a, b) => a.box.top - b.box.top || a.box.left - b.box.left).map((c) => c.id).join(' ')`);
const columns = (tab) => run(tab, `new Set([...document.querySelectorAll('ytd-video-renderer')].filter((c) => getComputedStyle(c).display !== 'none')
  .map((c) => Math.round(c.getBoundingClientRect().left))).size`);

const card = ([id, age, channel]) => `<ytd-video-renderer id="${id}"><a href="/watch?v=${id.padEnd(11, 'x')}">video ${id}</a>
  <a href="/@${channel}">${channel}</a><span class="inline-metadata-item">10K</span><span class="inline-metadata-item">${age}</span></ytd-video-renderer>`;
const VIDEOS = [['year', '1y ago', 'Ann'], ['day', '1 day ago', 'Bob'], ['week', '2w ago', 'Ann'], ['hour', '5h ago', 'Cat'],
  ['none', '913 watching', 'Dan'], ['stream', 'Streamed 4y ago', 'Bob']];
const PAGE = `<!doctype html><html lang="en"><head><style>ytd-search, ytd-section-list-renderer, ytd-item-section-renderer, ytd-video-renderer { display: block }</style></head><body>
<ytd-search><div id="primary"><ytd-section-list-renderer><div id="contents"><ytd-item-section-renderer>
<div id="contents" class="ytd-item-section-renderer">${VIDEOS.map(card).join('')}</div>
</ytd-item-section-renderer></div></ytd-section-list-renderer></div></ytd-search></body></html>`;
const SEARCH = 'https://www.youtube.com/results?search_query=one';
const POPUP = `moz-extension://${UUID}/popup.html`;
const ALL = 'year day week hour none stream';

async function tryFixtures() {
  await send('session.subscribe', { events: ['network.beforeRequestSent'] });
  await send('network.addIntercept', { phases: ['beforeRequestSent'], urlPatterns: [{ type: 'pattern', protocol: 'https', hostname: 'www.youtube.com' }] });
  pages.set(SEARCH, PAGE);
  const tab = await open();
  await go(tab, SEARCH);
  check('the extension runs on the page', await until(tab, `!!document.querySelector('.yt-grid-ages')`), true);
  check('the page sees no trace of the extension’s storage', await run(tab, `typeof browser + typeof window.chrome?.storage`), 'undefinedundefined');
  check('grid: all six videos, YouTube’s order', await shown(tab), ALL);
  const wide = await columns(tab);
  check('grid: more than one column', wide > 1, true);

  // The fixtures the Chrome tests use for the layout and the age filter.
  for (const file of ['signed-out.html', 'signed-in.html']) {
    const url = `https://www.youtube.com/results?search_query=${file}`;
    pages.set(url, fs.readFileSync(path.join(ROOT, 'test', 'fixtures', file), 'utf8'));
    await go(tab, url);
    await until(tab, `document.documentElement.style.getPropertyValue('--yt-grid-card-width') !== ''`);
    const wrong = await run(tab, `(() => {
      const items = [...document.querySelectorAll('[data-test][data-expect]')];
      let grid = items[0];
      while (grid && getComputedStyle(grid).display !== 'grid') grid = grid.parentElement;
      if (!grid) return ['no grid'];
      const limit = grid.getBoundingClientRect().width * 0.6;
      return items.filter((el) => (el.getBoundingClientRect().width >= limit ? 'row' : 'cell') !== el.dataset.expect).map((el) => el.dataset.test);
    })()`);
    check(`grid: every result in its place, ${file}`, wrong, []);
  }

  await go(tab, SEARCH);
  await until(tab, `!!document.querySelector('.yt-grid-ages')`);
  const press = (label) => run(tab, `[...document.querySelectorAll('.yt-grid-ages button')].find((b) => b.textContent === '${label}').click()`);
  for (const [label, left] of [['Hour', 'none'], ['Day', 'day hour none'], ['Week', 'day hour none'], ['Month', 'day week hour none'], ['Year', 'year day week hour none'], ['Any', ALL]]) {
    await press(label);
    check(`age row: ${label}`, await shown(tab), left);
  }
  await press('Week');
  check('age row: count', await run(tab, `document.querySelector('.yt-grid-age-count').textContent`), '3 hidden');

  // The popup, in its own tab beside the page.
  const popup = await open();
  await go(popup, POPUP);
  // The popup's question reaches the page, with no permission for it.
  await run(popup, `chrome.tabs.query({}, (tabs) => tabs.forEach((t) => chrome.tabs.sendMessage(t.id, 'what is missing', (a) => { if (!chrome.runtime.lastError && a) window.answer = JSON.stringify(a.missing); })))`);
  check('popup: the page answers it', await until(popup, `window.answer === '[]'`), true);
  check('popup: shows the age picked on the page', await until(popup, `document.getElementById('agePreset').value === '10080'`), true);
  const save = async (fields) => {
    await run(popup, `(() => { for (const [id, v] of Object.entries(${JSON.stringify(fields)})) {
      const el = document.getElementById(id);
      if (el.type === 'checkbox') el.checked = v; else { el.value = v; el.dispatchEvent(new Event('change')); }
    } document.getElementById('save').click(); })()`);
    return until(popup, `document.getElementById('status').textContent === 'Saved'`);
  };
  const becomes = async (test, expected) => {
    for (let i = 0; i < 100 && await shown(tab) !== expected; i++) await sleep(50);
    check(test, await shown(tab), expected);
  };
  check('popup: saves', await save({ agePreset: '0', order: 'newest' }), true);
  await becomes('Newest first, in the open page', 'hour day week year stream none');
  await save({ order: 'youtube', hideStreams: true });
  await becomes('hide past streams, in the open page', 'year day week hour none');
  await save({ hideStreams: false, newerPreset: '10080' });
  await becomes('newer than a week hidden', 'year week none stream');
  await save({ newerPreset: '0', cardWidth: '600' });
  await becomes('all filters off again, without a reload', ALL);
  check('card width: fewer columns', await columns(tab) < wide, true);
  await save({ cardWidth: '320' });

  // Hide Shorts and Hide shelves. data-kind says which setting hides an item.
  const shelves = fs.readFileSync(path.join(ROOT, 'test', 'fixtures', 'shelves.html'), 'utf8');
  const kinds = [...shelves.matchAll(/data-test="([^"]+)" data-kind="([^"]+)"/g)];
  const of = (...want) => kinds.filter((k) => want.includes(k[2])).map((k) => k[1]);
  pages.set(SEARCH + '&shelves', shelves);
  await go(tab, SEARCH + '&shelves');
  const gone = `[...document.querySelectorAll('[data-test]')].filter((el) => getComputedStyle(el).display === 'none').map((el) => el.dataset.test)`;
  for (const [hideShorts, hideShelves, want] of [[true, false, of('shorts')], [true, true, of('shorts', 'shelf')], [false, false, []]]) {
    await save({ hideShorts, hideShelves });
    await until(tab, `${gone}.length === ${want.length}`);
    check(`Hide Shorts ${hideShorts ? 'on' : 'off'}, Hide shelves ${hideShelves ? 'on' : 'off'}`, await run(tab, gone), want);
  }
  await go(tab, SEARCH);
  await until(tab, `!!document.querySelector('.yt-grid-ages')`);

  const hide = (id, button) => run(tab, `document.querySelector('#${id} > .yt-grid-hide${button}').click()`);
  await hide('day', '');
  check('Hide: one video', await shown(tab), 'year week hour none stream');
  await hide('year', '-channel');
  check('Hide channel: all of that channel', await shown(tab), 'hour none stream');
  await run(tab, `document.querySelector('.yt-grid-undo button').click()`);
  check('Undo', await shown(tab), 'year week hour none stream');
  await hide('year', '-channel');
  await go(tab, SEARCH);
  await becomes('both are remembered after a reload', 'hour none stream');
  await go(popup, POPUP);
  await until(popup, `document.querySelectorAll('#channels li').length > 0`);
  check('popup: lists what is hidden', await run(popup, `[document.getElementById('hiddenCount').textContent, document.querySelector('#channels li span').textContent]`), ['1 video hidden', 'Ann']);
  await run(popup, `document.getElementById('unhide').click()`);
  await run(popup, `document.querySelector('#channels button').click()`);
  await becomes('popup: unhides both, in the open page', ALL);
  return tab;
}

async function removeIt(extension, tab) {
  await send('webExtension.uninstall', { extension });
  await sleep(500);
  console.log('  After it is removed, the open page has:', JSON.stringify(await run(tab, `({
    grid: getComputedStyle(document.querySelector('${CARDS}').parentElement).display === 'grid',
    ageRow: !!document.querySelector('.yt-grid-ages'), buttons: document.querySelectorAll('.yt-grid-hide').length })`)));
}

// One signed-out search. If YouTube asks something first, say so and stop.
async function tryLive() {
  const tab = await open();
  await go(tab, 'https://www.youtube.com/results?search_query=soccer');
  const ready = await until(tab, `!!document.querySelector('ytd-search ytd-video-renderer, ytd-search yt-lockup-view-model')`, 30);
  await sleep(3000);
  const found = await run(tab, `(() => {
    const n = (sel) => document.querySelectorAll(sel).length;
    const cards = [...document.querySelectorAll('ytd-search ytd-video-renderer')];
    const grid = document.querySelector('${CARDS.replace(' > *', '')}');
    const box = (c) => c.getBoundingClientRect();
    return { address: location.pathname, title: document.title, language: document.documentElement.lang,
      videos: cards.length, lockups: n('ytd-search yt-lockup-view-model'), shelves: n('ytd-search grid-shelf-view-model, ytd-search ytd-shelf-renderer'),
      display: grid && getComputedStyle(grid).display,
      columns: new Set(cards.filter((c) => box(c).width).map((c) => Math.round(box(c).left))).size,
      ages: cards.filter((c) => [...c.querySelectorAll('span.inline-metadata-item')].some((s) => /ago$/.test(s.textContent.trim()))).length,
      lengths: cards.filter((c) => [...c.querySelectorAll('badge-shape')].some((s) => /^[\\d:]+$/.test(s.textContent.trim()))).length,
      channels: cards.filter((c) => c.querySelector('a[href*="/@"], a[href*="/channel/"]')).length,
      hideButtons: n('ytd-search .yt-grid-hide'), channelButtons: n('ytd-search .yt-grid-hide-channel:not([hidden])'),
      ageRow: !!document.querySelector('.yt-grid-ages'),
      text: document.querySelector('ytd-search') ? '' : document.body.innerText.slice(0, 300) };
  })()`);
  console.log(ready ? '  Search results came.' : '  No search results: not checked live.');
  console.log(JSON.stringify(found, null, 2));
  if (!ready) return;
  const visible = () => run(tab, `[...document.querySelectorAll('ytd-search ytd-video-renderer')].filter((c) => c.getBoundingClientRect().width).length`);
  const before = await visible();
  await run(tab, `[...document.querySelectorAll('.yt-grid-age')].find((b) => b.textContent === 'Day').click()`);
  await sleep(500);
  console.log(`  Day: ${before} videos, then ${await visible()}; the row says "${await run(tab, `document.querySelector('.yt-grid-age-count').textContent`)}"`);
  const shot = await send('browsingContext.captureScreenshot', { context: tab });
  fs.writeFileSync(path.join(ROOT, 'dist', 'firefox-live.png'), Buffer.from(shot.data, 'base64'));
}

try {
  const { capabilities } = await send('session.new', { capabilities: {} });
  console.log(`Firefox ${capabilities.browserVersion}, ${path.basename(PACKAGE)}`);
  const { extension } = await send('webExtension.install', { extensionData: { type: 'archivePath', path: PACKAGE } });
  check('installs, with the ID in the manifest', extension, ID);
  if (LIVE) await tryLive();
  else {
    const tab = await tryFixtures();
    await removeIt(extension, tab);
  }
} catch (e) {
  failed++;
  console.log('  FAIL  ' + e.message);
} finally {
  await close();
}
console.log(failed ? `${failed} failed.` : 'All checks passed.');
process.exit(failed ? 1 : 0);
