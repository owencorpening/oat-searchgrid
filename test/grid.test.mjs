// Fixture-based layout test for the search grid.
//
// Loads each fixture in real Chrome, injects the extension's grid.css, and
// checks that every result lands where it should: videos / playlists / courses
// / mixes as grid CELLS, and shelves / ads / channels as full ROWS. The
// fixtures reproduce the signed-out layout (results as yt-lockup-view-model,
// including yt-collections-stack playlists and courses) and the signed-in one
// (results as ytd-video-renderer plus legacy playlist/mix rows), so the same
// CSS is held to both. No network, no live YouTube — the markup is checked in.
//
// Run: node test/grid.test.mjs   (needs Chrome at /usr/bin/google-chrome and
// playwright-core; see playwright.mjs.)

import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import { resolvePlaywright } from './playwright.mjs';
import { addBatch, BATCH, LAYOUTS, openLongPage, restyled, savedAs } from './many-results.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const CHROME = process.env.CHROME_PATH || '/usr/bin/google-chrome';
const GRID_CSS = fs.readFileSync(path.join(ROOT, 'grid.css'), 'utf8');

// Opens a page. On a busy machine Chrome now and then drops a navigation it has
// just started (net::ERR_ABORTED). That says nothing about the extension, so try
// again, and say so. Any other error still fails the run.
async function goTo(page, url, options) {
  for (let tries = 1; ; tries++) {
    try { return await page.goto(url, options); } catch (err) {
      if (tries === 3 || !/net::ERR_ABORTED/.test(err.message)) throw err;
      console.log(`  (Chrome dropped a navigation to ${url.split('/').pop() || url}; trying again)`);
    }
  }
}

async function checkFixture(page, file) {
  await goTo(page, pathToFileURL(path.join(__dirname, 'fixtures', file)).href, {
    waitUntil: 'load',
  });
  await page.addStyleTag({ content: GRID_CSS });

  return page.evaluate(() => {
    const items = [...document.querySelectorAll('[data-test]')];
    // The grid container is the nearest display:grid ancestor of a cell.
    const anyItem = items[0];
    let grid = anyItem;
    while (grid && getComputedStyle(grid).display !== 'grid') grid = grid.parentElement;
    const gridWidth = grid ? grid.getBoundingClientRect().width : 0;
    const threshold = gridWidth * 0.6;

    const results = items.map((el) => {
      const w = el.getBoundingClientRect().width;
      const actual = w >= threshold ? 'row' : 'cell';
      const row = {
        test: el.getAttribute('data-test'),
        expect: el.getAttribute('data-expect'),
        actual,
        width: Math.round(w),
      };
      // Lockup results must stack (thumbnail over text), not sit side-by-side.
      if (el.tagName.toLowerCase() === 'yt-lockup-view-model' && row.expect === 'cell') {
        const h = el.querySelector('.ytLockupViewModelHorizontal');
        row.stacked = h ? getComputedStyle(h).flexDirection === 'column' : null;
      }
      return row;
    });
    return { gridFound: !!grid, gridWidth: Math.round(gridWidth), results };
  });
}

async function measureColumns(page, widthPx) {
  await page.evaluate((w) => {
    document.documentElement.style.setProperty('--yt-grid-card-width', w + 'px');
  }, widthPx);
  return page.evaluate(() => {
    const cells = [...document.querySelectorAll('[data-expect="cell"]')];
    const lefts = new Set(cells.map((c) => Math.round(c.getBoundingClientRect().left)));
    return lefts.size; // distinct left offsets == columns in use
  });
}

// Hide button behaviour (content.js). Runs content.js on a tiny page served
// from a fake youtube.com origin (route-intercepted, no network) with a stub
// chrome.storage, then hides one dated and one undated video and unhides all.
// Both must come back: an undated card (no "... ago" text) used to stay hidden.
const CONTENT_JS = fs.readFileSync(path.join(ROOT, 'content.js'), 'utf8');
const HIDE_PAGE = `<!doctype html><html><body>
<ytd-search><div id="contents" class="ytd-item-section-renderer">
  <ytd-video-renderer id="dated"><a href="https://www.youtube.com/watch?v=AAAAAAAAAAA">dated</a>
    <span class="inline-metadata-item">2 days ago</span></ytd-video-renderer>
  <ytd-video-renderer id="undated"><a href="https://www.youtube.com/watch?v=BBBBBBBBBBB">undated</a></ytd-video-renderer>
</div></ytd-search></body></html>`;

// Serves html from a fake youtube.com URL and runs content.js on it, with a
// stub chrome.storage whose sync area holds the given settings.
async function loadWithContentScript(page, url, html, syncSettings = {}) {
  await page.route(url, (route) =>
    route.fulfill({ status: 200, contentType: 'text/html', body: html }));
  await page.addInitScript((sync) => {
    const listeners = [];
    const area = (name, data) => ({
      get: (d, cb) => cb({ ...d, ...data }),
      set: (o, cb) => {
        const changes = {};
        for (const k in o) changes[k] = { oldValue: data[k], newValue: o[k] };
        Object.assign(data, o);
        listeners.forEach((f) => f(changes, name));
        if (cb) cb();
      },
    });
    window.chrome = { storage: {
      sync: area('sync', { ...sync }),
      local: area('local', {}),
      onChanged: { addListener: (f) => listeners.push(f) },
    } };
  }, syncSettings);
  await goTo(page, url, { waitUntil: 'load' });
  await page.addStyleTag({ content: GRID_CSS });
  await page.addScriptTag({ content: CONTENT_JS });
}

async function checkHide(page) {
  await loadWithContentScript(page, 'https://www.youtube.com/hide-test', HIDE_PAGE);
  const shown = () => page.evaluate(() =>
    ['dated', 'undated'].map((id) => document.getElementById(id).style.display !== 'none'));
  const results = [];
  const buttons = await page.evaluate(() =>
    ['dated', 'undated'].map((id) => !!document.querySelector('#' + id + ' > .yt-grid-hide')));
  results.push({ test: 'hide buttons', ok: buttons.every(Boolean), got: buttons });
  await page.evaluate(() => {
    document.querySelector('#dated > .yt-grid-hide').click();
    document.querySelector('#undated > .yt-grid-hide').click();
  });
  let s = await shown();
  results.push({ test: 'hide hides', ok: !s[0] && !s[1], got: s });
  await page.evaluate(() => chrome.storage.local.set({ hiddenVideos: [] }));
  s = await shown();
  results.push({ test: 'unhide all', ok: s[0] && s[1], got: s });
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  return results;
}

// Recency filter (content.js). AGE_CASES (minutes) go straight to ageInMinutes(); the ages-*
// fixtures check what the filter does with whole cards at 30 days.
const PLAIN_AGES = [
  ['30 seconds ago', 0], ['30s ago', 0], ['5 minutes ago', 5], ['5m ago', 5],
  ['1 hour ago', 60], ['22h ago', 1320], ['1 day ago', 1440], ['3 days ago', 4320], ['3d ago', 4320],
  ['2 weeks ago', 20160], ['2w ago', 20160], ['4 months ago', 172800], ['4mo ago', 172800],
  ['1 year ago', 525600], ['4 years ago', 2102400], ['4y ago', 2102400],
];
const AGE_CASES = [
  ...PLAIN_AGES,
  ...PLAIN_AGES.map(([text, age]) => ['Streamed ' + text, age]),
  ...PLAIN_AGES.map(([text, age]) => ['Premiered ' + text, age]),
  ['  Streamed 4y ago\n', 2102400],
  ['Streamed\u00a04y ago', 2102400],
  ...[
    '', '913 watching', '1.9M views', 'LIVE', 'Streamed', 'Streamed live',
    'Premieres 12/31/26, 6:00 PM', 'Premieres in 3 days', 'Premieres 3d ago',
    'Scheduled for 12/31/26, 6:00 PM', 'Scheduled for 3 days ago',
    'Streamed 4y ago: the full match', 'We streamed 4y ago',
    'Premiered 2 years ago, still great', 'The show that premiered 2 years ago',
    'Premieres and streamed 4y ago', 'Scheduled for launch 3 years ago',
  ].map((text) => [text, null]),
];

async function checkAges(page, file) {
  const html = fs.readFileSync(path.join(__dirname, 'fixtures', file), 'utf8');
  await loadWithContentScript(page, 'https://www.youtube.com/' + file, html, { maxAgeDays: 30 });
  const parsed = await page.evaluate((texts) => texts.map((t) => ageInMinutes(t)), AGE_CASES.map(([t]) => t));
  const cards = await page.evaluate(() => [...document.querySelectorAll('[data-age30]')].map((el) => ({
    test: el.dataset.test,
    expect: el.dataset.age30,
    got: getComputedStyle(el).display === 'none' ? 'hidden' : 'shown',
  })));
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  return { parsed, cards };
}

// Age row (content.js) and the popup, which share one setting. The page has
// YouTube's real nesting: #primary > ytd-section-list-renderer > #contents.
const ROW_AGES = ['20 minutes ago', '1h ago', '5h ago', '1 day ago', '3d ago', '2w ago', '1mo ago', '2mo ago', '1y ago', 'Streamed 4y ago', ''];
// How many of ROW_AGES each preset hides, counted by hand.
const PRESET_HIDES = { Any: 0, Hour: 8, Day: 6, Week: 5, Month: 3, Year: 1 };
const rowCard = (text, i) => `<ytd-video-renderer><a href="https://www.youtube.com/watch?v=${String(i).padStart(11, 'R')}">video ${i}</a>
  <span class="inline-metadata-item">${text}</span></ytd-video-renderer>`;
const rowSection = (ages, from = 0) => `<ytd-item-section-renderer><div id="contents" class="ytd-item-section-renderer">
  ${ages.map((t, i) => rowCard(t, from + i)).join('')}</div></ytd-item-section-renderer>`;
const rowPage = (dark) => `<!doctype html><html${dark ? ' dark' : ''}><body style="background:${dark ? '#0f0f0f' : '#fff'}">
<ytd-search><div id="primary"><ytd-section-list-renderer style="display:block">
<div id="contents">${rowSection(ROW_AGES)}</div></ytd-section-list-renderer></div></ytd-search></body></html>`;
const ROW_URL = 'https://www.youtube.com/results?search_query=one';

async function checkAgeRow(browser) {
  const results = [];
  const check = (test, got, expect) => results.push({
    test, ok: JSON.stringify(got) === JSON.stringify(expect), got: JSON.stringify(got), expect: JSON.stringify(expect) });
  const open = async (sync, dark = false) => {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
    await loadWithContentScript(page, ROW_URL, rowPage(dark), sync);
    return page;
  };
  const state = (page) => page.evaluate(() => {
    const text = (sel) => {
      const el = document.querySelector('.yt-grid-ages ' + sel);
      return el && getComputedStyle(el).display !== 'none' ? el.textContent : '';
    };
    return {
      rows: document.querySelectorAll('.yt-grid-ages').length,
      on: [...document.querySelectorAll('.yt-grid-age[aria-pressed="true"]')].map((b) => b.textContent).join(),
      custom: text('.yt-grid-age-custom'),
      count: text('.yt-grid-age-count'),
      toggle: text('.yt-grid-age-toggle'),
      hidden: [...document.querySelectorAll('ytd-video-renderer')].filter((c) => getComputedStyle(c).display === 'none').length,
    };
  });
  const press = (page, name) => page.getByRole('button', { name, exact: true }).click();
  const settle = (page) => page.evaluate(() => new Promise((done) =>
    requestAnimationFrame(() => requestAnimationFrame(done))));
  const saved = (page) => page.evaluate(() => new Promise((done) => chrome.storage.sync.get({}, done)));

  let page = await open({});
  check('off by default', await state(page), { rows: 1, on: 'Any', custom: '', count: '', toggle: '', hidden: 0 });
  check('sits just above the results', await page.evaluate(() =>
    document.querySelector('.yt-grid-ages').nextElementSibling.tagName), 'YTD-SECTION-LIST-RENDERER');
  for (const [name, n] of Object.entries(PRESET_HIDES)) {
    await press(page, name);
    check(`${name}: one click`, await state(page), {
      rows: 1, on: name, custom: '', count: name === 'Any' ? '' : `${n} hidden`, toggle: n ? 'Show' : '', hidden: n });
  }
  await press(page, 'Hour');
  check('Hour is saved as 60 minutes', Math.round((await saved(page)).maxAgeDays * 1440), 60);

  // Show / Hide, then more results.
  await press(page, 'Week');
  await press(page, 'Show hidden videos');
  check('Show', await state(page), { rows: 1, on: 'Week', custom: '', count: '5 older shown', toggle: 'Hide', hidden: 0 });
  await press(page, 'Hide older videos');
  const addMore = () => page.evaluate((html) =>
    document.querySelector('ytd-section-list-renderer > #contents').insertAdjacentHTML('beforeend', html),
  rowSection(['2h ago', '5y ago', 'Premiered 2y ago'], 50));
  await addMore();
  await settle(page);
  check('count after a scroll', await state(page), { rows: 1, on: 'Week', custom: '', count: '7 hidden', toggle: 'Show', hidden: 7 });
  await page.evaluate(() => document.querySelector('ytd-video-renderer > .yt-grid-hide').click());
  check('the Hide button is not counted', (await state(page)).count, '7 hidden');

  // In-app navigation: YouTube may keep the results list or replace it.
  await press(page, 'Show hidden videos');
  await page.evaluate((html) => {
    history.pushState({}, '', '/results?search_query=two');
    document.querySelector('ytd-section-list-renderer').outerHTML =
      `<ytd-section-list-renderer style="display:block"><div id="contents">${html}</div></ytd-section-list-renderer>`;
    document.dispatchEvent(new Event('yt-navigate-finish'));
  }, rowSection(['1h ago', '3y ago'], 70));
  await settle(page);
  check('new search, new list', await state(page), { rows: 1, on: 'Week', custom: '', count: '1 hidden', toggle: 'Show', hidden: 1 });
  await page.evaluate(() => {
    history.pushState({}, '', '/results?search_query=three');
    document.dispatchEvent(new Event('yt-navigate-finish'));
  });
  await settle(page);
  check('new search, same list', (await state(page)).rows, 1);

  // The page must go quiet: the row's own changes must not set off the observer.
  check('no endless updates', await page.evaluate(() => new Promise((done) => {
    let n = 0;
    new MutationObserver((m) => { n += m.length; }).observe(document.body, { childList: true, subtree: true });
    setTimeout(() => done(n), 300);
  })), 0);

  // Keyboard and labels.
  await page.evaluate(() => document.querySelector('.yt-grid-age').focus());
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  check('keyboard: Tab, Tab, Enter', (await state(page)).on, 'Day');
  check('labelled group', await page.getByRole('group', { name: 'Hide videos older than' }).count(), 1);
  check('tooltip says what it filters', /YouTube has loaded.*doesn't fetch extra/.test(
    await page.locator('.yt-grid-ages').getAttribute('title')), true);

  // Settings saved by earlier versions, which were whole days.
  for (const [days, on, custom, n] of [
    [0, 'Any', '', 0], [1, 'Day', '', 6], [7, 'Week', '', 5], [30, 'Month', '', 3], [365, 'Year', '', 1],
    [45, '', 'Custom: 45 days', 3], [2, '', 'Custom: 2 days', 6], [-5, 'Any', '', 0]]) {
    page = await open({ maxAgeDays: days, cardWidth: 260 });
    const s = await state(page);
    check(`saved ${days} days carries over`, [s.on, s.custom, s.hidden], [on, custom, n]);
    check(`saved ${days} days is left alone`, await saved(page), { maxAgeDays: days, cardWidth: 260 });
  }
  // A change made in the popup arrives through storage.
  await page.evaluate(() => chrome.storage.sync.set({ maxAgeDays: 90 }));
  check('popup change shows in the row', (await state(page)).custom, 'Custom: 90 days');

  // Text contrast of the row in both themes (WCAG AA asks for 4.5).
  for (const dark of [false, true]) {
    page = await open({ maxAgeDays: 7 }, dark);
    const worst = await page.evaluate((base) => {
      const rgba = (c) => { const v = c.match(/[\d.]+/g).map(Number); return v.length < 4 ? [...v, 1] : v; };
      const lum = (c) => c.slice(0, 3).map((v) => v / 255)
        .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
        .reduce((t, v, i) => t + v * [0.2126, 0.7152, 0.0722][i], 0);
      return Math.min(...[...document.querySelectorAll('.yt-grid-ages > *')]
        .filter((el) => getComputedStyle(el).display !== 'none').map((el) => {
          const st = getComputedStyle(el), bg = rgba(st.backgroundColor);
          const back = bg.slice(0, 3).map((v, i) => v * bg[3] + base[i] * (1 - bg[3]));
          const [a, b] = [lum(rgba(st.color)), lum(back)].sort((x, y) => y - x);
          return (a + 0.05) / (b + 0.05);
        }));
    }, dark ? [15, 15, 15] : [255, 255, 255]);
    check(`contrast, ${dark ? 'dark' : 'light'} theme`, worst >= 4.5, true);
    if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, dark ? 'dark.png' : 'light.png') });
  }

  // The popup.
  const popup = async (sync) => {
    const p = await (await browser.newContext({ viewport: { width: 264, height: 480 } })).newPage();
    const html = fs.readFileSync(path.join(ROOT, 'popup.html'), 'utf8').replace(/<script.*<\/script>/, '');
    await p.route('https://popup.test/', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: html }));
    await p.addInitScript((data) => {
      window.saved = data;
      window.chrome = { storage: {
        sync: { get: (d, cb) => cb({ ...d, ...data }), set: (o, cb) => { Object.assign(data, o); cb(); } },
        local: { get: (d, cb) => cb({ ...d, moreOpen: true }), set: (o, cb) => cb() },
      } };
    }, sync);
    await goTo(p, 'https://popup.test/');
    await p.addScriptTag({ content: fs.readFileSync(path.join(ROOT, 'popup.js'), 'utf8') });
    await p.evaluate(() => document.dispatchEvent(new Event('DOMContentLoaded')));
    return p;
  };
  const popupState = (p) => p.evaluate(() => [
    document.getElementById('agePreset').selectedOptions[0].textContent,
    document.getElementById('customAge').hidden ? '' : document.getElementById('maxAgeDays').value]);
  for (const [days, expect] of [[0, ['Any (show all ages)', '']], [1 / 24, ['Hour', '']], [7, ['Week', '']], [45, ['Custom', '45']]]) {
    check(`popup shows ${days ? Math.round(days * 1440) + ' minutes' : 'off'}`, await popupState(await popup({ maxAgeDays: days })), expect);
  }
  page = await popup({ maxAgeDays: 45, cardWidth: 260 });
  await page.click('#save');
  check('popup: Save keeps a custom age', await page.evaluate(() => window.saved), { maxAgeDays: 45, cardWidth: 260, order: 'youtube', hideShorts: false, hideShelves: false,
    shorterThan: 0, longerThan: 0, minViews: 0, minAgeDays: 0, hideStreams: false, hideWatched: false, watchedPercent: 90 });
  await page.selectOption('#order', { label: 'Newest first' });
  await page.click('#save');
  check('popup: Newest first', await page.evaluate(() => window.saved.order), 'newest');
  await page.check('#hideShorts');
  await page.click('#save');
  check('popup: Hide Shorts', await page.evaluate(() => [window.saved.hideShorts, window.saved.hideShelves]), [true, false]);
  check('popup shows saved checkboxes', await (await popup({ hideShelves: true })).evaluate(() =>
    [document.getElementById('hideShorts').checked, document.getElementById('hideShelves').checked]), [false, true]);
  await page.selectOption('#order', { label: 'Most viewed' });
  await page.click('#save');
  check('popup: Most viewed', await page.evaluate(() => window.saved.order), 'views');
  for (const [saved, shown] of [['views', 'views'], ['youtube', 'youtube'], ['rating', 'youtube']]) {
    check(`popup shows order "${saved}"`, await (await popup({ order: saved })).evaluate(() => document.getElementById('order').value), shown);
  }
  check('popup shows a saved order', await (await popup({ order: 'newest' })).evaluate(() => document.getElementById('order').value), 'newest');
  await page.selectOption('#agePreset', 'custom');
  await page.fill('#maxAgeDays', '12');
  await page.click('#save');
  check('popup: a custom number', await page.evaluate(() => window.saved.maxAgeDays), 12);
  await page.selectOption('#agePreset', { label: 'Hour' });
  await page.click('#save');
  check('popup: Hour', await page.evaluate(() => Math.round(window.saved.maxAgeDays * 1440)), 60);
  await page.fill('#shorterThan', '20');
  await page.fill('#longerThan', '4.5');
  await page.fill('#minViews', '1000');
  await page.click('#save');
  const limits = (p) => p.evaluate(() => [window.saved.shorterThan, window.saved.longerThan, window.saved.minViews]);
  check('popup: length and views', await limits(page), [20, 4.5, 1000]);
  await page.fill('#longerThan', '20');
  await page.click('#save');
  await page.waitForTimeout(2100); // an earlier "Saved" must not clear it
  check('popup: lengths that rule each other out are not saved', [await limits(page),
    await page.locator('#status').textContent()], [[20, 4.5, 1000], 'Not saved: no video is longer than 20 and shorter than 20 minutes.']);
  for (const id of ['#shorterThan', '#longerThan', '#minViews']) await page.fill(id, '');
  await page.click('#save');
  check('popup: empty is off', await limits(page), [0, 0, 0]);
  check('popup shows saved limits', await (await popup({ minViews: 500, longerThan: 10 })).evaluate(() =>
    ['shorterThan', 'longerThan', 'minViews'].map((id) => document.getElementById(id).value)), ['', '10', '500']);
  check('popup and row offer the same ages', await page.evaluate(() =>
    [...document.querySelectorAll('#agePreset option')].map((o) => o.value).filter((v) => v !== 'custom').map(Number)),
  await (await open({})).evaluate(() => AGE_PRESETS.map((p) => p.minutes)));
  if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, 'popup.png') });
  return results;
}

// Newest first (content.js + grid.css), on the two layout fixtures with dates
// added, plus a second section and YouTube's "load more" row. The order is read
// from where cards sit on the page, not from the CSS.
const ORDER_CARDS = {
  'signed-in.html': (name, age) => `<ytd-video-renderer data-test="${name}"><a href="https://www.youtube.com/watch?v=${name.padEnd(11, '_')}">${name}</a>
    ${age ? `<span class="inline-metadata-item">${age}</span>` : ''}</ytd-video-renderer>`,
  'signed-out.html': (name, age) => `<yt-lockup-view-model data-test="${name}"><div class="ytLockupViewModelHorizontal"><div class="ytLockupViewModelContentImage"></div>
    <div class="ytLockupViewModelMetadata"><a href="https://www.youtube.com/watch?v=${name.padEnd(11, '_')}">${name}</a>
    ${age ? `<span class="ytContentMetadataViewModelMetadataText">${age}</span>` : ''}</div></div></yt-lockup-view-model>`,
};
const FIRST = [['y1', '1y ago'], ['h20', '20h ago'], ['live', ''], ['d3a', '3d ago'], ['h2', 'Streamed 2h ago'], ['d3b', '3 days ago'], ['mo2', '2mo ago']];
const SECOND = [['m5', '5m ago'], ['d3c', '3d ago'], ['live2', ''], ['y4', '4y ago']];
const section = (cards) => `<ytd-item-section-renderer><div id="contents" class="ytd-item-section-renderer">${cards}</div></ytd-item-section-renderer>`;

async function checkOrder(browser) {
  const results = [];
  const check = (test, got, expect) => results.push({
    test, ok: JSON.stringify(got) === JSON.stringify(expect), got: JSON.stringify(got), expect: JSON.stringify(expect) });
  const settle = (page) => page.evaluate(() => new Promise((done) =>
    requestAnimationFrame(() => requestAnimationFrame(done))));
  // Names in reading order, with hidden ones left out.
  const seen = (page) => page.evaluate(() => [...document.querySelectorAll('[data-test]')]
    .map((el) => ({ name: el.dataset.test, r: el.getBoundingClientRect() })).filter(({ r }) => r.height > 0)
    .sort((a, b) => a.r.top - b.r.top || a.r.left - b.r.left).map(({ name }) => name));
  const boxes = (page) => page.evaluate(() => [...document.querySelectorAll('[data-test]')].map((el) => {
    const r = el.getBoundingClientRect();
    return [el.dataset.test, r.left, r.top, r.width, r.height, el.style.order];
  }));
  const dom = (page) => page.evaluate(() => [...document.querySelectorAll('[data-test]')].map((el) => el.dataset.test));

  for (const [file, card] of Object.entries(ORDER_CARDS)) {
    const cards = (list) => list.map(([n, a]) => card(n, a)).join('');
    const more = '<ytd-continuation-item-renderer data-test="more" style="display:block;height:40px"></ytd-continuation-item-renderer>';
    // A shelf and an ad that hold a dated video, and a dated playlist: none may sort as a video.
    const traps = `<ytd-shelf-renderer data-test="dated-shelf">${card('s', '1h ago').replace(/data-test="s"/, '')}</ytd-shelf-renderer>
      <ytd-ad-slot-renderer data-test="dated-ad">${card('a', '1h ago').replace(/data-test="a"/, '')}</ytd-ad-slot-renderer>
      ${card('list', '1h ago').replace('</a>', '</a><yt-collections-stack></yt-collections-stack>')}`;
    // The fixture's own items (undated) stay first in the page, as section one.
    const html = fs.readFileSync(path.join(__dirname, 'fixtures', file), 'utf8')
      .replace(/<\/ytd-item-section-renderer>/, `</ytd-item-section-renderer>${section(cards(FIRST) + traps)}${more}`);
    const open = async (sync, body = html) => {
      const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
      await loadWithContentScript(page, ROW_URL, body, sync);
      return page;
    };
    const load = async (page, list) => {
      await page.evaluate((h) => document.querySelector('ytd-section-list-renderer > #contents > ytd-continuation-item-renderer')
        .insertAdjacentHTML('beforebegin', h), section(cards(list)));
      await settle(page);
    };
    const dated = (names) => names.filter((n) => /^(m|h|d|mo|y)\d/.test(n));
    const t = (name) => `${file}: ${name}`;

    const page = await open({ cardWidth: 200 });
    const before = await boxes(page);
    const domBefore = await dom(page);
    check(t("YouTube's order by default"), dated(await seen(page)), ['y1', 'h20', 'd3a', 'h2', 'd3b', 'mo2']);
    await page.evaluate(() => chrome.storage.sync.set({ order: 'newest' }));
    let now = await seen(page);
    check(t('newest first, ties in YouTube\'s order'), now.slice(0, 6), ['h2', 'h20', 'd3a', 'd3b', 'mo2', 'y1']);
    check(t('load more is last'), now.at(-1), 'more');
    check(t('nothing is lost'), [...now].sort(), [...domBefore].sort());
    check(t("YouTube's elements stay put"), await dom(page), domBefore);
    // With 4 columns, 6 dated videos leave 2 cells; undated cells fill them.
    check(t('no hole after the dated videos'), await page.evaluate(() => {
      const top = (n) => document.querySelector(`[data-test="${n}"]`).getBoundingClientRect().top;
      return [...document.querySelectorAll('[data-test]')].filter((el) => el.getBoundingClientRect().top === top('y1')).length;
    }), 4);
    if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, `order-${file}.png`), fullPage: true });

    await load(page, SECOND);
    now = await seen(page);
    check(t('a second batch is sorted in'), now.slice(0, 9), ['m5', 'h2', 'h20', 'd3a', 'd3b', 'd3c', 'mo2', 'y1', 'y4']);
    check(t('load more is still last'), now.at(-1), 'more');

    await page.evaluate(() => chrome.storage.sync.set({ maxAgeDays: 7 }));
    now = await seen(page);
    check(t('with Week'), dated(now), ['m5', 'h2', 'h20', 'd3a', 'd3b', 'd3c']);
    await page.getByRole('button', { name: 'Show hidden videos' }).click();
    check(t('with Week, Show pressed'), dated(await seen(page)), ['m5', 'h2', 'h20', 'd3a', 'd3b', 'd3c', 'mo2', 'y1', 'y4']);
    await page.evaluate(() => document.querySelector('[data-test="h20"] > .yt-grid-hide').click());
    check(t('with the Hide button'), dated(await seen(page)).slice(0, 3), ['m5', 'h2', 'd3a']);
    await page.evaluate(() => chrome.storage.local.set({ hiddenVideos: [] }));
    check(t('unhidden, back in its place'), dated(await seen(page)).slice(0, 3), ['m5', 'h2', 'h20']);

    // YouTube may reuse a card for another video.
    await page.evaluate(() => { document.querySelector('[data-test="m5"] span').textContent = '9y ago'; });
    await settle(page);
    check(t('a reused card moves'), dated(await seen(page)).at(-1), 'm5');
    check(t('no endless updates'), await page.evaluate(() => new Promise((done) => {
      let n = 0;
      new MutationObserver((m) => { n += m.length; }).observe(document.documentElement, { childList: true, subtree: true, attributes: true });
      setTimeout(() => done(n), 300);
    })), 0);

    const off = await open({ cardWidth: 200, order: 'newest' });
    check(t('a saved order is used on load'), (await seen(off))[0], 'h2');
    await off.evaluate(() => chrome.storage.sync.set({ order: 'youtube' }));
    check(t("off: YouTube's layout exactly"), await boxes(off), before);

    // The fallback: no section list, so each section is its own grid.
    const plain = html.replace(/ytd-section-list-renderer/g, 'x-list');
    const alone = await open({ cardWidth: 200, order: 'newest' }, plain);
    check(t('per-section grid'), dated(await seen(alone)), ['h2', 'h20', 'd3a', 'd3b', 'mo2', 'y1']);

    // Reading further down when a batch of newer videos arrives above.
    const long = await open({ cardWidth: 200, order: 'newest' },
      html.replace(more, section(cards(Array.from({ length: 60 }, (_, i) => [`y${i + 5}`, `${i + 5}y ago`]))) + more));
    await long.evaluate(() => document.querySelector('[data-test="y30"]').scrollIntoView());
    await settle(long);
    const topOf = () => long.evaluate(() => Math.round(document.querySelector('[data-test="y30"]').getBoundingClientRect().top));
    const at = await topOf();
    await load(long, Array.from({ length: 20 }, (_, i) => [`h${i + 1}n`, `${i + 1}h ago`]));
    await settle(long);
    check(t('the card being read stays in view when newer videos load above it'), Math.abs(await topOf() - at) < 100, true);
  }

  await checkViewsOrder(browser, check, { settle, seen, boxes, dom });

  // The home page: same setting, nothing changes.
  const home = fs.readFileSync(path.join(__dirname, 'fixtures', 'ages-home.html'), 'utf8');
  const homes = [];
  for (const order of ['youtube', 'newest', 'views']) {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
    await loadWithContentScript(page, 'https://www.youtube.com/', home, { order });
    homes.push(await page.evaluate(() => [...document.querySelectorAll('ytd-rich-item-renderer')].map((el) => {
      const r = el.getBoundingClientRect();
      return [r.left, r.top, getComputedStyle(el).order];
    })));
  }
  check('home page unchanged', [homes[0].length > 0, homes[1], homes[2]], [true, homes[0], homes[0]]);
  return results;
}

// Most viewed, on the same two layouts. Texts are what a card shows next to its age.
const VIEW_CARDS = {
  'signed-in.html': (name, views, age) => `<ytd-video-renderer data-test="${name}"><a href="https://www.youtube.com/watch?v=${name.padEnd(11, '_')}">${name}</a>
    ${[views, age].filter(Boolean).map((x) => `<span class="inline-metadata-item">${x}</span>`).join('')}</ytd-video-renderer>`,
  'signed-out.html': (name, views, age) => `<yt-lockup-view-model data-test="${name}"><div class="ytLockupViewModelHorizontal"><div class="ytLockupViewModelContentImage"></div>
    <div class="ytLockupViewModelMetadata"><a href="https://www.youtube.com/watch?v=${name.padEnd(11, '_')}">${name}</a>
    <div class="ytContentMetadataViewModelMetadataRow">${[views, age].filter(Boolean).map((x) => `<span class="ytContentMetadataViewModelMetadataText">${x}</span>`).join('')}</div></div></div></yt-lockup-view-model>`,
};
const VIEWS_1 = [['v980K', '980K views', '1d ago'], ['live', '913 watching', ''], ['v0', 'No views', '1m ago'], ['v1.2Ma', '1.2M views', '3y ago'],
  ['nocount', '', '2d ago'], ['v223', '223', '2h ago'], ['v1.2Mb', '1.2M', '1y ago'], ['v1', '1 view', '5d ago']];
const VIEWS_2 = [['v3B', '3.1B views', '9y ago'], ['v16B', '16B views', '9y ago'], ['v1.2Mc', '1.2M views', '1h ago'], ['v5K', '5K', '4w ago'], ['live2', '4 waiting', '']];

async function checkViewsOrder(browser, check, { settle, seen, boxes, dom }) {
  const counted = (names) => names.filter((n) => /^v\d/.test(n));
  for (const [file, card] of Object.entries(VIEW_CARDS)) {
    const t = (name) => `${file}: most viewed: ${name}`;
    const cards = (list) => list.map((c) => card(...c)).join('');
    const bare = (name) => card(name, '9M views', '1h ago').replace(`data-test="${name}"`, '');
    const traps = `<ytd-shelf-renderer data-test="my-shelf">${bare('s')}</ytd-shelf-renderer><ytd-ad-slot-renderer data-test="my-ad">${bare('a')}</ytd-ad-slot-renderer>
      ${card('my-list', '9M views', '1h ago').replace('</a>', '</a><yt-collections-stack></yt-collections-stack>')}
      <ytd-channel-renderer data-test="my-channel" style="display:block">9M subscribers</ytd-channel-renderer>`;
    const more = '<ytd-continuation-item-renderer data-test="more" style="display:block;height:40px"></ytd-continuation-item-renderer>';
    const html = fs.readFileSync(path.join(__dirname, 'fixtures', file), 'utf8')
      .replace(/<\/ytd-item-section-renderer>/, `</ytd-item-section-renderer>${section(traps + cards(VIEWS_1))}${more}`);
    const open = async (sync, body = html) => {
      const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
      await loadWithContentScript(page, ROW_URL, body, { cardWidth: 200, ...sync });
      return page;
    };
    const set = (page, o) => page.evaluate((x) => chrome.storage.sync.set(x), o);
    const SORTED = ['v1.2Ma', 'v1.2Mb', 'v980K', 'v223', 'v1', 'v0'];

    const page = await open({});
    const before = await boxes(page);
    const domBefore = await dom(page);
    await set(page, { order: 'views' });
    let now = await seen(page);
    check(t('highest first, ties in YouTube\'s order, No views last'), now.slice(0, 6), SORTED);
    // Full-row items and cells separately: a cell may fill a gap above a full row.
    const rest = now.slice(6);
    check(t('what has no count comes after, in YouTube\'s order'),
      [['my-list', 'live', 'nocount'], ['my-shelf', 'my-ad', 'my-channel']].map((names) => rest.filter((n) => names.includes(n))),
      [['my-list', 'live', 'nocount'], ['my-shelf', 'my-ad', 'my-channel']]);
    check(t('load more is last'), now.at(-1), 'more');
    check(t('nothing is lost'), [...now].sort(), [...domBefore].sort());
    check(t("YouTube's elements stay put"), await dom(page), domBefore);
    if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, `views-${file}.png`), fullPage: true });

    await page.evaluate((h) => document.querySelector('ytd-section-list-renderer > #contents > ytd-continuation-item-renderer')
      .insertAdjacentHTML('beforebegin', h), section(cards(VIEWS_2)));
    await settle(page);
    now = await seen(page);
    const BOTH = ['v16B', 'v3B', 'v1.2Ma', 'v1.2Mb', 'v1.2Mc', 'v980K', 'v5K', 'v223', 'v1', 'v0'];
    check(t('a second batch is sorted in, billions too'), now.slice(0, 10), BOTH);
    check(t('load more is still last'), now.at(-1), 'more');
    check(t('no endless updates'), await page.evaluate(() => new Promise((done) => {
      let n = 0;
      new MutationObserver((m) => { n += m.length; }).observe(document.documentElement, { childList: true, subtree: true, attributes: true });
      setTimeout(() => done(n), 300);
    })), 0);

    await set(page, { minViews: 1000, maxAgeDays: 400 });
    check(t('with the views and age filters'), counted(await seen(page)), ['v1.2Mb', 'v1.2Mc', 'v980K', 'v5K']);
    await set(page, { minViews: 0, maxAgeDays: 0 });
    check(t('filters off again'), counted(await seen(page)), BOTH);
    await set(page, { order: 'newest' });
    check(t('then Newest first'), (await seen(page)).slice(0, 4), ['v0', 'v1.2Mc', 'v223', 'v980K']);

    for (const order of ['youtube', 'rating', undefined]) {
      const off = await open({ order: 'views' });
      check(t(`saved, used on load (then ${order})`), (await seen(off)).slice(0, 6), SORTED);
      await set(off, { order });
      check(t(`${order}: YouTube's layout exactly`), await boxes(off), before);
    }
    const alone = await open({ order: 'views' }, html.replace(/ytd-section-list-renderer/g, 'x-list'));
    check(t('per-section grid'), counted(await seen(alone)), SORTED);
  }
}

// Ages in other languages. Each row is [English, plain texts, finished streams];
// every text must give the minutes the English one gives. The texts are what
// YouTube showed, or CLDR where docs/ages-by-language.md says so.
const LANGUAGES = {
  es: { pages: ['es-ES', 'es-419', 'es-US'], ages: [
    ['16 seconds ago', ['hace 16 s', 'hace 16 segundos'], []],
    ['3 minutes ago', ['hace 3 min', 'hace 3 minutos'], ['Emitido hace 3 min']],
    ['7 hours ago', ['hace 7 h', 'hace 7 horas'], ['Emitido hace 7 h', 'Transmitido hace 7 horas']],
    ['3 days ago', ['hace 3 d', 'hace 3 días', 'hace 3 di\u0301as'], ['Emitido hace 3 d', 'Transmitido hace 3 días']],
    ['2 weeks ago', ['hace 2 sem.', 'hace 2 semanas'], ['Emitido hace 2 sem.', 'Transmitido hace 2 sem.']],
    ['1 month ago', ['hace 1 m', 'hace 1 mes'], ['Emitido hace 1 m']],
    ['3 months ago', ['hace 3 m', 'hace 3 meses'], ['Emitido hace 3 m', 'Transmitido hace 3 m']],
    ['4 years ago', ['hace 4 a', 'hace 4 años'], ['Emitido hace 4 a']],
  ], no: ['4,1 M', '29 usuarios', '4 en espera', 'Programado para el 28/12/26, 3:00', 'Emitido', 'hace 3 meses y pico',
    'Emitido hace 3 d: el partido', 'Estrenado hace 3 d', 'hace 3 mo', 'hace 3 constructor', '3 days ago', 'vor 3 Tagen'] },
  pt: { pages: ['pt-BR', 'pt-PT'], ages: [
    ['16 seconds ago', ['há 16 s', 'há 16 seg.', 'há 16 segundos'], []],
    ['3 minutes ago', ['há 3 min.', 'há 3 min', 'há 3 minutos'], ['Transmitido há 3 min.']],
    ['7 hours ago', ['há 7 h', 'há 7 horas'], ['Transmitido há 7 h']],
    ['3 days ago', ['há 3 dias'], ['Transmitido há 3 dias']],
    ['2 weeks ago', ['há 2 sem.', 'há 2 semanas'], ['Transmitido há 2 sem.']],
    ['1 month ago', ['há 1 mês'], ['Transmitido há 1 mês']],
    ['3 months ago', ['há 3 meses'], ['Transmitido há 3 meses']],
    ['4 years ago', ['há 4 anos'], ['Transmitido há 4 anos']],
  ], no: ['306 mil', '29 assistindo', 'Programado para 28/12/2026, 03:00', 'há 3 m', 'hace 3 m', 'Estreou há 3 dias'] },
  fr: { pages: ['fr-FR', 'fr-CA'], ages: [
    ['16 seconds ago', ['il y a 16 s', 'il y a 16 secondes'], []],
    ['3 minutes ago', ['il y a 3 min', 'il y a 3 minutes'], ['Diffusé il y a 3 min']],
    ['7 hours ago', ['il y a 7 h', 'il y a 7 heures'], ['Diffusé il y a 7 h', 'Diffusée il y a 7 heures']],
    ['3 days ago', ['il y a 3 j', 'il y a 3 jours', 'il y a 3\u00a0j'], ['Diffusé il y a 3 j', 'Diffusée il y a 3 j']],
    ['2 weeks ago', ['il y a 2 sem.', 'il y a 2 semaines'], ['Diffusé il y a 2 sem.']],
    ['1 month ago', ['il y a 1 m.', 'il y a 1 mois'], ['Diffusé il y a 1 m.']],
    ['3 months ago', ['il y a 3 m.', 'il y a 3 mois'], ['Diffusée il y a 3 m.']],
    ['4 years ago', ['il y a 4 a', 'il y a 4 ans'], ['Diffusé il y a 4 a']],
  ], no: ['11 k', '29 spectateurs', 'Planifié pour le 28/12/2026 03:00', 'il y a 3 d', 'il y a 3 m'] },
  de: { pages: ['de-DE'], ages: [
    ['16 seconds ago', ['vor 16 Sek.', 'vor 16 Sekunden'], []],
    ['3 minutes ago', ['vor 3 Min.', 'vor 3 Minuten'], ['vor 3 Min. gestreamt']],
    ['7 hours ago', ['vor 7 Std.', 'vor 7 Stunden'], ['vor 7 Std. gestreamt']],
    ['1 day ago', ['vor 1 Tag'], ['vor 1 Tag gestreamt']],
    ['3 days ago', ['vor 3 Tagen'], ['vor 3 Tagen gestreamt']],
    ['2 weeks ago', ['vor 2 Wochen'], ['vor 2 Wochen gestreamt']],
    ['1 month ago', ['vor 1 Monat'], ['vor 1 Monat gestreamt']],
    ['3 months ago', ['vor 3 Monaten', 'vor 3\u00a0Monaten'], ['vor 3\u00a0Monaten gestreamt']],
    ['4 years ago', ['vor 4 Jahren'], ['vor 4 Jahren gestreamt']],
  ], no: ['11.937', '1306 aktive Zuschauer', 'Geplant für: 28.12.26, 03:00', 'vor 3 m', 'vor 3 Mo.', 'gestreamt'] },
  hi: { pages: ['hi-IN'], ages: [
    ['16 seconds ago', ['16 से॰ पहले', '16 सेकंड पहले'], []],
    ['3 minutes ago', ['3 मि॰ पहले', '3 मिनट पहले'], ['3 मि॰ पहले स्ट्रीम किया गया']],
    ['7 hours ago', ['7 घं॰ पहले', '7 घंटे पहले'], ['7 घं॰ पहले स्ट्रीम किया गया']],
    ['3 days ago', ['3 दिन पहले'], ['3 दिन पहले स्ट्रीम किया गया']],
    ['2 weeks ago', ['2 सप्ताह पहले'], ['2 सप्ताह पहले स्ट्रीम किया गया']],
    ['3 months ago', ['3 माह पहले'], ['3 माह पहले स्ट्रीम किया गया']],
    ['4 years ago', ['4 वर्ष पहले'], ['4 वर्ष पहले स्ट्रीम किया गया']],
  ], no: ['26\u00a0हज़ार', 'दर्शकों की संख्या: 109', '28/12/26, 3:00 के लिए शेड्यूल किया गया है', '3 मा॰ पहले'] },
  ja: { pages: ['ja-JP'], ages: [
    ['16 seconds ago', ['16 秒前'], []],
    ['3 minutes ago', ['3 分前', '3分前'], ['3 分前 に配信済み']],
    ['7 hours ago', ['7 時間前'], ['7 時間前 に配信済み']],
    ['3 days ago', ['3 日前'], ['3 日前 に配信済み']],
    ['2 weeks ago', ['2 週間前'], ['2 週間前 に配信済み']],
    ['3 months ago', ['3 か月前'], ['3 か月前 に配信済み']],
    ['4 years ago', ['4 年前'], ['4 年前 に配信済み']],
  ], no: ['30万', '1220 人が視聴中', '2026/12/28 3:00 に公開予定', '3 月前', '3 時前'] },
  id: { pages: ['id-ID'], ages: [
    ['16 seconds ago', ['16 dtk lalu', '16 detik yang lalu'], []],
    ['3 minutes ago', ['3 mnt lalu', '3 menit yang lalu'], ['Streaming 3 mnt lalu']],
    ['7 hours ago', ['7 jam lalu', '7 jam yang lalu'], ['Streaming 7 jam lalu']],
    ['7 days ago', ['7 h lalu', '7 hari yang lalu'], ['Streaming 7 h lalu', 'Streaming 7 hari yang lalu']],
    ['3 days ago', ['3 h lalu'], ['Streaming 3 h lalu']],
    ['2 weeks ago', ['2 mgg lalu', '2 minggu yang lalu'], ['Streaming 2 mgg lalu']],
    ['3 months ago', ['3 bln lalu', '3 bulan yang lalu'], ['Streaming 3 bln lalu']],
    ['4 years ago', ['4 thn lalu', '4 tahun yang lalu'], ['Streaming 4 thn lalu']],
  ], no: ['11 rb', '29 sedang menonton', 'Tayang 28/12/26, 03.00', '3 m lalu', '3 d lalu'] },
  ko: { pages: ['ko-KR'], ages: [
    ['16 seconds ago', ['16초 전'], []],
    ['3 minutes ago', ['3분 전', '3 분 전'], ['스트리밍 시간: 3분 전', '스트리밍 시간: 3 분 전']],
    ['7 hours ago', ['7시간 전'], ['스트리밍 시간: 7시간 전']],
    ['3 days ago', ['3일 전'], ['스트리밍 시간: 3일 전']],
    ['2 weeks ago', ['2주 전'], ['스트리밍 시간: 2주 전']],
    ['3 months ago', ['3개월 전'], ['스트리밍 시간: 3개월 전']],
    ['4 years ago', ['4년 전'], ['스트리밍 시간: 4년 전']],
  ], no: ['1103만', '117명 시청 중', '23명 대기 중', '예정일: 26. 12. 28. 3:00', '3월 전', '스트리밍 시간:', '3일 전 경기'] },
  ru: { pages: ['ru-RU'], ages: [
    ['16 seconds ago', ['16 сек. назад', '16 секунд назад'], []],
    ['1 minute ago', ['1 мин. назад', '1 минуту назад'], ['Трансляция закончилась 1 мин. назад', 'Трансляция закончилась 1 минуту назад']],
    ['3 minutes ago', ['3 мин. назад', '3 минуты назад'], ['Трансляция закончилась 3 мин. назад', 'Трансляция закончилась 3 минуты назад']],
    ['7 hours ago', ['7 ч назад', '7 часов назад'], ['Трансляция закончилась 7 ч назад', 'Трансляция закончилась 7 часов назад']],
    ['1 day ago', ['1 дн. назад', '1 день назад'], ['Трансляция закончилась 1 дн. назад', 'Трансляция закончилась 1 день назад']],
    ['3 days ago', ['3 дн. назад', '3 дня назад'], ['Трансляция закончилась 3 дн. назад', 'Трансляция закончилась 3 дня назад']],
    ['2 weeks ago', ['2 нед. назад', '2 недели назад'], ['Трансляция закончилась 2 нед. назад', 'Трансляция закончилась 2 недели назад']],
    ['3 months ago', ['3 мес. назад', '3 месяца назад'], ['Трансляция закончилась 3 мес. назад', 'Трансляция закончилась 3 месяца назад']],
    ['1 year ago', ['1 г. назад', '1 год назад'], ['Трансляция закончилась 1 г. назад', 'Трансляция закончилась 1 год назад']],
    ['4 years ago', ['4 г. назад', '4 года назад'], ['Трансляция закончилась 4 г. назад', 'Трансляция закончилась 4 года назад']],
    ['8 years ago', ['8 л. назад', '8 лет назад'], ['Трансляция закончилась 8 л. назад', 'Трансляция закончилась 8 лет назад']],
  ], no: ['1,6\u00a0тыс.', 'Зрителей: 117', 'Планируемая дата публикации: 28.12.2026, 03:00', '3 м назад', 'Трансляция закончилась', 'Премьера состоялась 3 дн. назад'] },
  it: { pages: ['it-IT'], ages: [
    ['16 seconds ago', ['16 sec. fa', '16 secondi fa'], []],
    ['3 minutes ago', ['3 min fa', '3 minuti fa'], ['Trasmesso in streaming 3 min fa', 'Trasmesso in streaming 3 minuti fa']],
    ['7 hours ago', ['7 h fa', '7 ore fa'], ['Trasmesso in streaming 7 h fa', 'Trasmesso in streaming 7 ore fa']],
    ['1 day ago', ['1 g fa', '1 giorno fa'], ['Trasmesso in streaming 1 g fa', 'Trasmesso in streaming 1 giorno fa']],
    ['3 days ago', ['3 gg fa', '3 giorni fa'], ['Trasmesso in streaming 3 gg fa', 'Trasmesso in streaming 3 giorni fa']],
    ['2 weeks ago', ['2 sett. fa', '2 settimane fa'], ['Trasmesso in streaming 2 sett. fa', 'Trasmesso in streaming 2 settimane fa']],
    ['1 month ago', ['1 mese fa'], ['Trasmesso in streaming 1 mese fa']],
    ['3 months ago', ['3 mesi fa'], ['Trasmesso in streaming 3 mesi fa']],
    ['1 year ago', ['1 anno fa'], ['Trasmesso in streaming 1 anno fa']],
    ['4 years ago', ['4 anni fa'], ['Trasmesso in streaming 4 anni fa']],
  ], no: ['1,6\u00a0Mln', '117 spettatori', '23 in attesa', 'Programmato per il giorno 28/12/26, 03:00', '3 m fa', 'Trasmesso in streaming'] },
  tr: { pages: ['tr-TR'], ages: [
    ['16 seconds ago', ['16 sn. önce', '16 saniye önce'], []],
    ['3 minutes ago', ['3 dk. önce', '3 dakika önce'], ['3 dk. önce yayınlandı', '3 dakika önce yayınlandı']],
    ['7 hours ago', ['7 sa. önce', '7 saat önce'], ['7 sa. önce yayınlandı', '7 saat önce yayınlandı']],
    ['3 days ago', ['3 gün önce'], ['3 gün önce yayınlandı']],
    ['2 weeks ago', ['2 hf. önce', '2 hafta önce'], ['2 hf. önce yayınlandı', '2 hafta önce yayınlandı']],
    ['3 months ago', ['3 ay önce'], ['3 ay önce yayınlandı']],
    ['4 years ago', ['4 yıl önce'], ['4 yıl önce yayınlandı']],
  ], no: ['8,4\u00a0B', '117 kullanıcı izliyor', '23 kullanıcı bekliyor', '28.12.2026 03:00 tarihi için planlandı', '3 s önce', 'yayınlandı'] },
  vi: { pages: ['vi-VN'], ages: [
    ['16 seconds ago', ['16 giây trước'], []],
    ['3 minutes ago', ['3 phút trước'], ['Phát trực tiếp 3 phút trước']],
    ['7 hours ago', ['7 giờ trước'], ['Phát trực tiếp 7 giờ trước']],
    ['3 days ago', ['3 ngày trước', '3 nga\u0300y trước'], ['Phát trực tiếp 3 ngày trước', 'Phát trực tiếp 3 nga\u0300y trước']],
    ['2 weeks ago', ['2 tuần trước'], ['Phát trực tiếp 2 tuần trước']],
    ['3 months ago', ['3 tháng trước'], ['Phát trực tiếp 3 tháng trước']],
    ['4 years ago', ['4 năm trước'], ['Phát trực tiếp 4 năm trước']],
  ], no: ['1,4\u00a0Tr', '117 người đang xem', '23 đang chờ', 'Đã lên lịch xuất bản vào 03:00 28/12/26', '3 nam trước', 'Phát trực tiếp'] },
  ar: { pages: ['ar'], ages: [
    ['16 seconds ago', ['قبل 16 ثانية'], []],
    ['1 minute ago', ['قبل دقيقة واحدة'], ['تم البث قبل دقيقة واحدة']],
    ['2 minutes ago', ['قبل دقيقتين'], ['تم البث قبل دقيقتين']],
    ['3 minutes ago', ['قبل 3 دقائق'], ['تم البث قبل 3 دقائق']],
    ['52 minutes ago', ['قبل 52 دقيقة'], ['تم البث قبل 52 دقيقة']],
    ['1 hour ago', ['قبل ساعة واحدة'], ['تم البث قبل ساعة واحدة']],
    ['2 hours ago', ['قبل ساعتين'], ['تم البث قبل ساعتين']],
    ['7 hours ago', ['قبل 7 ساعات'], ['تم البث قبل 7 ساعات']],
    ['11 hours ago', ['قبل 11 ساعة'], ['تم البث قبل 11 ساعة']],
    ['1 day ago', ['قبل يوم واحد', 'قبل يوم\u00a0واحد'], ['تم البث قبل يوم واحد', 'تم البث قبل يوم\u00a0واحد']],
    ['2 days ago', ['قبل يومين'], ['تم البث قبل يومين']],
    ['3 days ago', ['قبل 3 أيام'], ['تم البث قبل 3 أيام']],
    ['12 days ago', ['قبل 12 يومًا'], ['تم البث قبل 12 يومًا']],
    ['1 week ago', ['قبل أسبوع واحد'], ['تم البث قبل أسبوع واحد']],
    ['2 weeks ago', ['قبل أسبوعين'], ['تم البث قبل أسبوعين']],
    ['3 weeks ago', ['قبل 3 أسابيع'], ['تم البث قبل 3 أسابيع']],
    ['1 month ago', ['قبل شهر واحد'], ['تم البث قبل شهر واحد']],
    ['2 months ago', ['قبل شهرين'], ['تم البث قبل شهرين']],
    ['3 months ago', ['خلال 3 أشهر', 'قبل 3 أشهر'], ['تم البث خلال 3 أشهر', 'تم البث قبل 3 أشهر']],
    ['11 months ago', ['قبل 11 شهرًا'], ['تم البث قبل 11 شهرًا']],
    ['1 year ago', ['قبل سنة واحدة'], ['تم البث قبل سنة واحدة']],
    ['2 years ago', ['قبل سنتين'], ['تم البث قبل سنتين']],
    ['4 years ago', ['قبل 4 سنوات'], ['تم البث قبل 4 سنوات']],
    ['12 years ago', ['قبل 12 سنة'], ['تم البث قبل 12 سنة']],
  ], no: ['1.6\u00a0ألف', '117 مشاهد حاليًا', 'عدد منتظري البث المباشر: 23', 'سيتم بثّه مباشرةً في 28\u200f/12\u200f/2026، 3:00', 'خلال 3 أيام', 'خلال شهرين', 'قبل يوم', 'قبل 3', 'قبل 3 أشهر واحد', 'تم البث'] },
  pl: { pages: ['pl-PL'], ages: [
    ['16 seconds ago', ['16 sek. temu', '16 sekund temu'], []],
    ['3 minutes ago', ['3 min temu', '3 minuty temu'], ['Transmisja odbyła się 3 min temu', 'Transmisja odbyła się 3 minuty temu']],
    ['7 hours ago', ['7 godz. temu', '7 godzin temu'], ['Transmisja odbyła się 7 godz. temu', 'Transmisja odbyła się 7 godzin temu']],
    ['1 day ago', ['1 dzień temu'], ['Transmisja odbyła się 1 dzień temu']],
    ['3 days ago', ['3 dni temu'], ['Transmisja odbyła się 3 dni temu']],
    ['1 week ago', ['1 tydz. temu', '1 tydzień temu'], ['Transmisja odbyła się 1 tydz. temu', 'Transmisja odbyła się 1 tydzień temu']],
    ['2 weeks ago', ['2 tyg. temu', '2 tygodnie temu'], ['Transmisja odbyła się 2 tyg. temu', 'Transmisja odbyła się 2 tygodnie temu']],
    ['3 months ago', ['3 mies. temu', '3 miesiące temu'], ['Transmisja odbyła się 3 mies. temu', 'Transmisja odbyła się 3 miesiące temu']],
    ['1 year ago', ['1 rok temu'], ['Transmisja odbyła się 1 rok temu']],
    ['4 years ago', ['4 lata temu'], ['Transmisja odbyła się 4 lata temu']],
    ['5 years ago', ['5 lat temu'], ['Transmisja odbyła się 5 lat temu']],
  ], no: ['1,6\u00a0tys.', '117 oglądających', 'Oczekujący:\u00a023', 'Zaplanowany na 28.12.2026, 03:00', '3 m temu', 'Transmisja odbyła się'] },
  nl: { pages: ['nl-NL'], ages: [
    ['16 seconds ago', ['16 sec. geleden', '16 seconden geleden'], []],
    ['3 minutes ago', ['3 min. geleden', '3 minuten geleden'], ['Gestreamd: 3 min. geleden', 'Gestreamd: 3 minuten geleden']],
    ['7 hours ago', ['7 uur geleden'], ['Gestreamd: 7 uur geleden']],
    ['1 day ago', ['1 dag geleden'], ['Gestreamd: 1 dag geleden']],
    ['3 days ago', ['3 dgn geleden', '3 dagen geleden'], ['Gestreamd: 3 dgn geleden', 'Gestreamd: 3 dagen geleden']],
    ['1 week ago', ['1 week geleden'], ['Gestreamd: 1 week geleden']],
    ['2 weeks ago', ['2 weken geleden'], ['Gestreamd: 2 weken geleden']],
    ['1 month ago', ['1 maand geleden'], ['Gestreamd: 1 maand geleden']],
    ['3 months ago', ['3 maanden geleden'], ['Gestreamd: 3 maanden geleden']],
    ['4 years ago', ['4 jaar geleden'], ['Gestreamd: 4 jaar geleden']],
  ], no: ['4,5\u00a0mln.', '117 kijker(s)', '23 aan het wachten', 'Gepland voor 28-12-2026, 03:00', '3 d geleden', 'Gestreamd:'] },
  th: { pages: ['th-TH'], ages: [
    ['16 seconds ago', ['16 วินาทีที่แล้ว', '16 วินาทีที่ผ่านมา'], []],
    ['3 minutes ago', ['3 นาทีที่แล้ว', '3 นาทีที่ผ่านมา'], ['สตรีมแล้วเมื่อ 3 นาทีที่แล้ว', 'สตรีมแล้วเมื่อ 3 นาทีที่ผ่านมา']],
    ['7 hours ago', ['7 ชม. ที่แล้ว', '7 ชั่วโมงที่ผ่านมา'], ['สตรีมแล้วเมื่อ 7 ชม. ที่แล้ว', 'สตรีมแล้วเมื่อ 7 ชั่วโมงที่ผ่านมา']],
    ['3 days ago', ['3 วันที่แล้ว', '3 วันที่ผ่านมา'], ['สตรีมแล้วเมื่อ 3 วันที่แล้ว', 'สตรีมแล้วเมื่อ 3 วันที่ผ่านมา']],
    ['2 weeks ago', ['2 สัปดาห์ที่แล้ว', '2 สัปดาห์ที่ผ่านมา'], ['สตรีมแล้วเมื่อ 2 สัปดาห์ที่แล้ว', 'สตรีมแล้วเมื่อ 2 สัปดาห์ที่ผ่านมา']],
    ['3 months ago', ['3 เดือนที่แล้ว', '3 เดือนที่ผ่านมา'], ['สตรีมแล้วเมื่อ 3 เดือนที่แล้ว', 'สตรีมแล้วเมื่อ 3 เดือนที่ผ่านมา']],
    ['4 years ago', ['4 ปีที่แล้ว', '4 ปีที่ผ่านมา'], ['สตรีมแล้วเมื่อ 4 ปีที่แล้ว', 'สตรีมแล้วเมื่อ 4 ปีที่ผ่านมา']],
  ], no: ['1.2 แสน', 'ดูอยู่ 117 คน', 'ยังไม่เริ่ม 24 รายการ', 'กำหนดเผยแพร่ 28/12/26 03:00 น.', 'อัปเดตเมื่อ 3 วันที่แล้ว', 'สตรีมแล้วเมื่อ', '3 คนที่แล้ว', '3 วัน'] },
  zh: { pages: ['zh-Hans-CN', 'zh-Hant-TW', 'zh-Hant-HK'], ages: [
    ['16 seconds ago', ['16秒前', '16 秒前', '16 秒前'], []],
    ['3 minutes ago', ['3分钟前', '3 分鐘前', '3 分鐘前'], ['直播时间：3分钟前', '直播時間：3 分鐘前', '3 分鐘前曾經串流']],
    ['7 hours ago', ['7小时前', '7 小時前', '7 小時前'], ['直播时间：7小时前', '直播時間：7 小時前', '7 小時前曾經串流']],
    ['3 days ago', ['3天前', '3 天前', '3 日前'], ['直播时间：3天前', '直播時間：3 天前', '3 日前曾經串流']],
    ['2 weeks ago', ['2周前', '2 週前', '2 星期前'], ['直播时间：2周前', '直播時間：2 週前', '2 星期前曾經串流']],
    ['3 months ago', ['3个月前', '3 個月前', '3 個月前'], ['直播时间：3个月前', '直播時間：3 個月前', '3 個月前曾經串流']],
    ['4 years ago', ['4年前', '4 年前', '4 年前'], ['直播时间：4年前', '直播時間：4 年前', '4 年前曾經串流']],
  ], no: ['316萬', '4.8万', '11K', '117人正在观看', '117 人正在觀看', '24 位觀眾正在等待', '预定发布时间：2026/12/28 03:00', '預定發布時間：2026/12/27 晚上19:30', '3月前', '直播时间：', '曾經串流', '3天前的比赛'] },
  uk: { pages: ['uk-UA'], ages: [
    ['16 seconds ago', ['16 с тому', '16 секунд тому'], []],
    ['1 minute ago', ['1 хв тому', '1 хвилину тому'], ['Трансляція відбулася 1 хв тому', 'Трансляція відбулася 1 хвилину тому']],
    ['3 minutes ago', ['3 хв тому', '3 хвилини тому'], ['Трансляція відбулася 3 хв тому', 'Трансляція відбулася 3 хвилини тому']],
    ['1 hour ago', ['1 год тому', '1 годину тому'], ['Трансляція відбулася 1 год тому', 'Трансляція відбулася 1 годину тому']],
    ['7 hours ago', ['7 год тому', '7 годин тому'], ['Трансляція відбулася 7 год тому', 'Трансляція відбулася 7 годин тому']],
    ['1 day ago', ['1 дн. тому', '1 день тому'], ['Трансляція відбулася 1 дн. тому', 'Трансляція відбулася 1 день тому']],
    ['3 days ago', ['3 дн. тому', '3 дні тому'], ['Трансляція відбулася 3 дн. тому', 'Трансляція відбулася 3 дні тому']],
    ['6 days ago', ['6 дн. тому', '6 днів тому'], ['Трансляція відбулася 6 дн. тому', 'Трансляція відбулася 6 днів тому']],
    ['1 week ago', ['1 тиж. тому', '1 тиждень тому'], ['Трансляція відбулася 1 тиж. тому', 'Трансляція відбулася 1 тиждень тому']],
    ['2 weeks ago', ['2 тиж. тому', '2 тижні тому'], ['Трансляція відбулася 2 тиж. тому', 'Трансляція відбулася 2 тижні тому']],
    ['1 month ago', ['1 міс. тому', '1 місяць тому'], ['Трансляція відбулася 1 міс. тому', 'Трансляція відбулася 1 місяць тому']],
    ['3 months ago', ['3 міс. тому', '3 місяці тому'], ['Трансляція відбулася 3 міс. тому', 'Трансляція відбулася 3 місяці тому']],
    ['11 months ago', ['11 міс. тому', '11 місяців тому'], ['Трансляція відбулася 11 міс. тому', 'Трансляція відбулася 11 місяців тому']],
    ['1 year ago', ['1 р. тому', '1 рік тому'], ['Трансляція відбулася 1 р. тому', 'Трансляція відбулася 1 рік тому']],
    ['4 years ago', ['4 р. тому', '4 роки тому'], ['Трансляція відбулася 4 р. тому', 'Трансляція відбулася 4 роки тому']],
    ['8 years ago', ['8 р. тому', '8 років тому'], ['Трансляція відбулася 8 р. тому', 'Трансляція відбулася 8 років тому']],
  ], no: ['1,6\u00a0тис.', 'Дивляться: 117', 'Очікують на трансляцію: 24', 'Заплановано на 28.12.26, 03:00', '3 м тому', '3 год назад', 'Трансляція відбулася'] },
  bn: { pages: ['bn-BD'], ages: [
    ['16 seconds ago', ['16 সেকেন্ড আগে', '16 সেকেন্ড পূর্বে'], []],
    ['3 minutes ago', ['3 মিনিট আগে'], ['3 মিনিট আগে এ স্ট্রীম হয়েছে']],
    ['7 hours ago', ['7 ঘণ্টা আগে'], ['7 ঘণ্টা আগে এ স্ট্রীম হয়েছে']],
    ['3 days ago', ['3 দিন আগে'], ['3 দিন আগে এ স্ট্রীম হয়েছে']],
    ['2 weeks ago', ['2 সপ্তাহ আগে'], ['2 সপ্তাহ আগে এ স্ট্রীম হয়েছে']],
    ['3 months ago', ['3 মাস আগে'], ['3 মাস আগে এ স্ট্রীম হয়েছে']],
    ['4 years ago', ['4 বছর আগে', '4 বছর পূর্বে'], ['4 বছর আগে এ স্ট্রীম হয়েছে', '4 বছর পূর্বে এ স্ট্রীম হয়েছে']],
  ], no: ['1.1\u00a0লা', '117 জন দেখছেন', '24টি অপেক্ষায় রয়েছে', '28/12/26, 3:00 তারিখে লাইভ হবে', '3 জন আগে', 'এ স্ট্রীম হয়েছে'] },
  fil: { pages: ['fil-PH'], ages: [
    ['16 seconds ago', ['16 seg. ang nakalipas', '16 segundo ang nakalipas'], []],
    ['3 minutes ago', ['3 min. ang nakalipas', '3 minuto ang nakalipas'], ['Nai-stream 3 min. ang nakalipas', 'Nai-stream 3 minuto ang nakalipas']],
    ['7 hours ago', ['7 oras ang nakalipas'], ['Nai-stream 7 oras ang nakalipas']],
    ['3 days ago', ['3 araw ang nakalipas'], ['Nai-stream 3 araw ang nakalipas']],
    ['4 days ago', ['4 (na) araw ang nakalipas', '4 araw ang nakalipas'], ['Nai-stream 4 (na) araw ang nakalipas', 'Nai-stream 4 araw ang nakalipas']],
    ['2 weeks ago', ['2 linggo ang nakalipas'], ['Nai-stream 2 linggo ang nakalipas']],
    ['4 weeks ago', ['4 (na) linggo ang nakalipas', '4 linggo ang nakalipas'], ['Nai-stream 4 (na) linggo ang nakalipas', 'Nai-stream 4 linggo ang nakalipas']],
    ['3 months ago', ['3 buwan ang nakalipas'], ['Nai-stream 3 buwan ang nakalipas']],
    ['4 years ago', ['4 taon ang nakalipas'], ['Nai-stream 4 taon ang nakalipas']],
  ], no: ['174K', '117 ang nanonood', '24 ang naghihintay', 'Naka-iskedyul para sa 12/28/26, 3:00', '3 na ang nakalipas', 'Nai-stream', '4 (na) ang nakalipas'] },
  ms: { pages: ['ms-MY'], ages: [
    ['16 seconds ago', ['16 saat lalu'], []],
    ['3 minutes ago', ['3 min lalu', '3 minit lalu'], ['Distrim pada 3 min lalu', 'Distrim pada 3 minit lalu']],
    ['7 hours ago', ['7 jam lalu'], ['Distrim pada 7 jam lalu']],
    ['3 days ago', ['3 hari lalu'], ['Distrim pada 3 hari lalu']],
    ['2 weeks ago', ['2 mgu lalu', '2 minggu lalu'], ['Distrim pada 2 mgu lalu', 'Distrim pada 2 minggu lalu']],
    ['3 months ago', ['3 bln lalu', '3 bulan lalu'], ['Distrim pada 3 bln lalu', 'Distrim pada 3 bulan lalu']],
    ['4 years ago', ['4 thn lalu', '4 tahun lalu'], ['Distrim pada 4 thn lalu', 'Distrim pada 4 tahun lalu']],
  ], no: ['1.1J', '117 menonton', '24 menunggu', 'Dijadualkan pada 28/12/26, 3:00', '3 h lalu', '3 mgg lalu', 'Distrim pada'] },
  ro: { pages: ['ro-RO'], ages: [
    ['16 seconds ago', ['acum 16 sec.', 'acum 16 secunde'], []],
    ['3 minutes ago', ['acum 3 min.', 'acum 3 minute'], ['Transmis live acum 3 min.', 'Transmis live acum 3 minute']],
    ['42 minutes ago', ['acum 42 min.', 'acum 42 de minute'], ['Transmis live acum 42 min.', 'Transmis live acum 42 de minute']],
    ['1 hour ago', ['acum 1 h', 'acum 1 oră'], ['Transmis live acum 1 h', 'Transmis live acum 1 oră']],
    ['7 hours ago', ['acum 7 h', 'acum 7 ore'], ['Transmis live acum 7 h', 'Transmis live acum 7 ore']],
    ['21 hours ago', ['acum 21 h', 'acum 21 de ore'], ['Transmis live acum 21 h', 'Transmis live acum 21 de ore']],
    ['1 day ago', ['acum 1 zi'], ['Transmis live acum 1 zi']],
    ['3 days ago', ['acum 3 zile'], ['Transmis live acum 3 zile']],
    ['1 week ago', ['acum 1 săpt.', 'acum 1 săptămână'], ['Transmis live acum 1 săpt.', 'Transmis live acum 1 săptămână']],
    ['2 weeks ago', ['acum 2 săpt.', 'acum 2 săptămâni'], ['Transmis live acum 2 săpt.', 'Transmis live acum 2 săptămâni']],
    ['1 month ago', ['acum 1 lună'], ['Transmis live acum 1 lună']],
    ['3 months ago', ['acum 3 luni'], ['Transmis live acum 3 luni']],
    ['1 year ago', ['acum 1 an'], ['Transmis live acum 1 an']],
    ['4 years ago', ['acum 4 ani'], ['Transmis live acum 4 ani']],
    ['20 years ago', ['acum 20 de ani'], ['Transmis live acum 20 de ani']],
  ], no: ['3,6\u00a0mil.', '117 persoane vizionează', '24 așteaptă', 'Programat pentru 28.12.2026, 03:00', 'acum 3 m', 'acum 3 de', 'Transmis live acum'] },
};
// These write some ages the same way (Malay and Indonesian "3 hari lalu", Hong Kong and Japanese "3 日前").
const SHARED = { ms: 'id', id: 'ms', zh: 'ja', ja: 'zh' };

// British and Indian English, the same way. "wk" and "yr" are read only there.
const REGIONAL_ENGLISH = {
  pages: ['en-GB', 'en-IN'], ages: [
    ['1 second ago', ['1 sec ago', '1 second ago'], ['Streamed 1 sec ago']],
    ['16 seconds ago', ['16 sec ago', '16 seconds ago'], ['Streamed 16 sec ago']],
    ['1 minute ago', ['1 min ago', '1 minute ago'], ['Streamed 1 min ago']],
    ['3 minutes ago', ['3 min ago', '3 minutes ago'], ['Streamed 3 min ago']],
    ['1 hour ago', ['1 hr ago', '1 hour ago'], ['Streamed 1 hr ago']],
    ['7 hours ago', ['7 hr ago', '7 hours ago'], ['Streamed 7 hr ago']],
    ['1 day ago', ['1 day ago'], ['Streamed 1 day ago']],
    ['3 days ago', ['3 days ago'], ['Streamed 3 days ago']],
    ['1w ago', ['1 wk ago', '1 week ago', ' 1\u00a0wk ago\n'], ['Streamed 1 wk ago']],
    ['2 weeks ago', ['2 wk ago', '2 weeks ago', '2w ago'], ['Streamed 2 wk ago', 'Streamed 2 weeks ago']],
    ['1 month ago', ['1 mo ago', '1 month ago'], ['Streamed 1 mo ago']],
    ['3 months ago', ['3 mo ago', '3 months ago'], ['Streamed 3 mo ago']],
    ['1y ago', ['1 yr ago', '1 year ago'], ['Streamed 1 yr ago']],
    ['4 years ago', ['4 yr ago', '4 years ago', '4y ago'], ['Streamed 4 yr ago']],
    ['12 years ago', ['12 yr ago'], ['Streamed 12 yr ago']],
  ],
  no: ['2 wks ago', '3 yrs ago', '2 wk. ago', '1 yr. ago', '2wk ago', '2 wk', '1 yr', 'wk ago', '2 wkd ago', '1 yrago', '-1 yr ago', '1.5 yr ago',
    'in 2 wk', 'Premieres 2 wk ago', 'Scheduled for 1 yr ago', 'Streamed 2 wk ago: the match', 'My 1 yr ago', '2 wk ago today', '1.2M', '2 wk views'],
};
const ONLY_REGIONAL = ['1 wk ago', '2 wk ago', '1 yr ago', '4 yr ago', 'Streamed 2 wk ago', 'Streamed 1 yr ago', 'Premiered 1 yr ago'];

async function checkLanguages(browser) {
  const results = [];
  const check = (test, got, expect) => results.push({
    test, ok: JSON.stringify(got) === JSON.stringify(expect), got: JSON.stringify(got), expect: JSON.stringify(expect) });
  const settle = (page) => page.evaluate(() => new Promise((done) =>
    requestAnimationFrame(() => requestAnimationFrame(done))));
  const open = async (lang, body, sync = {}) => {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
    await loadWithContentScript(page, ROW_URL, body.replace(/<html[^>]*>/, lang === null ? '<html>' : `<html lang="${lang}">`),
      { cardWidth: 200, ...sync });
    return page;
  };
  // The words themselves. One page, switched from language to language.
  const words = await open('en', '<!doctype html><html><body></body></html>');
  const minutes = (lang, texts) => words.evaluate(([l, list]) => {
    if (l === null) document.documentElement.removeAttribute('lang');
    else document.documentElement.lang = l;
    return list.map((t) => ageInMinutes(t));
  }, [lang, texts]);
  const read = async (lang, texts) => (await minutes(lang, texts)).filter((a) => a !== null);
  for (const [code, { pages, ages, no }] of Object.entries(LANGUAGES)) {
    const same = await minutes('en', ages.map(([en]) => en));
    for (const lang of pages) {
      for (const [i, [en, plain, streamed]] of ages.entries()) {
        const texts = [...plain, ...streamed];
        check(`${lang}: ${en}: ${texts.join(' | ')}`, await minutes(lang, texts), texts.map(() => same[i]));
      }
      check(`${lang}: other texts are not ages`, await read(lang, no), []);
    }
    const others = Object.entries(LANGUAGES).filter(([c]) => c !== code && c !== SHARED[code]).flatMap(([, l]) => l.ages.flatMap(([, p]) => p));
    check(`${code}: no other language's ages are read`, await read(pages[0], others), []);
    if (SHARED[code]) {
      const texts = LANGUAGES[SHARED[code]].ages.flatMap(([en, plain]) => plain.map((t) => [en, t]));
      const [ours, theirs] = [await minutes(pages[0], texts.map(([, t]) => t)), await minutes('en', texts.map(([en]) => en))];
      check(`${code}: what it shares with ${SHARED[code]} means the same`,
        [ours.some((a) => a !== null), texts.filter((_, i) => ours[i] !== null && ours[i] !== theirs[i])], [true, []]);
    }
  }
  const all = Object.values(LANGUAGES).flatMap(({ ages }) => ages.flatMap(([, p, s]) => [...p, ...s]));
  for (const lang of ['sv-SE', 'el', 'constructor']) {
    check(`${lang}: unknown language is left alone`, await read(lang, [...all, '3 days ago']), []);
  }
  for (const lang of ['en', 'en-US', 'en-GB', 'en-IN', 'EN-us', null]) {
    check(`${lang || 'no language'}: English as before`, await minutes(lang, AGE_CASES.map(([t]) => t)), AGE_CASES.map(([, age]) => age));
    check(`${lang || 'no language'}: English reads nothing else`, await read(lang, all), []);
  }

  const american = await minutes('en-US', REGIONAL_ENGLISH.ages.map(([en]) => en));
  for (const lang of [...REGIONAL_ENGLISH.pages, 'en-gb']) {
    for (const [i, [en, plain, streamed]] of REGIONAL_ENGLISH.ages.entries()) {
      const texts = [...plain, ...streamed];
      check(`${lang}: ${en}: ${texts.join(' | ')}`, await minutes(lang, texts), texts.map(() => american[i]));
    }
    check(`${lang}: near misses are not ages`, await read(lang, REGIONAL_ENGLISH.no), []);
    check(`${lang}: past streams`, await words.evaluate((list) => list.map((t) => isPastStream(t)), ONLY_REGIONAL),
      [false, false, false, false, true, true, false]);
  }
  for (const lang of ['en', 'en-US', 'EN-us', 'en-AU', null, 'es-ES', 'id-ID', 'sv-SE']) {
    check(`${lang || 'no language'}: "wk" and "yr" are left alone, as before`, await read(lang, ONLY_REGIONAL), []);
  }
  // The age row's own buttons, on ages that only these pages write.
  for (const lang of REGIONAL_ENGLISH.pages) {
    const page = await open(lang, rowPage(false).replace(rowSection(ROW_AGES), rowSection(['2 wk ago', '3 wk ago', '1 yr ago', 'Streamed 4 yr ago', '3 days ago', ''])));
    const count = async (name) => {
      await page.getByRole('button', { name, exact: true }).click();
      return page.evaluate(() => [...document.querySelectorAll('ytd-video-renderer')].filter((c) => getComputedStyle(c).display === 'none').length);
    };
    check(`${lang}: the age row hides`, [await count('Week'), await count('Month'), await count('Year'), await count('Any')], [4, 2, 1, 0]);
    await page.context().close();
  }

  // Right to left: the row's English still reads "2 hidden", not "hidden 2", and it starts on the right.
  const rtl = await open('ar', rowPage(false).replace('<body', '<head><meta charset="utf-8"></head><body').replace(rowSection(ROW_AGES), rowSection(['قبل سنتين', 'خلال 3 أشهر', 'قبل يومين'])), { maxAgeDays: 7 });
  await rtl.evaluate(() => { document.documentElement.dir = 'rtl'; });
  check('right to left: the row reads the right way', await rtl.evaluate(() => {
    const count = document.querySelector('.yt-grid-age-count');
    const at = (from, to) => { const r = document.createRange(); r.setStart(count.firstChild, from); r.setEnd(count.firstChild, to); return r.getBoundingClientRect().left; };
    const [first, second] = document.querySelectorAll('.yt-grid-age');
    return [count.textContent, at(0, 1) < at(2, 8), first.getBoundingClientRect().left > second.getBoundingClientRect().left];
  }), ['2 hidden', true, true]);
  await rtl.context().close();

  // The grid, signed in and signed out: Week, Newest first, a second batch, off.
  const hiddenNames = (page) => page.evaluate(() => [...document.querySelectorAll('[data-test]')]
    .filter((el) => el.dataset.test.startsWith('x') && getComputedStyle(el).display === 'none').map((el) => el.dataset.test));
  const boxes = (page) => page.evaluate(() => [...document.querySelectorAll('[data-test]')].map((el) => {
    const r = el.getBoundingClientRect();
    return [el.dataset.test, r.left, r.top, r.width, r.height, el.style.order, el.style.display];
  }));
  const inOrder = (page) => page.evaluate(() => [...document.querySelectorAll('[data-test^="x"]')]
    .map((el) => ({ name: el.dataset.test, r: el.getBoundingClientRect() })).filter(({ r }) => r.height > 0)
    .sort((a, b) => a.r.top - b.r.top || a.r.left - b.r.left).map(({ name }) => name));
  const british = REGIONAL_ENGLISH.pages.map((lang) => ({ ...REGIONAL_ENGLISH, pages: [lang] }));
  const grids = [...Object.values(LANGUAGES), ...british].flatMap((l) => Object.keys(ORDER_CARDS).map((file) => [l, file]));
  const checkGrid = async ([{ pages, ages }, file]) => {
    const t = (name) => `${pages[0]}, ${file}: ${name}`;
    const card = ORDER_CARDS[file];
    const text = (en, streamed) => ages.find(([e]) => e === en)[streamed ? 2 : 1][0];
    const sec = (list) => section(list.map(([n, a]) => card(n, a)).join(''));
    const html = fs.readFileSync(path.join(__dirname, 'fixtures', file), 'utf8').replace(/<\/ytd-item-section-renderer>/,
      '</ytd-item-section-renderer>' + sec([['xyear', text('4 years ago')], ['xday', text('3 days ago')], ['xlive', ''],
        ['xmonthStream', text('3 months ago', true)], ['xhour', text('7 hours ago')], ['xmin', text('3 minutes ago')]]));
    const page = await open(pages[0], html);
    const before = await boxes(page);
    await page.evaluate(() => chrome.storage.sync.set({ maxAgeDays: 7 }));
    check(t('Week hides'), await hiddenNames(page), ['xyear', 'xmonthStream']);
    check(t('the count'), await page.evaluate(() => document.querySelector('.yt-grid-age-count').textContent), '2 hidden');
    await page.evaluate(() => chrome.storage.sync.set({ maxAgeDays: 0, order: 'newest' }));
    check(t('newest first'), await inOrder(page), ['xmin', 'xhour', 'xday', 'xmonthStream', 'xyear', 'xlive']);
    await page.evaluate(() => chrome.storage.sync.set({ order: 'youtube' }));
    check(t('off again: the same layout'), await boxes(page), before);
    await page.evaluate(() => chrome.storage.sync.set({ maxAgeDays: 7, order: 'newest' }));
    await page.evaluate((h) => document.querySelector('ytd-section-list-renderer > #contents').insertAdjacentHTML('beforeend', h),
      sec([['x2week', text('2 weeks ago')], ['x2hour', text('7 hours ago', true)]]));
    await settle(page);
    check(t('a second batch'), [await hiddenNames(page), await inOrder(page)],
      [['xyear', 'xmonthStream', 'x2week'], ['xmin', 'xhour', 'x2hour', 'xday', 'xlive']]);
    check(t('no endless updates'), await page.evaluate(() => new Promise((done) => {
      let n = 0;
      new MutationObserver((m) => { n += m.length; }).observe(document.documentElement, { childList: true, subtree: true, attributes: true });
      setTimeout(() => done(n), 300);
    })), 0);
    await page.context().close();
  };
  // Four at a time: quicker, without filling the memory with pages.
  await Promise.all([1, 2, 3, 4].map(async () => { while (grids.length) await checkGrid(grids.shift()); }));
  return results;
}

// Hide Shorts and Hide suggestion shelves, on fixtures/shelves.html.
async function checkKinds(browser) {
  const results = [];
  const check = (test, got, expect) => results.push({
    test, ok: JSON.stringify(got) === JSON.stringify(expect), got: JSON.stringify(got), expect: JSON.stringify(expect) });
  const html = fs.readFileSync(path.join(__dirname, 'fixtures', 'shelves.html'), 'utf8');
  const open = async (sync, body = html) => {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
    await loadWithContentScript(page, ROW_URL, body, { cardWidth: 200, ...sync });
    return page;
  };
  const set = (page, sync) => page.evaluate((s) => chrome.storage.sync.set(s), sync);
  const boxes = (page) => page.evaluate(() => [...document.querySelectorAll('[data-test], [data-inner]')].map((el) => {
    const r = el.getBoundingClientRect();
    return [el.dataset.test || 'inner', r.left, r.top, r.width, r.height];
  }));
  const hidden = (page) => page.evaluate(() => [...document.querySelectorAll('[data-test]')]
    .filter((el) => getComputedStyle(el).display === 'none').map((el) => el.dataset.test));
  const kinds = [...html.matchAll(/data-test="([^"]+)" data-kind="([^"]+)"/g)].map((m) => ({ name: m[1], kind: m[2] }));
  const of = (...want) => kinds.filter((k) => want.includes(k.kind)).map((k) => k.name);
  // Rows of the grid, top to bottom, as gaps between one row's end and the next's start.
  const gaps = (page) => page.evaluate(() => {
    const rows = new Map();
    document.querySelectorAll('[data-test]').forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.height) rows.set(r.top, r.bottom);
    });
    const list = [...rows].sort((a, b) => a[0] - b[0]);
    return [...new Set(list.slice(1).map(([top], i) => Math.round(top - list[i][1])))];
  });

  check('fixture has every kind', [of('shorts').length, of('shelf').length, of('keep').length], [7, 4, 8]);
  const page = await open({});
  const before = await boxes(page);
  check('both off by default', await hidden(page), []);
  for (const [name, sync, expect] of [
    ['Shorts', { hideShorts: true, hideShelves: false }, of('shorts')],
    ['shelves', { hideShorts: false, hideShelves: true }, of('shelf')],
    ['both', { hideShorts: true, hideShelves: true }, of('shorts', 'shelf')],
  ]) {
    await set(page, sync);
    check(`hide ${name}`, await hidden(page), expect);
    check(`hide ${name}: no empty bands`, await gaps(page), [16]);
    if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, `hide-${name}.png`) });
  }
  check('hide both: the videos and the playlist fill the first rows', await page.evaluate(() => {
    const tops = [...document.querySelectorAll('[data-kind="keep"]')].filter((el) => !/channel|ad/i.test(el.dataset.test)).map((el) => el.getBoundingClientRect());
    return [new Set(tops.map((r) => r.top)).size, tops.filter((r) => r.top === tops[0].top).length];
  }), [2, 4]);
  check('chapter row stays', await page.evaluate(() => getComputedStyle(
    document.querySelector('[data-test="video-with-chapters"] ytd-horizontal-card-list-renderer')).display !== 'none'), true);
  await set(page, { hideShorts: false, hideShelves: false });
  check('off again: the same layout', await boxes(page), before);
  check('saved settings are used on load', await hidden(await open({ hideShorts: true, hideShelves: true })), of('shorts', 'shelf'));

  // The age row's count. Month hides video-named-shorts (3y); the shelf (5y) and
  // the single Short (2y) are old too, but are already gone.
  const count = (p) => p.evaluate(() => document.querySelector('.yt-grid-age-count').textContent);
  const aged = await open({ maxAgeDays: 30 });
  check('age count with both off', await count(aged), '3 hidden');
  await set(aged, { hideShorts: true });
  check('age count leaves out hidden Shorts', await count(aged), '2 hidden');
  await set(aged, { hideShelves: true });
  check('age count leaves out hidden shelves', await count(aged), '1 hidden');
  await aged.getByRole('button', { name: 'Show hidden videos' }).click();
  check('Show brings back old videos, not Shorts or shelves', await hidden(aged), of('shorts', 'shelf'));

  // Results that load later, with Newest first on as well.
  await set(aged, { order: 'newest' });
  await aged.evaluate(() => {
    const more = document.querySelector('[data-test="grid-shelf-shorts"]').cloneNode(true);
    more.dataset.test = 'late-shelf';
    document.querySelector('#contents.ytd-item-section-renderer').append(more);
  });
  check('a shelf that loads later is hidden', (await hidden(aged)).includes('late-shelf'), true);

  const alone = await open({ hideShorts: true, hideShelves: true }, html.replace(/ytd-section-list-renderer/g, 'x-list'));
  check('per-section grid', await hidden(alone), of('shorts', 'shelf'));

  const home = fs.readFileSync(path.join(__dirname, 'fixtures', 'ages-home.html'), 'utf8')
    .replace('</body>', '<ytd-rich-item-renderer data-test="home-short"><a href="/shorts/SHORT000010">s</a></ytd-rich-item-renderer></body>');
  const homes = [];
  for (const on of [false, true]) homes.push(await boxes(await open({ hideShorts: on, hideShelves: on }, home)));
  check('home page unchanged', [homes[0].length > 0, homes[1]], [true, homes[0]]);
  return results;
}

// Length and views filters (content.js), on both layout fixtures and the home
// page. The badge markup in the first card kind is YouTube's own (live
// signed-out search, 2026-12-24); the lockup's follows yt-dlp's reading of the
// page data, since no lockup video turned up in that search.
const LENGTH_CASES = [['11:03', 663], ['0:13', 13], ['1:35:33', 5733], ['100:00:01', 360001], [' 4:10\n', 250],
  ...['LIVE', 'SHORTS', 'New', '4K', 'CC', '', '22 videos', 'Upcoming', '3', '16:9 test', 'at 4:10'].map((t) => [t, null])];
const VIEW_CASES = { // [text, count, or null when unreadable]
  en: [['1.2K', 1200], ['3M', 3e6], ['1.1B', 1.1e9], ['223', 223], ['1,234', 1234], ['1,234,567 views', 1234567], ['28K views', 28000],
    ['No views', 0], ['1 view', 1], ['1.5L views', 150000], ['12,34,567 views', 1234567], ['2Cr', 2e7],
    ...['913 watching', '12 waiting', '3d ago', '10h ago', 'Streamed 4y ago', 'NASA', '3 Doors Down', '1.2', '', 'views', 'LIVE', '4K video'].map((t) => [t, null])],
  es: [['1,2 M', 1.2e6], ['1.2 M', 1.2e6], ['45 mil', 45000], ['1.234', 1234], ['1,2 M de visualizaciones', 1.2e6], ['3 vistas', 3], ['1234 M', 1.234e9], ['12 usuarios', null]],
  pt: [['1,2 mi', 1.2e6], ['45 mil visualizações', 45000], ['2 bi', 2e9], ['1,5 mi de visualizações', 1.5e6]],
  fr: [['1,2 k', 1200], ['1,2\u00a0M de vues', 1.2e6], ['12\u202f345 vues', 12345], ['2 Md', 2e9]],
  de: [['1,2 Mio.', 1.2e6], ['12.345 Aufrufe', 12345], ['1,2 Mio. Aufrufe', 1.2e6], ['3 Mrd.', 3e9]],
  hi: [['1.2 लाख', 120000], ['45 हज़ार', 45000], ['2 क॰', 2e7]],
  ja: [['1.2万', 12000], ['1.2万回視聴', 12000], ['3億 回視聴', 3e8], ['123', 123]],
  id: [['1,2 jt', 1.2e6], ['45 rb x ditonton', 45000], ['2 M', 2e9]],
  th: [['1.2 หมื่น', 12000], ['1.2 หมื่นล้าน', 1.2e10], ['ดูอยู่ 1.3 พัน คน', null], ['1.2万', null]],
  zh: [['1.2万', 12000], ['1.2萬', 12000], ['2億', 2e8], ['2 亿', 2e8], ['8.1K 人正在觀看', null], ['704人正在观看', null], ['1.2천', null]],
  uk: [['1 мільярд переглядів', 1e9], ['Дивляться: 1,3 тис.', null], ['704 глядачі', null]],
  bn: [['1,15,377টি ভিউ', 115377], ['45 হা', 45000], ['2.6 হা জন দেখছেন', null], ['24টি', null]],
  fil: [['174 na libo panonood', 174000], ['1 panonood', 1], ['2.4K ang nanonood', null], ['5 na', null], ['2.4 na libo ang nanonood', null]],
  ms: [['1.2J', 1.2e6], ['2B', 2e9], ['1.2 jt', null], ['8.1K menonton', null]],
  ro: [['445 de mii de vizionări', 445000], ['1 vizionare', 1], ['1,2 mil', null], ['3 de', null], ['1,3 K persoane vizionează', null]],
  sv: [['1.2만', null], ['123', null]],
};
// [name, length badge, views, age]
const LIMIT_CARDS = [
  ['short-few', '3:00', '900', '2d ago'], ['short-many', '3:59', '1.2M', '1y ago'], ['mid-few', '11:03', '1.2K', '3d ago'],
  ['mid-many', '20:00', '28K', '5y ago'], ['long-many', '1:35:33', '3M', '1d ago'], ['long-few', '2:08:28', 'No views', '1h ago'],
  ['exactly-20', '20:00', '1,000 views', '1h ago'],
  ['live', 'LIVE', '100 watching', ''], ['upcoming', 'Upcoming', '12 waiting', ''], ['unreadable', '', 'Members only', '2d ago'],
];
const badge = (text) => (text ? `<badge-shape class="ytBadgeShapeHost" role="img"><div class="ytBadgeShapeIcon" aria-hidden="true"></div>
  <div class="ytBadgeShapeText" aria-hidden="true">${text}</div></badge-shape>` : '');
const limitLink = (name) => `<a href="https://www.youtube.com/watch?v=${name.padEnd(11, '_')}">${name}</a>`;
const lockup = (name, length, views, age, extra = '') => `<div class="ytLockupViewModelHorizontal"><div class="ytLockupViewModelContentImage">
  <yt-thumbnail-overlay-badge-view-model><yt-thumbnail-badge-view-model>${badge(length)}</yt-thumbnail-badge-view-model></yt-thumbnail-overlay-badge-view-model>${extra}</div>
  <div class="ytLockupViewModelMetadata">${limitLink(name)}
  <div class="ytContentMetadataViewModelMetadataRow"><span class="ytContentMetadataViewModelMetadataText">1975</span></div>
  <div class="ytContentMetadataViewModelMetadataRow">${[views, age].filter(Boolean).map((t) => `<span class="ytContentMetadataViewModelMetadataText">${t}</span>`).join('')}</div></div></div>`;
const LIMIT_KINDS = {
  'signed-in.html': (name, length, views, age) => `<ytd-video-renderer data-limit="${name}"><ytd-thumbnail>
    <ytd-thumbnail-overlay-time-status-renderer><ytd-badge-supported-renderer>${badge(length)}</ytd-badge-supported-renderer></ytd-thumbnail-overlay-time-status-renderer></ytd-thumbnail>
    ${limitLink(name)}${[views, age].filter(Boolean).map((t) => `<span class="inline-metadata-item">${t}</span>`).join('')}
    <ytd-badge-supported-renderer>${badge('4K')}</ytd-badge-supported-renderer></ytd-video-renderer>`,
  'signed-out.html': (name, ...rest) => `<yt-lockup-view-model data-limit="${name}">${lockup(name, ...rest)}</yt-lockup-view-model>`,
  home: (name, ...rest) => `<ytd-rich-item-renderer data-limit="${name}"><yt-lockup-view-model>${lockup(name, ...rest)}</yt-lockup-view-model></ytd-rich-item-renderer>`,
};

async function checkLimits(browser) {
  const results = [];
  const check = (test, got, expect) => results.push({
    test, ok: JSON.stringify(got) === JSON.stringify(expect), got: JSON.stringify(got), expect: JSON.stringify(expect) });
  const settle = (page) => page.evaluate(() => new Promise((done) =>
    requestAnimationFrame(() => requestAnimationFrame(done))));
  const set = (page, sync) => page.evaluate((s) => chrome.storage.sync.set(s), sync);
  const hidden = (page) => page.evaluate(() => [...document.querySelectorAll('[data-limit]')]
    .filter((el) => getComputedStyle(el).display === 'none').map((el) => el.dataset.limit));
  const row = (page) => page.evaluate(() => ['.yt-grid-age-count', '.yt-grid-age-toggle']
    .map((sel) => document.querySelector(sel)).map((el) => (el.hidden ? '' : el.textContent)));
  const OFF = { shorterThan: 0, longerThan: 0, minViews: 0, maxAgeDays: 0 };

  for (const [file, card] of Object.entries(LIMIT_KINDS)) {
    const t = (name) => `${file.replace('.html', '')}: ${name}`;
    const onSearch = file !== 'home';
    const cards = LIMIT_CARDS.map((c) => card(...c)).join('');
    // A shelf with a short video in it, and a playlist that links to one: not single videos.
    const traps = onSearch ? `<ytd-shelf-renderer data-limit="shelf">${card('inner', '0:30', '3', '2d ago').replace('data-limit', 'data-in')}</ytd-shelf-renderer>
      <yt-lockup-view-model data-limit="playlist">${lockup('list', '0:30', '3 views', '2d ago', '<yt-collections-stack></yt-collections-stack>')}</yt-lockup-view-model>` : '';
    const html = onSearch
      ? fs.readFileSync(path.join(__dirname, 'fixtures', file), 'utf8')
        .replace(/<\/ytd-item-section-renderer>/, `</ytd-item-section-renderer>${section(cards + traps)}`)
      : `<!doctype html><html lang="en"><body><ytd-rich-grid-renderer>${cards}</ytd-rich-grid-renderer></body></html>`;
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
    await loadWithContentScript(page, onSearch ? ROW_URL : 'https://www.youtube.com/', html, { cardWidth: 200 });
    const boxes = () => page.evaluate(() => [...document.querySelectorAll('[data-limit], [data-test]')].map((el) => {
      const r = el.getBoundingClientRect();
      return [r.left, r.top, r.width, r.height, el.style.order];
    }));

    if (file === 'signed-in.html') {
      check('lengths', await page.evaluate((c) => c.map(([text]) => lengthInSeconds(text)), LENGTH_CASES), LENGTH_CASES.map((c) => c[1]));
      for (const [language, cases] of Object.entries(VIEW_CASES)) {
        check(`views, ${language}`, await page.evaluate(([c, l]) => c.map(([text]) => viewsInText(text, l)?.count ?? null), [cases, language]),
          cases.map((c) => c[1]));
      }
      // The texts YouTube showed in each language, on both kinds of card, under a
      // title and a channel name that look like counts.
      const { about, ...live } = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'views-by-language.json'), 'utf8'));
      for (const [language, { card, written }] of Object.entries(live)) {
        const read = await page.evaluate(([card, written, language]) => {
          const old = document.documentElement.lang;
          document.documentElement.lang = language;
          const lockup = (...rows) => rows.map((r) => `<div class="ytContentMetadataViewModelMetadataRow">${r.map((t) => `<span class="ytContentMetadataViewModelMetadataText">${t}</span>`).join('')}</div>`).join('');
          const result = (...texts) => `<ytd-channel-name>${texts[0][0]}</ytd-channel-name>${texts.slice(1).flat().map((t) => `<span class="inline-metadata-item">${t}</span>`).join('')}`;
          const answer = [lockup, result].map((layout) => {
            const views = (...rows) => {
              const el = document.createElement('div');
              el.innerHTML = `<h3>${card[2][0]}</h3>${layout([card[2][0]], ...rows)}`;
              return viewsOf(el);
            };
            return [card.map(([text, age]) => views([text, age])), written.map(([text]) => views([text])), views([card[0][1]])];
          });
          document.documentElement.lang = old;
          return answer;
        }, [card, written, language]);
        const expected = [card.map((c) => c[2]), written.map((c) => c[1]), null];
        check(`views, ${language}: YouTube's own texts, and never a title or channel name`, read, [expected, expected]);
      }
    }

    check(t('off by default'), await hidden(page), []);
    const before = await boxes();
    const cases = [
      ['shorter than 20', { shorterThan: 20 }, ['mid-many', 'long-many', 'long-few', 'exactly-20']],
      ['longer than 20', { longerThan: 20 }, ['short-few', 'short-many', 'mid-few', 'mid-many', 'exactly-20']],
      ['between 4 and 20', { longerThan: 4, shorterThan: 20 }, ['short-few', 'short-many', 'mid-many', 'long-many', 'long-few', 'exactly-20']],
      ['at least 1,000 views', { minViews: 1000 }, ['short-few', 'long-few']],
      ['at least 1 view', { minViews: 1 }, ['long-few']],
      ['length and views', { longerThan: 4, minViews: 1200 }, ['short-few', 'short-many', 'long-few', 'exactly-20']],
      ['with a 30-day limit', { minViews: 1000, maxAgeDays: 30 }, ['short-few', 'short-many', 'mid-many', 'long-few']],
      ['unreadable settings are off', { minViews: -5, shorterThan: null, longerThan: 'x' }, []],
    ];
    for (const [name, sync, expect] of cases) {
      await set(page, { ...OFF, ...sync });
      check(t(name), await hidden(page), expect);
      // Counted once each, also when two filters hide the same video.
      if (onSearch && expect.length) check(t(`${name}: count`), await row(page), [`${expect.length} hidden`, 'Show']);
    }
    await set(page, OFF);
    check(t('off again: the page is as before'), await boxes(), before);
    if (!onSearch) continue;
    check(t('off again: no count'), await row(page), ['', '']);

    await set(page, { ...OFF, minViews: 1000 });
    await page.getByRole('button', { name: 'Show hidden videos' }).click();
    check(t('Show'), [await hidden(page), await row(page)], [[], ['2 filtered shown', 'Hide']]);
    await set(page, { minViews: 1200 });
    check(t('a new limit hides again'), await row(page), ['3 hidden', 'Show']);

    // A second batch, an item YouTube wraps in another element, and no loop.
    await page.evaluate((more) => document.querySelector('ytd-section-list-renderer > #contents').insertAdjacentHTML('beforeend', more),
      section(card('more-few', '5:00', '12', '1d ago') + card('more-many', '5:00', '12K', '1d ago') +
        `<div data-limit="wrapper">${card('wrapped', '5:00', '7', '1d ago').replace('data-limit', 'data-in')}</div>`));
    await settle(page);
    check(t('second batch'), (await hidden(page)).slice(-2), ['more-few', 'wrapper']);
    check(t('second batch: count'), await row(page), ['5 hidden', 'Show']);
    check(t('no endless updates'), await page.evaluate(() => new Promise((done) => {
      let n = 0;
      new MutationObserver((m) => { n += m.length; }).observe(document.body, { childList: true, subtree: true });
      setTimeout(() => done(n), 300);
    })), 0);

    // The badge can arrive after the card.
    await set(page, { ...OFF, longerThan: 4 });
    await page.evaluate((b) => { document.querySelector('[data-limit="unreadable"]').insertAdjacentHTML('beforeend', b); }, badge('0:41'));
    await settle(page);
    check(t('a badge that arrives late'), (await hidden(page)).includes('unreadable'), true);

    // Newest first still sorts what is left, and the Hide button isn't counted.
    await set(page, { ...OFF, minViews: 1200, order: 'newest' });
    const order = await page.evaluate(() => ['long-many', 'mid-few', 'short-many', 'mid-many']
      .map((n) => document.querySelector(`[data-limit="${n}"]`).getBoundingClientRect()).map((r) => [r.top, r.left]));
    check(t('with Newest first'), order, [...order].sort((a, b) => a[0] - b[0] || a[1] - b[1]));
    const count = (await row(page))[0];
    await page.evaluate(() => document.querySelector('[data-limit="mid-many"] > .yt-grid-hide').click());
    check(t('with the Hide button'), [(await hidden(page)).includes('mid-many'), (await row(page))[0]], [true, count]);
    await set(page, { hideShorts: true, hideShelves: true });
    check(t('with Hide Shorts and shelves'), [(await hidden(page)).includes('shelf'), (await row(page))[0]], [true, count]);
    if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, `limits-${file}.png`) });
  }
  return results;
}

// Hide channel (content.js, grid.css, popup), on both search layouts and the home page.
const CHANNEL_KINDS = {
  'signed-in.html': (name, byline, more = '') => `<ytd-video-renderer data-ch="${name}">${more}<a href="/watch?v=${name.padEnd(11, '_')}">${name}</a>
    ${byline}<span class="inline-metadata-item">2d ago</span></ytd-video-renderer>`,
  'signed-out.html': (name, byline, more = '') => `<yt-lockup-view-model data-ch="${name}">${more}<a href="/watch?v=${name.padEnd(11, '_')}">${name}</a>
    ${byline}<span class="ytContentMetadataViewModelMetadataText">2d ago</span></yt-lockup-view-model>`,
  home: (name, byline, more = '') => `<ytd-rich-item-renderer data-ch="${name}"><yt-lockup-view-model>${more}<a href="/watch?v=${name.padEnd(11, '_')}">${name}</a>
    ${byline}<span class="ytContentMetadataViewModelMetadataText">2d ago</span></yt-lockup-view-model></ytd-rich-item-renderer>`,
};
const by = (href, name) => `<a href="${href}"><img></a><a href="${href}">${name}</a>`;
const ID = '/channel/UCabcdefghijKLMNOPQRSTUV';
const CHANNEL_CARDS = [
  ['a1', by('/@Alpha', 'Alpha')],
  ['b1', by('/@beta', 'Beta')],
  ['a2', by('https://www.youtube.com/@alpha/videos?x=1', 'Alpha')], // another way to write the same link
  ['same-name', by('/@alpha2', 'Alpha')],
  ['id1', by(ID, 'By ID')],
  ['id-case', by(ID.toLowerCase().replace('/channel/uc', '/channel/UC'), 'By ID')],
  ['uni', by('/@%E3%83%86%E3%82%B9%E3%83%88', 'テスト')],
  ['both', by('/@beta', 'Beta') + by('/@alpha', 'Alpha')], // a video by two channels, both linked
  ['collab', '<a href="/@alpha"><img></a><span>Alpha and Beta</span>'], // as signed-out search shows it
  ['none', '<span>Alpha</span>'],
  ['title', '<a href="/watch?v=title______">@alpha is /@alpha</a>' + by('/@beta', 'Beta')],
];

async function checkChannels(browser) {
  const results = [];
  const check = (test, got, expect) => results.push({
    test, ok: JSON.stringify(got) === JSON.stringify(expect), got: JSON.stringify(got), expect: JSON.stringify(expect) });
  const settle = (page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  const hidden = (page) => page.evaluate(() => [...document.querySelectorAll('[data-ch]')]
    .filter((el) => el.getClientRects().length === 0).map((el) => el.dataset.ch));
  const press = (page, name) => page.evaluate((n) => document.querySelector(`[data-ch="${n}"] > .yt-grid-hide-channel`).click(), name);
  const saved = (page) => page.evaluate(() => new Promise((done) => chrome.storage.local.get({}, done)));
  const ALPHA = ['a1', 'a2', 'both', 'collab'];

  await Promise.all(Object.entries(CHANNEL_KINDS).map(async ([file, card]) => {
    const t = (name) => `${file.replace('.html', '')}: ${name}`;
    const onSearch = file !== 'home';
    const cards = CHANNEL_CARDS.map((c) => card(...c)).join('');
    const inner = (name, byline) => card(name, byline);
    const more = !onSearch ? '' : `<x-wrapper data-ch="wrapper">${card('a-wrapped', by('/@alpha', 'Alpha'))}</x-wrapper>
      <ytd-channel-renderer data-ch="a-channel"><a href="/@alpha">Alpha</a></ytd-channel-renderer>
      <ytd-playlist-renderer data-ch="a-playlist"><a href="/watch?v=PL1________&list=x">List</a><a href="/@alpha">Alpha</a></ytd-playlist-renderer>
      <ytd-shelf-renderer data-ch="mixed-shelf">${inner('a-shelf', by('/@alpha', 'Alpha'))}${inner('b-shelf', by('/@beta', 'Beta'))}</ytd-shelf-renderer>
      <grid-shelf-view-model data-ch="a-shelf-only">${inner('a-only', by('/@alpha', 'Alpha'))}</grid-shelf-view-model>
      <ytd-ad-slot-renderer data-ch="ad">${inner('a-ad', by('/@alpha', 'Alpha'))}</ytd-ad-slot-renderer>`;
    const html = onSearch ? fs.readFileSync(path.join(__dirname, 'fixtures', file), 'utf8')
      .replace(/<\/ytd-item-section-renderer>/, `</ytd-item-section-renderer>${section(cards + more)}`)
      : `<!doctype html><html lang="en"><head><meta charset="utf-8"><style>ytd-rich-item-renderer { display: block; height: 100px; }</style></head><body><ytd-rich-grid-renderer>${cards}</ytd-rich-grid-renderer></body></html>`;
    const extra = onSearch ? ['wrapper', 'a-wrapped', 'a-channel', 'a-playlist', 'a-shelf', 'a-shelf-only', 'a-only'] : [];
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
    await loadWithContentScript(page, onSearch ? ROW_URL : 'https://www.youtube.com/', html, { cardWidth: 200 });
    const boxes = () => page.evaluate(() => [...document.querySelectorAll('[data-ch], [data-test]')].map((el) => {
      const r = el.getBoundingClientRect();
      return [r.left, r.top, r.width, r.height, el.getAttribute('style')];
    }));

    check(t('nothing hidden at first'), await hidden(page), []);
    check(t('a button on each video with a channel link, not on ads'), await page.evaluate(() =>
      [...document.querySelectorAll('[data-ch]')].filter((el) => !el.querySelector(':scope > .yt-grid-hide-channel') && el.querySelector(':scope > .yt-grid-hide'))
        .map((el) => el.dataset.ch)), onSearch ? ['none', 'a-ad'] : ['none']);
    const before = await boxes();

    await press(page, 'a1');
    check(t('hides the channel, not one with the same name'), await hidden(page), [...ALPHA, ...extra]);
    check(t('saved with its name'), await saved(page), { hiddenChannels: [{ id: '@alpha', name: 'Alpha' }] });
    if (onSearch) {
      check(t('no holes: hidden cells take no space'), await page.evaluate(() => {
        const cells = [...document.querySelectorAll('[data-ch]')].filter((el) => ['b1', 'same-name', 'id1', 'id-case'].includes(el.dataset.ch)).map((el) => el.getBoundingClientRect());
        return [new Set(cells.map((r) => r.top)).size, new Set(cells.map((r) => Math.round(r.width))).size];
      }), [1, 1]);
    }
    const bar = () => page.evaluate(() => { const el = document.querySelector('.yt-grid-undo'); return el && !el.hidden ? el.textContent : ''; });
    check(t('says so'), await bar(), 'Channel hidden: AlphaUndo');
    if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, `channel-${file}.png`) });

    // A second batch, and a card YouTube reuses for another video.
    await page.evaluate(([h, search]) => document.querySelector(search ? 'ytd-section-list-renderer > #contents' : 'ytd-rich-grid-renderer')
      .insertAdjacentHTML('beforeend', h), [onSearch ? section(card('a9', by('/@alpha', 'Alpha')) + card('b9', by('/@beta', 'Beta'))) : card('a9', by('/@alpha', 'Alpha')) + card('b9', by('/@beta', 'Beta')), onSearch]);
    await settle(page);
    check(t('a second batch'), await hidden(page), [...ALPHA, ...extra, 'a9']);
    const swap = (name, href, text) => page.evaluate(([n, h, x]) => document.querySelectorAll(`[data-ch="${n}"] a[href*="/@"]`)
      .forEach((a) => { a.setAttribute('href', h); if (a.textContent) a.textContent = x; }), [name, href, text]);
    await swap('a9', '/@gamma', 'Gamma');
    await settle(page);
    check(t('a reused card is judged again'), (await hidden(page)).includes('a9'), false);
    await press(page, 'a9');
    check(t('the button reads the card when pressed'), (await saved(page)).hiddenChannels.map((c) => c.id), ['@alpha', '@gamma']);
    await page.waitForTimeout(1000); // the message for screen readers comes a moment later, outside <body>
    check(t('no endless updates'), await page.evaluate(() => new Promise((done) => {
      let n = 0;
      new MutationObserver((m) => { n += m.length; }).observe(document.documentElement, { childList: true, subtree: true, attributes: true });
      setTimeout(() => done(n), 300);
    })), 0);

    // Undo takes back the last one only, then the rest through storage, as the popup does.
    await page.locator('.yt-grid-undo button').click();
    check(t('Undo'), [(await saved(page)).hiddenChannels.map((c) => c.id), await bar(), (await hidden(page)).includes('a9')], [['@alpha'], '', false]);
    await page.evaluate(() => document.querySelectorAll('[data-ch="a9"], [data-ch="b9"]').forEach((el) => el.remove()));
    await page.evaluate(() => chrome.storage.local.set({ hiddenChannels: [] }));
    await settle(page);
    check(t('unhidden: the same layout'), await boxes(), before);

    // IDs, other alphabets, and cards with several channels.
    await press(page, 'id1');
    check(t('an ID matches exactly'), await hidden(page), ['id1']);
    await press(page, 'uni');
    check(t('a handle in another alphabet'), [(await hidden(page)), (await saved(page)).hiddenChannels.at(-1)], [['id1', 'uni'], { id: '@テスト', name: 'テスト' }]);
    await page.evaluate(() => chrome.storage.local.set({ hiddenChannels: [] }));
    await press(page, 'collab');
    check(t('no name on the card: the handle stands in'), [(await saved(page)).hiddenChannels, (await hidden(page))], [[{ id: '@alpha', name: '@alpha' }], [...ALPHA, ...extra]]);
    await page.evaluate(() => chrome.storage.local.set({ hiddenChannels: [] }));
    await press(page, 'both');
    check(t('two channels: hides the first'), (await saved(page)).hiddenChannels, [{ id: '@beta', name: 'Beta' }]);

    // With hidden videos: each list is left alone by the other.
    await page.evaluate(() => chrome.storage.local.set({ hiddenChannels: [{ id: '@alpha', name: 'Alpha' }], hiddenVideos: ['none_______', 'a1_________'] }));
    const all = await hidden(page);
    await page.evaluate(() => chrome.storage.local.set({ hiddenVideos: [] }));
    check(t('Unhide all videos keeps channels hidden'), [all.includes('none'), await hidden(page)], [true, [...ALPHA, ...extra]]);
    if (onSearch) {
      await page.evaluate(() => chrome.storage.sync.set({ maxAgeDays: 1 }));
      const count = () => page.evaluate(() => document.querySelector('.yt-grid-age-count').textContent);
      const withAlpha = await count();
      await page.evaluate(() => chrome.storage.local.set({ hiddenChannels: [] }));
      check(t('the count leaves out hidden channels'), [parseInt(await count(), 10) - parseInt(withAlpha, 10) >= ALPHA.length, withAlpha !== '0 hidden'], [true, true]);
    }
    await page.context().close();
  }));

  // The buttons on a narrow card, with a mouse and with the keyboard.
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  await loadWithContentScript(page, ROW_URL, fs.readFileSync(path.join(__dirname, 'fixtures', 'signed-in.html'), 'utf8')
    .replace(/<\/ytd-item-section-renderer>/, `</ytd-item-section-renderer>${section(CHANNEL_CARDS.map((c) => CHANNEL_KINDS['signed-in.html'](...c)).join(''))}`), { cardWidth: 150 });
  await page.hover('[data-ch="b1"]');
  // The buttons fade in. Wait for that, not for a fixed time, which a slow machine outlasts.
  await page.waitForFunction(() => [...document.querySelectorAll('[data-ch="b1"] > button')].every((b) => getComputedStyle(b).opacity === '1'))
    .catch(() => {}); // the check below says what is wrong
  check('narrow card: both buttons fit, side by side', await page.evaluate(() => {
    const card = document.querySelector('[data-ch="b1"]');
    const [c, one, all] = [card, ...card.querySelectorAll(':scope > button')].map((el) => el.getBoundingClientRect());
    return [c.width < 200, all.left >= c.left, all.right < one.left, one.right <= c.right, one.top === all.top,
      ...[...card.querySelectorAll(':scope > button')].map((b) => getComputedStyle(b).opacity)];
  }), [true, true, true, true, true, '1', '1']);
  await page.focus('[data-ch="b1"] > .yt-grid-hide-channel');
  await page.keyboard.press('Enter');
  check('keyboard: focus goes to Undo', await page.evaluate(() => document.activeElement.textContent), 'Undo');
  await page.keyboard.press('Enter');
  check('keyboard: Enter undoes', await hidden(page), []);

  // The popup.
  const p = await (await browser.newContext({ viewport: { width: 264, height: 900 } })).newPage();
  const html = fs.readFileSync(path.join(ROOT, 'popup.html'), 'utf8').replace(/<script.*<\/script>/, '');
  await p.route('https://popup.test/', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: html }));
  await p.addInitScript(() => {
    window.local = { moreOpen: true, hiddenVideos: ['v1', 'v2'], hiddenChannels: [{ id: '@alpha', name: '<b>Alpha</b>' }, { id: 'UC1', name: 'A very long channel name that does not fit the popup' }, { id: '@x', name: '@x' }] };
    window.chrome = { storage: { sync: { get: (d, cb) => cb(d) }, local: { get: (d, cb) => cb({ ...d, ...window.local }), set: (o, cb) => { Object.assign(window.local, o); cb(); } } } };
  });
  await goTo(p, 'https://popup.test/');
  await p.addScriptTag({ content: fs.readFileSync(path.join(ROOT, 'popup.js'), 'utf8') });
  await p.evaluate(() => document.dispatchEvent(new Event('DOMContentLoaded')));
  if (process.env.SHOTS) await p.screenshot({ path: path.join(process.env.SHOTS, 'channel-popup.png') });
  const names = () => p.locator('#channels span').allTextContents();
  check('popup: hidden channels by name', await names(), ['<b>Alpha</b>', 'A very long channel name that does not fit the popup', '@x']);
  check('popup: a long name leaves the button in place', await p.evaluate(() => { const edge = document.getElementById('save').getBoundingClientRect().right;
    return [...document.querySelectorAll('#channels button')].every((b) => b.getBoundingClientRect().right <= edge + 0.5); }), true);
  await p.getByRole('button', { name: 'Unhide all videos' }).click();
  check('popup: Unhide all videos leaves channels', await p.evaluate(() => [window.local.hiddenVideos, window.local.hiddenChannels.length]), [[], 3]);
  await p.evaluate(() => window.local.hiddenChannels.push({ id: '@new', name: 'Added in a tab' }));
  await p.getByRole('button', { name: 'Unhide <b>Alpha</b>' }).click();
  check('popup: Unhide one', [await names(), await p.evaluate(() => window.local.hiddenChannels.map((c) => c.id))],
    [['A very long channel name that does not fit the popup', '@x', 'Added in a tab'], ['UC1', '@x', '@new']]);
  for (let i = 0; i < 3; i++) await p.locator('#channels button').first().click();
  check('popup: none left', [await names(), await p.locator('#noChannels').isVisible()], [[], true]);
  return results;
}

// Newer than, a range, and past streams (content.js, popup), on both search
// layouts and the home page. Each card: name, age text.
const RANGE_CARDS = [['h2', '2h ago'], ['d3', '3d ago'], ['w1', '1 week ago'], ['s2w', 'Streamed 2w ago'], ['mo2', '2mo ago'],
  ['p1y', 'Premiered 1y ago'], ['y1', '1y ago'], ['s4y', 'Streamed 4y ago'], ['live', '913 watching'], ['soon', 'Scheduled for 1/2/27, 9:00 AM'], ['none', '']];

async function checkRange(browser) {
  const results = [];
  const check = (test, got, expect) => results.push({
    test, ok: JSON.stringify(got) === JSON.stringify(expect), got: JSON.stringify(got), expect: JSON.stringify(expect) });
  const settle = (page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  const hidden = (page) => page.evaluate(() => [...document.querySelectorAll('[data-ch]')]
    .filter((el) => el.getClientRects().length === 0).map((el) => el.dataset.ch));
  const set = (page, sync) => page.evaluate((s) => chrome.storage.sync.set(s), sync);
  const row = (page) => page.evaluate(() => ['.yt-grid-age-custom', '.yt-grid-age-count', '.yt-grid-age-toggle', '.yt-grid-age-note', '.yt-grid-age[aria-pressed="true"]']
    .map((sel) => document.querySelector('.yt-grid-ages ' + sel)).map((el) => (!el || el.hidden ? '' : el.textContent)));
  const saved = (page) => page.evaluate(() => new Promise((done) => chrome.storage.sync.get({}, done)));
  const OFF = { minAgeDays: 0, maxAgeDays: 0, hideStreams: false };

  await Promise.all(Object.entries(CHANNEL_KINDS).map(async ([file, kind]) => {
    const t = (name) => `${file.replace('.html', '')}: ${name}`;
    const onSearch = file !== 'home';
    const card = (name, age) => kind(name, '').replace('2d ago', age);
    const cards = RANGE_CARDS.map((c) => card(...c)).join('');
    const shelf = onSearch ? `<ytd-shelf-renderer data-ch="shelf">${card('inner', '2h ago').replace('data-ch', 'data-in')}</ytd-shelf-renderer>` : '';
    const html = onSearch ? fs.readFileSync(path.join(__dirname, 'fixtures', file), 'utf8')
      .replace(/<\/ytd-item-section-renderer>/, `</ytd-item-section-renderer>${section(cards + shelf)}`)
      : `<!doctype html><html lang="en"><head><meta charset="utf-8"><style>ytd-rich-item-renderer { display: block; height: 100px; }</style></head><body><ytd-rich-grid-renderer>${cards}</ytd-rich-grid-renderer></body></html>`;
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
    await loadWithContentScript(page, onSearch ? ROW_URL : 'https://www.youtube.com/', html, { cardWidth: 200 });
    const boxes = () => page.evaluate(() => [...document.querySelectorAll('[data-ch], [data-test]')].map((el) => {
      const r = el.getBoundingClientRect();
      return [r.left, r.top, r.width, r.height, el.getAttribute('style') || null];
    }));
    check(t('off by default'), await hidden(page), []);
    const before = await boxes();
    const STREAMS = ['s2w', 's4y'];
    for (const [name, sync, expect, words] of [
      ['newer than a week', { minAgeDays: 7 }, ['h2', 'd3'], '1 week old or more'],
      ['newer than an hour', { minAgeDays: 1 / 24 }, [], '1 hour old or more'],
      ['newer than 10 days', { minAgeDays: 10 }, ['h2', 'd3', 'w1'], '10 days old or more'],
      ['a week to a year', { minAgeDays: 7, maxAgeDays: 365 }, ['h2', 'd3', 's4y'], '1 week to 1 year old'],
      ['3 to 60 days', { minAgeDays: 3, maxAgeDays: 60 }, ['h2', 'p1y', 'y1', 's4y'], '3 days to 60 days old'],
      ['only "1 year ago"', { minAgeDays: 365, maxAgeDays: 365 }, ['h2', 'd3', 'w1', 's2w', 'mo2', 's4y'], '1 year old'],
      ['past streams', { hideStreams: true }, STREAMS, ''],
      ['past streams and older than a month', { hideStreams: true, maxAgeDays: 30 }, ['s2w', 'mo2', 'p1y', 'y1', 's4y'], ''],
      ['a negative value is off', { minAgeDays: -3 }, [], ''],
    ]) {
      await set(page, { ...OFF, ...sync });
      check(t(name), await hidden(page), expect);
      if (onSearch) {
        const n = expect.length;
        const on = sync.minAgeDays !== -3;
        check(t(`${name}: the row`), (await row(page)).slice(0, 3), [words, on ? `${n} hidden` : '', on && n ? 'Show' : '']);
      }
    }
    await set(page, { ...OFF, minAgeDays: 7, hideStreams: true });
    if (onSearch) {
      check(t('no holes'), await page.evaluate(() => {
        const [a, b, c] = ['w1', 'mo2', 'p1y'].map((n) => document.querySelector(`[data-ch="${n}"]`).getBoundingClientRect());
        return [a.top === b.top, b.top === c.top, Math.round(b.left - a.left) === Math.round(c.left - b.left), a.left < b.left];
      }), [true, true, true, true]);
      await page.getByRole('button', { name: 'Show hidden videos' }).click();
      check(t('Show'), [await hidden(page), (await row(page))[1]], [[], '4 filtered shown']);
      await page.getByRole('button', { name: 'Hide filtered videos' }).click();
    }
    const more = card('new2', '5m ago') + card('old2', '3mo ago') + card('stream2', 'Streamed 1y ago');
    await page.evaluate(([h, s]) => document.querySelector(s ? 'ytd-section-list-renderer > #contents' : 'ytd-rich-grid-renderer')
      .insertAdjacentHTML('beforeend', h), [onSearch ? section(more) : more, onSearch]);
    await settle(page);
    check(t('a second batch'), await hidden(page), ['h2', 'd3', ...STREAMS, 'new2', 'stream2']);
    if (onSearch) check(t('a second batch is counted'), (await row(page))[1], '6 hidden');
    check(t('no endless updates'), await page.evaluate(() => new Promise((done) => {
      let n = 0;
      new MutationObserver((m) => { n += m.length; }).observe(document.body, { childList: true, subtree: true });
      setTimeout(() => done(n), 300);
    })), 0);
    await page.evaluate(() => document.querySelectorAll('[data-ch$="2"]').forEach((el) => { if (['new2', 'old2', 'stream2'].includes(el.dataset.ch)) el.remove(); }));
    await set(page, OFF);
    await settle(page);
    check(t('off again: the same page'), await boxes(), before);

    // The row's presets with a "newer than" limit.
    if (file === 'signed-in.html') {
      const press = (name) => page.getByRole('button', { name, exact: true }).click();
      await set(page, { minAgeDays: 7 });
      await press('Year');
      check('presets: Year keeps "newer than"', [await row(page), (await saved(page)).minAgeDays], [['1 week to 1 year old', '3 hidden', 'Show', '', 'Year'], 7]);
      if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, 'range.png') });
      await press('Any');
      check('presets: Any keeps it too', [(await row(page))[0], (await saved(page)).minAgeDays], ['1 week old or more', 7]);
      await press('Week');
      check('presets: Week on a week', (await row(page))[0], '1 week old');
      await press('Day');
      check('presets: Day turns it off and says so', [await row(page), (await saved(page)).minAgeDays, await hidden(page)],
        [['', '7 hidden', 'Show', 'Turned off: hide newer than 1 week', 'Day'], 0, ['d3', 'w1', 's2w', 'mo2', 'p1y', 'y1', 's4y']]);
      if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, 'range-off.png') });
      await press('Month');
      check('presets: the note goes with the next click', (await row(page))[3], '');
    }
    await page.context().close();
  }));

  // Past streams in every language, against plain ages, from the same list as the ages.
  const page = await (await browser.newContext()).newPage();
  await loadWithContentScript(page, ROW_URL, '<!doctype html><html lang="en"><body></body></html>', {});
  for (const [language, { ages }] of Object.entries(LANGUAGES)) {
    const read = (texts) => page.evaluate(([l, x]) => x.filter((text) => isPastStream(text, l)), [language, texts]);
    const plain = ages.flatMap(([, p]) => p), streamed = ages.flatMap(([, , s]) => s);
    check(`past streams, ${language}`, [await read(streamed), await read(plain)], [streamed, []]);
  }
  check('past streams, English', await page.evaluate((x) => x.filter((text) => isPastStream(text, 'en')),
    ['Streamed 4y ago', 'Streamed 2 hours ago', '4y ago', 'Premiered 4y ago', 'Streamed', 'Streamed live', '913 watching', 'We streamed 4y ago']), ['Streamed 4y ago', 'Streamed 2 hours ago']);
  check('past streams, a language not listed', await page.evaluate(() => isPastStream('Streamed 4y ago', 'sv')), false);

  // The popup.
  const p = await (await browser.newContext({ viewport: { width: 264, height: 1000 } })).newPage();
  const html = fs.readFileSync(path.join(ROOT, 'popup.html'), 'utf8').replace(/<script.*<\/script>/, '');
  await p.route('https://popup.test/', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: html }));
  await p.addInitScript(() => {
    window.saved = { minAgeDays: 45, hideStreams: true };
    window.chrome = { storage: { sync: { get: (d, cb) => cb({ ...d, ...window.saved }), set: (o, cb) => { Object.assign(window.saved, o); cb(); } }, local: { get: (d, cb) => cb({ ...d, moreOpen: true }) } } };
  });
  await goTo(p, 'https://popup.test/');
  await p.addScriptTag({ content: fs.readFileSync(path.join(ROOT, 'popup.js'), 'utf8') });
  await p.evaluate(() => document.dispatchEvent(new Event('DOMContentLoaded')));
  check('popup shows saved values', await p.evaluate(() => [document.getElementById('newerPreset').value, document.getElementById('minAgeDays').value,
    document.getElementById('hideStreams').checked, document.getElementById('agePreset').value]), ['custom', '45', true, '0']);
  const save = async (newer, older) => {
    for (const [menu, box, v] of [['#newerPreset', '#minAgeDays', newer], ['#agePreset', '#maxAgeDays', older]]) {
      if (typeof v === 'string') await p.selectOption(menu, { label: v });
      else { await p.selectOption(menu, 'custom'); await p.fill(box, String(v)); }
    }
    await p.evaluate(() => { window.saved = { minAgeDays: 'untouched' }; });
    await p.click('#save');
    return [await p.evaluate(() => [window.saved.minAgeDays, window.saved.maxAgeDays].map((v) => (typeof v === 'number' ? Math.round(v * 1440) / 1440 : v))), await p.locator('#status').textContent()];
  };
  const ANY = 'Any (show all ages)';
  const no = (words) => [['untouched', null], 'Not saved: ' + words];
  check('popup: newer than only', await save('Week', ANY), [[7, 0], 'Saved']);
  check('popup: a range', await save('Week', 'Year'), [[7, 365], 'Saved']);
  check('popup: the same age twice', await save('Year', 'Year'), [[365, 365], 'Saved']);
  check('popup: 3 to 10 days', await save(3, 10), [[3, 10], 'Saved']);
  check('popup: 85 to 95 days holds "3 months"', await save(85, 95), [[85, 95], 'Saved']);
  check('popup: 700 to 800 days holds "2 years"', await save(700, 800), [[700, 800], 'Saved']);
  check('popup: upside down', await save('Year', 'Week'), no('hiding videos newer than 1 year and older than 1 week leaves none.'));
  check('popup: between two of YouTube\'s ages', await save(100, 110), no('YouTube rounds ages, and none falls between 100 and 110 days.'));
  check('popup: between two years', await save(400, 700), no('YouTube rounds ages, and none falls between 400 and 700 days.'));
  if (process.env.SHOTS) await p.screenshot({ path: path.join(process.env.SHOTS, 'range-popup.png') });
  check('popup: off', await save('Off', ANY), [[0, 0], 'Saved']);
  await p.uncheck('#hideStreams');
  await p.click('#save');
  check('popup: streams off', await p.evaluate(() => window.saved.hideStreams), false);
  return results;
}

// Hide watched (content.js, popup): the red bar's width, on both search layouts and the home
// page with newer and older cards. The bar's markup isn't from a signed-in page: see WATCHED_BAR.
const oldBar = (width) => `<div id="overlays"><ytd-thumbnail-overlay-resume-playback-renderer class="ytd-thumbnail">
  <div id="progress" class="ytd-thumbnail-overlay-resume-playback-renderer" style="${width}"></div></ytd-thumbnail-overlay-resume-playback-renderer></div>`;
const newBar = (width, modern = '') => `<yt-thumbnail-bottom-overlay-view-model><yt-thumbnail-overlay-progress-bar-view-model>
  <div class="ytThumbnailOverlayProgressBarHostWatchedProgressBar"><div class="ytThumbnailOverlayProgressBarHostWatchedProgressBarSegment${modern}" style="${width}"></div></div>
  </yt-thumbnail-overlay-progress-bar-view-model></yt-thumbnail-bottom-overlay-view-model>`;
const classicCard = ({ name, width, length, age, channel }) => `<ytd-thumbnail>${badge(length)}${width === undefined ? '' : oldBar(width)}</ytd-thumbnail>
  ${limitLink(name)}${by('/@' + channel, channel)}<span class="inline-metadata-item">5K</span><span class="inline-metadata-item">${age}</span>`;
const newCard = ({ name, width, length, age, channel }, modern) =>
  lockup(name, length, '5K', age, width === undefined ? '' : newBar(width, modern)) + by('/@' + channel, channel);
const WATCHED_KINDS = {
  'signed-in.html': (c) => `<ytd-video-renderer data-w="${c.name}">${classicCard(c)}</ytd-video-renderer>`,
  'signed-out.html': (c) => `<yt-lockup-view-model data-w="${c.name}">${newCard(c, '')}</yt-lockup-view-model>`,
  home: (c) => `<ytd-rich-item-renderer data-w="${c.name}"><yt-lockup-view-model>${newCard(c, 'Modern')}</yt-lockup-view-model></ytd-rich-item-renderer>`,
  'home, older cards': (c) => `<ytd-rich-item-renderer data-w="${c.name}"><ytd-rich-grid-media>${classicCard(c)}</ytd-rich-grid-media></ytd-rich-item-renderer>`,
};
const watchedCard = (name, width, more) => ({ name, width, length: '10:00', age: '2d ago', channel: 'one', ...more });
const WATCHED_CARDS = [
  watchedCard('all', 'width: 100%'), watchedCard('never'), watchedCard('half', 'width: 50%'), watchedCard('at-90', 'width: 90%'),
  watchedCard('under-90', 'width: 89.6%'), watchedCard('pixels', 'width: 200px'), watchedCard('no-width', ''), watchedCard('calc', 'width: calc(100% - 4px)'),
  watchedCard('never-old', undefined, { age: '2y ago' }), watchedCard('all-old', 'width: 100%', { age: '2y ago' }),
  watchedCard('never-short', undefined, { length: '0:40' }), watchedCard('all-two', 'width: 97%', { channel: 'two' }), watchedCard('never-two', undefined, { channel: 'two' }),
];

async function checkWatched(browser) {
  const results = [];
  const check = (test, got, expect) => results.push({
    test, ok: JSON.stringify(got) === JSON.stringify(expect), got: JSON.stringify(got), expect: JSON.stringify(expect) });
  const settle = (page) => page.evaluate(() => new Promise((done) =>
    requestAnimationFrame(() => requestAnimationFrame(done))));
  const set = (page, sync) => page.evaluate((s) => chrome.storage.sync.set(s), sync);
  const hidden = (page) => page.evaluate(() => [...document.querySelectorAll('[data-w]')]
    .filter((el) => getComputedStyle(el).display === 'none').map((el) => el.dataset.w));
  const row = (page) => page.evaluate(() => ['.yt-grid-age-count', '.yt-grid-age-toggle']
    .map((sel) => document.querySelector(sel)).map((el) => (el.hidden ? '' : el.textContent)));
  const boxes = (page) => page.evaluate(() => [...document.querySelectorAll('[data-w], [data-test]')]
    .filter((el) => getComputedStyle(el).display !== 'none').map((el) => {
      const r = el.getBoundingClientRect();
      return [el.dataset.w || el.dataset.test, r.left, r.top, r.width, r.height];
    }));
  const WATCHED = ['all', 'at-90', 'all-old', 'all-two'];
  const inOrder = (names) => WATCHED_CARDS.map((c) => c.name).filter((n) => names.includes(n));

  for (const [kind, card] of Object.entries(WATCHED_KINDS)) {
    const t = (name) => `${kind.replace('.html', '')}: ${name}`;
    const onSearch = kind.endsWith('.html');
    const cards = WATCHED_CARDS.map(card).join('');
    // A shelf with a watched video in it, and a watched playlist: not single videos.
    const traps = `<ytd-shelf-renderer data-w="shelf">${card(watchedCard('inner', 'width: 100%')).replace('data-w', 'data-in')}</ytd-shelf-renderer>
      <yt-lockup-view-model data-w="playlist">${lockup('list', '12 videos', '', '', newBar('width: 100%') + '<yt-collections-stack></yt-collections-stack>')}</yt-lockup-view-model>`;
    const html = onSearch
      ? fs.readFileSync(path.join(__dirname, 'fixtures', kind), 'utf8')
        .replace(/<\/ytd-item-section-renderer>/, `</ytd-item-section-renderer>${section(cards + traps)}`)
      : `<!doctype html><html lang="en"><body><ytd-rich-grid-renderer id="grid">${cards}</ytd-rich-grid-renderer></body></html>`;
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
    const asked = [];
    page.on('request', (r) => { if (!r.url().startsWith('data:')) asked.push(r.url()); });
    await loadWithContentScript(page, onSearch ? ROW_URL : 'https://www.youtube.com/', html, { cardWidth: 200 });
    await settle(page);
    const askedBefore = asked.length;

    check(t('off by default'), await hidden(page), []);
    const before = await boxes(page);
    await set(page, { hideWatched: true });
    check(t('90% unless changed; no bar or an unreadable width stays'), await hidden(page), WATCHED);
    if (onSearch) check(t('count'), await row(page), ['4 hidden', 'Show']);
    // Taking the hidden cards out of the page altogether must change nothing: no blank cells.
    const left = await boxes(page);
    check(t('no blank cells'), await page.evaluate((names) => {
      const gone = names.map((n) => document.querySelector(`[data-w="${n}"]`));
      const back = gone.map((el) => { const mark = document.createComment(''); el.replaceWith(mark); return () => mark.replaceWith(el); });
      const now = [...document.querySelectorAll('[data-w], [data-test]')].map((el) => {
        const r = el.getBoundingClientRect();
        return [el.dataset.w || el.dataset.test, r.left, r.top, r.width, r.height];
      });
      back.forEach((putBack) => putBack());
      return now;
    }, WATCHED), left);
    await settle(page);

    for (const [name, sync, expect] of [
      ['50%', { watchedPercent: 50 }, [...WATCHED, 'half', 'under-90']],
      ['100%', { watchedPercent: 100 }, ['all', 'all-old']],
      ['an unreadable percentage is 90', { watchedPercent: 'x' }, WATCHED],
      ['with a 30-day limit', { maxAgeDays: 30 }, [...WATCHED, 'never-old']],
      ['with a length limit', { longerThan: 1 }, [...WATCHED, 'never-short']],
      ['with age and length', { maxAgeDays: 30, longerThan: 1 }, [...WATCHED, 'never-old', 'never-short']],
    ]) {
      await set(page, { watchedPercent: 90, maxAgeDays: 0, longerThan: 0, ...sync });
      check(t(name), await hidden(page), inOrder(expect));
      if (onSearch) check(t(`${name}: count`), await row(page), [`${expect.length} hidden`, 'Show']);
    }
    await set(page, { watchedPercent: 90, maxAgeDays: 0, longerThan: 0 });

    // A hidden channel's cards go for good, so the row counts only the other watched ones.
    await page.evaluate(() => chrome.storage.local.set({ hiddenChannels: [{ id: '@two', name: 'two' }] }));
    check(t('with a hidden channel'), await hidden(page), inOrder([...WATCHED, 'never-two']));
    if (onSearch) {
      check(t('with a hidden channel: count'), await row(page), ['3 hidden', 'Show']);
      await page.getByRole('button', { name: 'Show hidden videos' }).click();
      check(t('Show'), [await hidden(page), await row(page)], [['all-two', 'never-two'], ['3 filtered shown', 'Hide']]);
      await page.getByRole('button', { name: 'Hide filtered videos' }).click();
    }
    await page.evaluate(() => chrome.storage.local.set({ hiddenChannels: [] }));
    check(t('channel unhidden: the watched stay hidden'), await hidden(page), WATCHED);

    // Cards loaded on scroll, and a bar that arrives after its card.
    await page.evaluate(([more, sel]) => document.querySelector(sel).insertAdjacentHTML('beforeend', more), [
      onSearch ? section(card(watchedCard('more-all', 'width: 95%')) + card(watchedCard('more-never'))) : card(watchedCard('more-all', 'width: 95%')) + card(watchedCard('more-never')),
      onSearch ? 'ytd-section-list-renderer > #contents' : '#grid']);
    await settle(page);
    check(t('loaded on scroll'), await hidden(page), [...WATCHED, 'more-all']);
    await page.evaluate((bar) => document.querySelector('[data-w="more-never"] :is(ytd-thumbnail, .ytLockupViewModelContentImage)').insertAdjacentHTML('beforeend', bar),
      (kind === 'signed-in.html' || kind === 'home, older cards' ? oldBar : newBar)('width: 99%'));
    await settle(page);
    check(t('a bar that arrives late'), await hidden(page), [...WATCHED, 'more-all', 'more-never']);

    await set(page, { hideWatched: false });
    check(t('off: all back, without a reload'), await hidden(page), []);
    check(t('off: as before'), (await boxes(page)).filter(([name]) => !name.startsWith('more-')), before);
    if (onSearch) check(t('off: no count'), await row(page), ['', '']);
    check(t('no request'), asked.length, askedBefore);
  }

  // The popup.
  const html = fs.readFileSync(path.join(ROOT, 'popup.html'), 'utf8').replace(/<script.*<\/script>/, '');
  const popup = async (saved) => {
    const p = await (await browser.newContext({ viewport: { width: 264, height: 1100 } })).newPage();
    await p.route('https://popup.test/', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: html }));
    await p.addInitScript((s) => {
      window.saved = s;
      window.chrome = { storage: { sync: { get: (d, cb) => cb({ ...d, ...window.saved }), set: (o, cb) => { Object.assign(window.saved, o); cb(); } }, local: { get: (d, cb) => cb({ ...d, moreOpen: true }) } } };
    }, saved);
    await goTo(p, 'https://popup.test/');
    await p.addScriptTag({ content: fs.readFileSync(path.join(ROOT, 'popup.js'), 'utf8') });
    await p.evaluate(() => document.dispatchEvent(new Event('DOMContentLoaded')));
    return p;
  };
  const p = await popup({});
  const box = p.locator('#watchedPercent');
  check('popup: off, percentage out of sight', [await p.isChecked('#hideWatched'), await box.isVisible()], [false, false]);
  await p.check('#hideWatched');
  check('popup: on shows 90', [await box.isVisible(), await box.inputValue()], [true, '90']);
  for (const [typed, saved] of [['75', 75], ['', 90], ['0', 90], ['-5', 90], ['250', 100]]) {
    await box.fill(typed);
    await p.click('#save');
    check(`popup: "${typed}"`, [await p.evaluate(() => [window.saved.hideWatched, window.saved.watchedPercent]), await box.inputValue()], [[true, saved], String(saved)]);
  }
  if (process.env.SHOTS) await p.screenshot({ path: path.join(process.env.SHOTS, 'watched-popup.png'), fullPage: true });
  const q = await popup({ hideWatched: true, watchedPercent: 60 });
  check('popup shows saved values', [await q.isChecked('#hideWatched'), await q.inputValue('#watchedPercent'), await q.isVisible('#watchedPercent')], [true, '60', true]);
  return results;
}

// A new batch must cost about the same on a long page as on a short one. grid.css once made Chrome
// work out the style of the whole page again for each batch: 7 times the work at 300 results.
// Counts, not times: docs/many-results.md has those.
async function checkManyResults(browser) {
  const results = [];
  for (const layout of LAYOUTS) {
    for (const settings of ['off', 'usual']) {
      const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
      const page = await context.newPage();
      const cdp = await context.newCDPSession(page);
      await openLongPage(page, layout, settings);
      const work = {};
      let runs;
      for (let n = BATCH; n <= 300; n += BATCH) {
        if (n === 40 || n === 300) work[n] = await restyled(cdp, async () => { runs = (await addBatch(page)).observerRuns; });
        else await addBatch(page);
      }
      results.push({ test: `${layout}, ${settings}: elements restyled for a batch, ${work[40]} at 40 results and ${work[300]} at 300`,
        ok: work[300] < work[40] * 2.5, expect: `under ${work[40] * 2.5}`, got: work[300] });
      results.push({ test: `${layout}, ${settings}: the observer runs for the batch and the new buttons, then stops`, ok: runs === 2, expect: 2, got: runs });
      await context.close();
    }
  }
  return results;
}

// content.js remembers what it read from a card. A batch must have it read the new cards and none of
// the old ones, a changed setting must still reach every card, and a card that YouTube changes must
// be judged by what it says now.
async function checkRemembered(browser) {
  const results = [];
  const check = (test, got, expect) => results.push({ test, ok: JSON.stringify(got) === JSON.stringify(expect), expect: JSON.stringify(expect), got: JSON.stringify(got) });
  const open = async (layout, settings) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    await openLongPage(page, layout, settings);
    await addBatch(page);
    return page;
  };
  // Everything content.js decided, for each card.
  const decided = (page) => page.evaluate(() => window.cardsOnPage().map((card) => {
    const cell = card.closest('ytd-search #contents.ytd-item-section-renderer > *') || card;
    return [cell.style.display, cell.style.order, card.closest('.yt-grid-channel-hidden') !== null].join();
  }));

  for (const layout of LAYOUTS) {
    for (const settings of ['off', 'usual', 'all']) {
      const page = await open(layout, settings);
      await addBatch(page);
      const read = await page.evaluate(async (size) => {
        const old = new Set(window.cardsOnPage());
        window.countCards();
        window.addBatch(size);
        await window.settle();
        const cards = new Set(window.cardsRead());
        const added = window.cardsOnPage().filter((card) => !old.has(card));
        return { old: [...cards].filter((card) => old.has(card)).length, missed: added.filter((card) => !cards.has(card) && card.querySelector('a[href*="/watch?v="]')).length, added: added.length };
      }, BATCH);
      check(`${layout}, ${settings}: a batch of ${read.added} cards: no old card is read, no new one missed`, [read.old, read.missed, read.added >= BATCH - 2], [0, 0, true]);

      // The same page, reached by changing the settings on it.
      if (settings !== 'off') {
        const changed = await open(layout, 'off');
        await addBatch(changed);
        await addBatch(changed);
        await changed.evaluate(async ({ sync, local }) => {
          chrome.storage.sync.set(sync);
          chrome.storage.local.set(local);
          await window.settle();
        }, savedAs(settings));
        const [now, fresh] = [await decided(changed), await decided(page)];
        check(`${layout}, ${settings}: changed on the page, the settings reach all ${fresh.length} cards`, now, fresh);
        await changed.context().close();
      }
      await page.context().close();
    }

    // The first video of the page, changed in place the way each step says, then any other change on
    // the page. Each answer: is the card shown?
    const reuse = async (name, saved, steps) => {
      const page = await open(layout, { sync: {}, local: {}, ...saved });
      const got = [];
      for (const [change] of steps) {
        got.push(await page.evaluate(async (step) => {
          const card = window.cardsOnPage()[0];
          const spans = () => [...card.querySelectorAll('span.inline-metadata-item, span.ytContentMetadataViewModelMetadataText')];
          const textIn = (el) => { while (el.firstElementChild) el = el.firstElementChild; return el.firstChild; };
          const age = spans().at(-1);
          const views = spans().at(-2);
          if (step.age) textIn(age).data = step.age;
          if (step.newAge) age.textContent = step.newAge;
          if (step.views) textIn(views).data = step.views;
          if (step.length) textIn(card.querySelector('badge-shape')).data = step.length;
          if (step.channel) card.querySelectorAll('a[href*="/@"]').forEach((a) => a.setAttribute('href', step.channel));
          if (step.video) card.querySelectorAll('a[href*="/watch?v="]').forEach((a) => a.setAttribute('href', '/watch?v=' + step.video));
          if (step.lang) document.documentElement.lang = step.lang;
          if (step.ageClass === false) { window.oldClass = age.className; age.className = 'other'; window.ageSpan = age; }
          if (step.ageClass === true) window.ageSpan.className = window.oldClass;
          if (step.away) {
            const next = card.nextSibling;
            const parent = card.parentNode;
            card.remove();
            await window.settle();
            textIn(age).data = step.away;
            parent.insertBefore(card, next);
          }
          if (step.allNew) {
            const other = window.cardsOnPage()[1].cloneNode(true);
            other.querySelectorAll('.yt-grid-hide, .yt-grid-hide-channel').forEach((b) => b.remove());
            card.replaceChildren(...other.childNodes);
            textIn(spans().at(-1)).data = step.allNew;
          }
          document.body.append(document.createElement('div'));
          await window.settle();
          const cell = card.closest('ytd-search #contents.ytd-item-section-renderer > *') || card;
          if (step.place) return Number(cell.style.order) === (step.place === 'first' ? 1 : Math.max(...window.cardsOnPage().map((c) => Number((c.closest('ytd-search #contents.ytd-item-section-renderer > *') || c).style.order))));
          if (step.buttons) return card.querySelectorAll(':scope > .yt-grid-hide, :scope > .yt-grid-hide-channel').length === 2;
          return card.getClientRects().length > 0;
        }, change));
      }
      check(`${layout}: reused card, ${name}`, got, steps.map(([, expect]) => expect));
      await page.context().close();
    };
    const year = { sync: { maxAgeDays: 365 } };
    await reuse('age', year, [[{ age: '2d ago' }, true], [{ age: '9y ago' }, false], [{ newAge: '3d ago' }, true], [{ newAge: '8y ago' }, false]]);
    await reuse('age, its text marked as an age later', year, [[{ age: '9y ago' }, false], [{ ageClass: false }, true], [{ ageClass: true }, false]]);
    await reuse('age, taken off the page and put back', year, [[{ age: '2d ago' }, true], [{ away: '9y ago' }, false], [{ away: '4d ago' }, true]]);
    await reuse('age, everything in it replaced', year, [[{ allNew: '9y ago' }, false], [{ allNew: '1d ago' }, true]]);
    await reuse('its buttons come back', {}, [[{ allNew: '9y ago', buttons: true }, true]]);
    await reuse('age, the page changes language', year, [[{ age: '9y ago' }, false], [{ lang: 'es' }, true], [{ lang: 'en' }, false]]);
    await reuse('newer than', { sync: { minAgeDays: 7 } }, [[{ age: '9y ago' }, true], [{ age: '2d ago' }, false], [{ age: '3w ago' }, true]]);
    await reuse('past stream', { sync: { hideStreams: true } }, [[{ age: '2y ago' }, true], [{ age: 'Streamed 2y ago' }, false], [{ age: '2y ago' }, true]]);
    await reuse('length', { sync: { longerThan: 10 } }, [[{ length: '50:00' }, true], [{ length: '5:00' }, false], [{ length: '1:05:00' }, true]]);
    await reuse('views', { sync: { minViews: 1000 } }, [[{ views: '5K' }, true], [{ views: '12' }, false], [{ views: '3M' }, true]]);
    await reuse('channel', { local: { hiddenChannels: [{ id: '@reused', name: 'Reused' }] } }, [[{}, true], [{ channel: '/@Reused' }, false], [{ channel: '/@Another' }, true]]);
    await reuse('hidden video', { local: { hiddenVideos: ['REUSED00001'] } }, [[{}, true], [{ video: 'REUSED00001' }, false], [{ video: 'REUSED00002' }, true]]);
    if (layout !== 'home') {
      await reuse('newest first', { sync: { order: 'newest' } }, [[{ age: '1m ago', place: 'first' }, true], [{ age: '90y ago', place: 'last' }, true]]);
      await reuse('most viewed', { sync: { order: 'views' } }, [[{ views: '900B', place: 'first' }, true], [{ views: '1', place: 'last' }, true]]);
    }
  }
  return results;
}

// The popup's default panel, and everything else behind More (popup).
async function checkMore(browser) {
  const results = [];
  const check = (test, got, expect) => results.push({
    test, ok: JSON.stringify(got) === JSON.stringify(expect), got: JSON.stringify(got), expect: JSON.stringify(expect) });
  const html = fs.readFileSync(path.join(ROOT, 'popup.html'), 'utf8').replace(/<script.*<\/script>/, '');
  const popup = async (sync = {}, local = {}) => {
    const p = await (await browser.newContext({ viewport: { width: 280, height: 600 } })).newPage();
    await p.route('https://popup.test/', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: html }));
    await p.addInitScript(([s, l]) => {
      window.sync = s; window.local = l;
      const area = (data) => ({ get: (d, cb) => cb({ ...d, ...data }), set: (o, cb) => { Object.assign(data, o); cb(); } });
      window.chrome = { storage: { sync: area(s), local: area(l) } };
    }, [sync, local]);
    await goTo(p, 'https://popup.test/');
    await p.addScriptTag({ content: fs.readFileSync(path.join(ROOT, 'popup.js'), 'utf8') });
    await p.evaluate(() => document.dispatchEvent(new Event('DOMContentLoaded')));
    return p;
  };
  const inSight = (p) => p.evaluate(() => [...document.querySelectorAll('input, select, button, a, h2')]
    .filter((el) => el.getClientRects().length).map((el) => el.id || el.textContent));
  const toggle = (p) => p.evaluate(() => [document.getElementById('moreToggle').getAttribute('aria-expanded'), document.getElementById('moreToggle').innerText.replace(/\s+/g, ' ').trim()]);
  const DEFAULT_PANEL = ['agePreset', 'cardWidth', 'order', 'hideShorts', 'moreToggle', 'save'];

  let p = await popup();
  check('a new user sees four controls, More and Save', await inSight(p), DEFAULT_PANEL);
  check('closed, with no count', await toggle(p), ['false', 'More']);
  check('the default panel fits without scrolling', await p.evaluate(() => document.documentElement.scrollHeight <= 600), true);
  await p.focus('#moreToggle');
  await p.keyboard.press('Enter');
  check('Enter opens it, and keeps the focus', [await toggle(p), await p.evaluate(() => document.activeElement.id)], [['true', 'More'], 'moreToggle']);
  check('open, everything is there', (await inSight(p)).filter((id) => !DEFAULT_PANEL.includes(id)),
    ['hideShelves', 'newerPreset', 'hideStreams', 'hideWatched', 'longerThan', 'shorterThan', 'minViews', 'Hidden videos', 'unhide', 'channelsLabel', 'feedback', 'Buy me a coffee']);
  check('open is remembered, and no setting is written', await p.evaluate(() => [window.local, window.sync]), [{ moreOpen: true }, {}]);
  await p.click('#moreToggle');
  check('closed is remembered', [await inSight(p), await p.evaluate(() => window.local)], [DEFAULT_PANEL, { moreOpen: false }]);
  check('left open, it opens open', (await toggle(await popup({}, { moreOpen: true })))[0], 'true');
  check('left closed, it opens closed', (await toggle(await popup({}, { moreOpen: false })))[0], 'false');

  // The count: each setting under More by itself, all of them, and none of the four above.
  for (const [key, value] of Object.entries({ hideShelves: true, minAgeDays: 1 / 24, hideStreams: true, hideWatched: true, longerThan: 4.5, shorterThan: 20, minViews: 500 })) {
    check(`count: ${key}`, await toggle(await popup({ [key]: value })), ['false', 'More 1 on']);
  }
  check('count: not the four above, a percentage alone, or hidden videos', await toggle(await popup(
    { maxAgeDays: 30, cardWidth: 200, order: 'newest', hideShorts: true, watchedPercent: 50 }, { hiddenVideos: ['a'] })), ['false', 'More']);

  // Settings out of sight are kept by Save, to the value.
  const all = { cardWidth: 260, maxAgeDays: 365, order: 'views', hideShorts: true, hideShelves: true, shorterThan: 20, longerThan: 4.5,
    minViews: 1000, minAgeDays: 45, hideStreams: true, hideWatched: true, watchedPercent: 60 };
  p = await popup(all);
  check('count: all of them', await toggle(p), ['false', 'More 7 on']);
  await p.click('#save');
  check('Save with More closed changes nothing out of sight', [await p.evaluate(() => window.sync), await p.locator('#status').textContent()], [all, 'Saved']);
  await p.click('#moreToggle');
  await p.uncheck('#hideStreams');
  check('the count is of what is saved', (await toggle(p))[1], 'More 7 on');
  await p.click('#save');
  check('Save updates the count', (await toggle(p))[1], 'More 6 on');
  for (const size of ['', 'dark']) {
    if (size) await p.emulateMedia({ colorScheme: 'dark' });
    const ratio = await lowestContrast(p, '#moreCount', [211, 227, 253]);
    results.push({ test: `contrast of the count${size && ', dark'}`, ok: ratio >= 4.5, got: String(ratio), expect: 'at least 4.5' });
  }

  // A limit out of sight that rules out the new one: it is shown, in sight of the message.
  p = await popup({ minAgeDays: 365 }, { moreOpen: false });
  await p.selectOption('#agePreset', { label: 'Week' });
  await p.click('#save');
  check('a clash with a setting under More opens it', [await toggle(p), await p.locator('#status').textContent(), await p.evaluate(() => window.sync), await p.evaluate(() => window.local),
    await p.evaluate(() => { const r = document.getElementById('status').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; })],
  [['true', 'More 1 on'], 'Not saved: hiding videos newer than 1 year and older than 1 week leaves none.', { minAgeDays: 365 }, { moreOpen: false }, true]);
  return results;
}

// Where each setting works, against the heading it has in the popup. Every setting
// is changed on each kind of page, and the page is compared with how it looked.
const POPUP_SCOPES = {
  'Search results only': ['search'],
  'Search, home and channel pages': ['search', 'home', 'channel'],
};
// A value that shows, and what else has to be on for it to show.
const SCOPE_VALUES = {
  cardWidth: [200], order: ['newest'], hideShorts: [true], hideShelves: [true],
  maxAgeDays: [30], minAgeDays: [30], hideStreams: [true], hideWatched: [true],
  watchedPercent: [40, { hideWatched: true }], longerThan: [15], shorterThan: [5], minViews: [10000],
};
const scopeCards = (kind) => WATCHED_KINDS[kind](watchedCard('half', 'width: 50%')) + WATCHED_KINDS[kind](watchedCard('all', 'width: 100%'));
const scopeFixture = (file) => fs.readFileSync(path.join(__dirname, 'fixtures', file), 'utf8');
const scopeShort = '<a href="/shorts/SHORT000010">s</a>';
const scopeShelf = '<ytd-shelf-renderer style="display:block"><a href="/watch?v=SHELF000001">s</a></ytd-shelf-renderer>';
const SCOPE_PAGES = {
  search: () => scopeFixture('ages-search.html').replace(/(id="contents"[^>]*>)/,
    `$1${scopeCards('signed-in.html')}<ytd-video-renderer>${scopeShort}</ytd-video-renderer>${scopeShelf}`),
  home: () => scopeFixture('ages-home.html').replace('<ytd-rich-grid-renderer>',
    `$&${scopeCards('home')}<ytd-rich-item-renderer>${scopeShort}</ytd-rich-item-renderer>${scopeShelf}`),
  // A channel's Videos tab has the home page's cards and its own search has the older ones, both
  // in ytd-browse (seen on live YouTube, 2026-12-25: a limit of a day hid every video on both).
  channel: () => SCOPE_PAGES.home().replace('<ytd-rich-grid-renderer>', `<ytd-browse page-subtype="channels"><div id="primary">$&`)
    .replace('</ytd-rich-grid-renderer>', `$&${scopeCards('signed-in.html')}</div></ytd-browse>`),
};

async function checkScope(browser) {
  const results = [];
  const check = (test, got, expect) => results.push({
    test, ok: JSON.stringify(got) === JSON.stringify(expect), got: JSON.stringify(got), expect: JSON.stringify(expect) });
  const settle = (page) => page.evaluate(() => new Promise((done) =>
    requestAnimationFrame(() => requestAnimationFrame(done))));
  // Every element with a place on the page, apart from what Search Grid itself adds.
  const look = async (page) => {
    await settle(page);
    return page.evaluate(() => JSON.stringify([...document.querySelectorAll('body *')]
      .filter((el) => !el.closest('.yt-grid-ages, .yt-grid-hide, .yt-grid-hide-channel')).map((el) => {
        const r = el.getBoundingClientRect();
        return [r.left, r.top, r.width, r.height].map(Math.round);
      })));
  };

  const popup = await (await browser.newContext({ viewport: { width: 280, height: 600 } })).newPage();
  const html = fs.readFileSync(path.join(ROOT, 'popup.html'), 'utf8').replace(/<script.*<\/script>/, '');
  await popup.route('https://popup.test/', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: html }));
  await popup.addInitScript(() => {
    const area = { get: (d, cb) => cb({ ...d, moreOpen: true, maxAgeDays: 45, minAgeDays: 12, hideWatched: true,
      hiddenVideos: ['a'], hiddenChannels: [{ id: '@one', name: 'A very long channel name that does not fit the popup' }] }), set: (o, cb) => cb() };
    window.chrome = { storage: { sync: area, local: area } };
  });
  await goTo(popup, 'https://popup.test/');
  await popup.addScriptTag({ content: fs.readFileSync(path.join(ROOT, 'popup.js'), 'utf8') });
  await popup.evaluate(() => document.dispatchEvent(new Event('DOMContentLoaded')));

  const pages = {};
  for (const [kind, build] of Object.entries(SCOPE_PAGES)) {
    pages[kind] = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
    await loadWithContentScript(pages[kind], `https://www.youtube.com/${kind === 'channel' ? '@scope/videos' : 'scope-' + kind}`, build());
  }
  const defaults = await pages.search.evaluate(() => DEFAULTS);
  const set = (page, sync) => page.evaluate((s) => chrome.storage.sync.set(s), sync);
  const where = {};
  for (const key of Object.keys(defaults)) {
    if (!SCOPE_VALUES[key]) { check(`${key}: has a value to try in SCOPE_VALUES`, false, true); continue; }
    const [value, also] = SCOPE_VALUES[key];
    where[key] = [];
    for (const [kind, page] of Object.entries(pages)) {
      await set(page, { ...defaults, ...also });
      const before = await look(page);
      await set(page, { [key]: value });
      if (await look(page) !== before) where[key].push(kind);
      await set(page, defaults);
    }
    // A setting's field has the setting's name as its id.
    const heading = await popup.evaluate((id) =>
      document.getElementById(id)?.closest('fieldset')?.querySelector('legend').textContent.trim() ?? 'none', key);
    check(`${key}: works where "${heading}" says`, where[key], POPUP_SCOPES[heading] ?? heading);
  }
  if (process.env.SCOPES) console.log(JSON.stringify(where, null, 1));
  // The two hide lists have no heading; they work on every page the filters do.
  for (const [name, local] of [['hidden videos', { hiddenVideos: ['half_______'] }], ['hidden channels', { hiddenChannels: [{ id: '@one', name: 'one' }] }]]) {
    const works = [];
    for (const [kind, page] of Object.entries(pages)) {
      const before = await look(page);
      await page.evaluate((l) => chrome.storage.local.set(l), local);
      if (await look(page) !== before) works.push(kind);
      await page.evaluate(() => chrome.storage.local.set({ hiddenVideos: [], hiddenChannels: [] }));
    }
    check(`${name}: work on every kind of page`, works, ['search', 'home', 'channel']);
  }

  // The popup for screen readers and keyboards, with every optional field showing.
  const cdp = await popup.context().newCDPSession(popup);
  const { nodes } = await cdp.send('Accessibility.getFullAXTree');
  const parents = new Map(nodes.flatMap((n) => (n.childIds || []).map((c) => [c, n])));
  const fields = nodes.filter((n) => ['spinbutton', 'combobox', 'checkbox'].includes(n.role?.value));
  check('popup: every setting has a name of its own', [fields.length, new Set(fields.map((n) => n.name?.value).filter(Boolean)).size], [14, 14]);
  const groupOf = (n) => { while (n && n.role?.value !== 'group') n = parents.get(n.nodeId); return n?.name?.value; };
  check('popup: screen readers get the heading with every setting', fields.filter((n) => !POPUP_SCOPES[groupOf(n)]).map((n) => n.name?.value), []);
  const focusable = await popup.evaluate(() => [...document.querySelectorAll('input, select, button, a[href]')].filter((el) => !el.hidden).map((el) => el.id || el.textContent));
  for (const [key, expect] of [['Tab', focusable], ['Shift+Tab', [...focusable].reverse()]]) {
    const reached = [];
    const covered = [];
    await popup.evaluate((back) => {
      document.activeElement.blur();
      const edge = document.createElement('span');
      edge.tabIndex = -1;
      if (back) document.body.append(edge); else document.body.prepend(edge);
      edge.focus();
      edge.addEventListener('blur', () => edge.remove());
    }, key !== 'Tab');
    for (let i = 0; i < focusable.length; i++) {
      await popup.keyboard.press(key);
      const [name, clear] = await popup.evaluate(() => {
        const el = document.activeElement;
        const r = el.getBoundingClientRect();
        const top = document.elementFromPoint(r.left + r.width / 2, r.top + 2);
        return [el.id || el.textContent, el === top || el.contains(top)];
      });
      reached.push(name);
      if (!clear) covered.push(name);
    }
    check(`popup: ${key} reaches everything, and nothing covers it`, [reached, covered], [expect, []]);
  }
  // At 200% the popup's window is twice as wide, up to Chrome's 800 pixels.
  const spills = () => popup.evaluate(() => [document.documentElement.scrollWidth > innerWidth,
    ...[...document.querySelectorAll('body *')].filter((el) => {
      const r = el.getBoundingClientRect();
      const box = document.body.getBoundingClientRect();
      return r.width && (r.right > box.right + 1 || (el.tagName !== 'SPAN' && el.tagName !== 'SELECT' && el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== 'inline'));
    }).map((el) => el.id || el.tagName)]);
  check('popup: nothing spills over at 100%', await spills(), [false]);
  await popup.setViewportSize({ width: 560, height: 600 });
  await popup.evaluate(() => { document.documentElement.style.zoom = 2; });
  check('popup: nothing spills over at 200%', await spills(), [false]);
  if (process.env.SHOTS) await popup.screenshot({ path: path.join(process.env.SHOTS, 'scope-popup-200.png') });
  return results;
}

// The row on a channel's Videos tab, Live tab and search. Made-up cards in the nesting seen on
// live YouTube, signed out, 2026-12-27; nobody has checked it signed in.
const CHANNEL_AGES = ['2h ago', '3d ago', 'Streamed 2w ago', '2mo ago', '1y ago', ''];
const channelCard = {
  grid: (age, id) => `<ytd-rich-item-renderer style="display:block"><yt-lockup-view-model><a href="/watch?v=${id}">${id}</a>
    <span class="ytContentMetadataViewModelMetadataText">211K</span><span class="ytContentMetadataViewModelMetadataText">${age}</span></yt-lockup-view-model></ytd-rich-item-renderer>`,
  list: (age, id) => `<ytd-video-renderer style="display:block"><a href="/watch?v=${id}">${id}</a><a href="/@one">One</a>
    <span class="inline-metadata-item">211K</span><span class="inline-metadata-item">${age}</span></ytd-video-renderer>`,
};
const channelCards = (kind, ages, from = 'C') => ages.map((age, i) => channelCard[kind](age, from + String(i).padStart(10, '0'))).join('');
const channelList = (kind, ages) => (kind === 'grid'
  ? `<ytd-rich-grid-renderer style="display:block"><div id="header">chips</div><div id="contents">${channelCards(kind, ages)}</div></ytd-rich-grid-renderer>`
  : `<ytd-section-list-renderer page-subtype="channels" style="display:block"><div id="contents"><ytd-item-section-renderer page-subtype="channels">
     <div id="contents">${channelCards(kind, ages)}</div></ytd-item-section-renderer></div></ytd-section-list-renderer>`);
const channelPage = (kind, ages, { lang = 'en', before = '' } = {}) => `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"></head><body>${before}
<ytd-browse page-subtype="channels"><ytd-two-column-browse-results-renderer page-subtype="channels"><div id="primary">${channelList(kind, ages)}</div>
</ytd-two-column-browse-results-renderer></ytd-browse></body></html>`;
const CHANNEL_PAGES = { 'Videos tab': ['grid', '/@one/videos'], 'Live tab': ['grid', '/channel/UCabcdefghijKLMNOPQRSTUV/streams'], 'channel search': ['list', '/@one/search?query=x'] };
const ALL_HIDDEN = 'Every video loaded so far is hidden.';

async function checkChannelRow(browser) {
  const results = [];
  const check = (test, got, expect) => results.push({
    test, ok: JSON.stringify(got) === JSON.stringify(expect), got: JSON.stringify(got), expect: JSON.stringify(expect) });
  const settle = (page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  const state = async (page) => {
    await settle(page);
    return page.evaluate(() => {
      const rows = [...document.querySelectorAll('.yt-grid-ages')];
      const text = (name) => rows.map((row) => row.querySelector('.yt-grid-age-' + name)).filter((el) => el && !el.hidden).map((el) => el.textContent).join();
      return [rows.length, text('count'), text('toggle'), text('empty'), [...document.querySelectorAll('ytd-browse a[href*="/watch"]')].filter((a) => a.getClientRects().length).length];
    });
  };
  const open = async (kind, address, sync, ages = CHANNEL_AGES, more) => {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
    await loadWithContentScript(page, 'https://www.youtube.com' + address, channelPage(kind, ages, more), sync);
    return page;
  };
  const press = (page, name) => page.getByRole('button', { name, exact: true }).click();
  const set = (page, area, values) => page.evaluate(([a, v]) => chrome.storage[a].set(v), [area, values]);
  const goTab = (page, address, html) => page.evaluate(([to, inner]) => {
    history.pushState({}, '', to);
    if (inner !== undefined) document.querySelector('ytd-browse[page-subtype="channels"] #primary > :not(.yt-grid-ages)').outerHTML = inner;
    document.dispatchEvent(new Event('yt-navigate-finish'));
  }, [address, html]);

  for (const [name, [kind, address]] of Object.entries(CHANNEL_PAGES)) {
    const page = await open(kind, address, {});
    check(`${name}: nothing hidden, no row`, await state(page), [0, '', '', '', 6]);
    await set(page, 'sync', { maxAgeDays: 365 });
    check(`${name}: a filter that hides nothing, no row`, await state(page), [0, '', '', '', 6]);
    await set(page, 'sync', { maxAgeDays: 7 });
    check(`${name}: hidden videos bring the row`, await state(page), [1, '3 hidden', 'Show', '', 3]);
    check(`${name}: the row is just above the videos`, await page.evaluate(() => {
      const row = document.querySelector('.yt-grid-ages');
      return [row.parentElement.id, row.nextElementSibling.localName];
    }), ['primary', kind === 'grid' ? 'ytd-rich-grid-renderer' : 'ytd-section-list-renderer']);
    await press(page, 'Show hidden videos');
    check(`${name}: Show`, await state(page), [1, '3 older shown', 'Hide', '', 6]);
    await press(page, 'Hide older videos');
    // Scrolling: YouTube adds cards to the same list.
    const more = (ages, from) => page.evaluate((html) => [...document.querySelectorAll('ytd-browse #contents')].at(-1).insertAdjacentHTML('beforeend', html), channelCards(kind, ages, from));
    await more(['1d ago', '5y ago', 'Premiered 2y ago'], 'D');
    check(`${name}: counts videos that load later`, await state(page), [1, '5 hidden', 'Show', '', 4]);
    check(`${name}: no endless updates`, await page.evaluate(() => new Promise((done) => {
      let n = 0;
      new MutationObserver((m) => { n += m.length; }).observe(document.body, { childList: true, subtree: true });
      setTimeout(() => done(n), 300);
    })), 0);
    await press(page, 'Any');
    check(`${name}: Any takes the row away`, await state(page), [0, '', '', '', 9]);

    // Every filter brings the row, not only the age.
    for (const [key, sync, n] of [['newer than', { minAgeDays: 30 }, 3], ['past streams', { hideStreams: true }, 1], ['views', { minViews: 1e6 }, 5]]) {
      const own = await open(kind, address, sync);
      check(`${name}: ${key}`, await state(own), [1, `${n} hidden`, 'Show', '', 6 - n]);
      await own.context().close();
    }

    // Nothing left to see.
    const old = await open(kind, address, { maxAgeDays: 1 }, ['3y ago', '4y ago']);
    check(`${name}: everything hidden, says so`, await state(old), [1, '2 hidden', 'Show', ALL_HIDDEN, 0]);
    await press(old, 'Show hidden videos');
    check(`${name}: everything hidden, then Show`, await state(old), [1, '2 older shown', 'Hide', '', 2]);
    await press(old, 'Hide older videos');
    await old.evaluate((html) => [...document.querySelectorAll('ytd-browse #contents')].at(-1).insertAdjacentHTML('beforeend', html), channelCards(kind, ['1h ago'], 'E'));
    check(`${name}: a new video ends "everything hidden"`, await state(old), [1, '2 hidden', 'Show', '', 1]);

    // The Hide buttons aren't counted, as on search results, but they can empty a tab too.
    const own = await open(kind, address, {}, ['1h ago', '3y ago']);
    await set(own, 'local', { hiddenVideos: ['C0000000000'] });
    check(`${name}: one video hidden with Hide, no row`, await state(own), [0, '', '', '', 1]);
    await set(own, 'sync', { maxAgeDays: 1 });
    check(`${name}: hidden by Hide and by age, nothing left`, await state(own), [1, '1 hidden', 'Show', `${ALL_HIDDEN} 1 with Hide or Hide channel: unhide in the popup.`, 0]);
    await set(own, 'sync', { maxAgeDays: 0 });
    await set(own, 'local', { hiddenVideos: ['C0000000000', 'C0000000001'] });
    check(`${name}: all hidden with Hide`, await state(own), [1, '', '', `${ALL_HIDDEN} 2 with Hide or Hide channel: unhide in the popup.`, 0]);
    if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, `channel-${kind}.png`) });
    for (const p of [page, old, own]) await p.context().close();
  }

  // The channel's own search links the channel on each card, so Hide channel empties it.
  let page = await open('list', '/@one/search?query=x', {});
  await set(page, 'local', { hiddenChannels: [{ id: '@one', name: 'One' }] });
  check('channel search: Hide channel empties it, and the row says so', await state(page), [1, '', '', `${ALL_HIDDEN} 6 with Hide or Hide channel: unhide in the popup.`, 0]);

  // From tab to tab, which share one page, and to and from search results, which stay in the document.
  page = await open('grid', '/@one/videos', { maxAgeDays: 7 });
  await press(page, 'Show hidden videos');
  await goTab(page, '/@one/streams', channelList('grid', ['1y ago', '2h ago']));
  check('another tab: one row, hidden again', await state(page), [1, '1 hidden', 'Show', '', 1]);
  await goTab(page, '/@one/featured', channelList('grid', ['1y ago', '2h ago']));
  check('a tab without the row: it leaves', await state(page), [0, '', '', '', 1]);
  await goTab(page, '/@one/search?query=x', channelList('list', ['1y ago', '2h ago', '2y ago']));
  check('on to channel search', await state(page), [1, '2 hidden', 'Show', '', 1]);

  const search = `<ytd-search hidden style="display:none"><div id="primary"><ytd-section-list-renderer><div id="contents">${rowSection(ROW_AGES)}</div></ytd-section-list-renderer></div></ytd-search>`;
  page = await open('grid', '/@one/videos', { maxAgeDays: 7 }, CHANNEL_AGES, { before: search });
  check('search results left behind: the row is on the channel, and counts only it', [await state(page), await page.evaluate(() => !!document.querySelector('ytd-browse .yt-grid-ages'))], [[1, '3 hidden', 'Show', '', 3], true]);
  const swap = (from, to, address) => page.evaluate(([a, b, url]) => {
    const [off, on] = [document.querySelector(a), document.querySelector(b)];
    off.hidden = true; off.style.display = 'none';
    on.hidden = false; on.style.display = 'block';
    history.pushState({}, '', url);
    document.dispatchEvent(new Event('yt-navigate-finish'));
  }, [from, to, address]);
  await swap('ytd-browse', 'ytd-search', '/results?search_query=one');
  check('back to search: the row and its count go along', [(await state(page)).slice(0, 4), await page.evaluate(() => !!document.querySelector('ytd-search .yt-grid-ages'))], [[1, '5 hidden', 'Show', ''], true]);
  await swap('ytd-search', 'ytd-browse', '/@one/videos');
  check('and back to the channel', [await state(page), await page.evaluate(() => !!document.querySelector('ytd-browse .yt-grid-ages'))], [[1, '3 hidden', 'Show', '', 3], true]);
  await page.evaluate(() => {
    const old = document.querySelector('ytd-browse');
    const next = old.cloneNode(true);
    next.querySelector('.yt-grid-ages').remove();
    next.querySelectorAll('ytd-rich-item-renderer').forEach((c, i) => { c.style.display = 'block'; if (i > 3) c.remove(); });
    old.hidden = true; old.style.display = 'none';
    old.after(next);
  });
  check('an older channel page left behind: only the one in view counts', (await state(page)).slice(0, 4), [1, '2 hidden', 'Show', '']);

  // The other languages: a day, a finished stream and a year, as each writes them.
  for (const [lang, { pages: [code], ages }] of Object.entries(LANGUAGES)) {
    const said = (english) => ages.find(([e]) => e === english);
    const [day, years] = [said('3 days ago'), said('4 years ago')];
    for (const [name, [kind, address]] of Object.entries(CHANNEL_PAGES)) {
      const p = await open(kind, address, { maxAgeDays: 7 }, [day[1][0], years[1][0], day[2][0], years[2][0]], { lang: code });
      check(`${lang}: ${name}`, await state(p), [1, '2 hidden', 'Show', '', 2]);
      await p.context().close();
    }
  }
  return results;
}

// Keyboard, screen reader names and announcements, and contrast (content.js, grid.css, popup), on
// made-up pages. No screen reader runs here: names and roles are what Chrome hands to one.
const A11Y_PAGES = {
  search: { url: ROW_URL, kind: 'signed-in.html' },
  'search, lockups': { url: ROW_URL, kind: 'signed-out.html' },
  home: { url: 'https://www.youtube.com/', kind: 'home' },
};
const A11Y_CARDS = [['one', by('/@alpha', 'Alpha')], ['two', by('/@alpha', 'Alpha')], ['three', by('/@beta', 'Beta')], ['four', by('/@gamma', 'Gamma')]];
// The lowest contrast between text and what is behind it, for the elements given.
const lowestContrast = (page, selector, behind) => page.evaluate(([sel, base]) => {
  const rgba = (c) => { const v = c.match(/[\d.]+/g).map(Number); return v.length < 4 ? [...v, 1] : v; };
  const over = (top, under) => top.slice(0, 3).map((v, i) => v * top[3] + under[i] * (1 - top[3]));
  const lum = (c) => c.map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((t, v, i) => t + v * [0.2126, 0.7152, 0.0722][i], 0);
  const found = [...document.querySelectorAll(sel)].filter((el) => el.getClientRects().length);
  return found.length && Math.min(...found.map((el) => {
    const chain = [];
    for (let e = el; e && e !== document.body && e !== document.documentElement; e = e.parentElement) chain.unshift(rgba(getComputedStyle(e).backgroundColor));
    const back = chain.reduce((under, c) => over(c, under), base);
    const [a, b] = [lum(over(rgba(getComputedStyle(el).color), back)), lum(back)].sort((x, y) => y - x);
    return Math.round((a + 0.05) / (b + 0.05) * 100) / 100;
  }));
}, [selector, behind]);

async function checkAccessibility(browser) {
  const results = [];
  const check = (test, got, expect) => results.push({
    test, ok: JSON.stringify(got) === JSON.stringify(expect), got: JSON.stringify(got), expect: JSON.stringify(expect) });
  const enough = (test, ratio) => results.push({ test, ok: ratio >= 4.5, got: String(ratio), expect: '4.5 or more' });
  const QUIET = 1000; // longer than QUIET_MS in content.js
  const pageOf = (cards, home, dark) => `<!doctype html><html lang="en"${dark ? ' dark' : ''}><head><meta charset="utf-8"><style>
    body { background: ${dark ? '#0f0f0f' : '#fff'}; } ytd-rich-item-renderer, ytd-video-renderer, ytd-section-list-renderer { display: block; min-height: 60px; }</style></head><body>${home
    ? `<ytd-rich-grid-renderer>${cards}</ytd-rich-grid-renderer>`
    : `<ytd-search><div id="primary"><ytd-section-list-renderer><div id="contents">${section(cards)}</div></ytd-section-list-renderer></div></ytd-search>`}</body></html>`;
  const open = async (url, html, sync = {}) => {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
    await loadWithContentScript(page, url, html, sync);
    // Everything a screen reader is told, in order.
    await page.evaluate(() => {
      window.told = [];
      new MutationObserver((records) => records.forEach((r) => r.addedNodes.forEach((n) => {
        const el = n.nodeType === 1 ? n : n.parentElement;
        if (el && el.closest('[role="status"], [role="alert"], [aria-live]') && n.textContent) window.told.push(n.textContent);
      }))).observe(document, { childList: true, subtree: true, characterData: true });
    });
    return page;
  };
  const told = async (page) => {
    await page.waitForTimeout(QUIET);
    return page.evaluate(() => window.told.splice(0));
  };
  const focused = (page) => page.evaluate(() => {
    const el = document.activeElement;
    return el === document.body ? 'nothing' : el.getAttribute('aria-label') || el.textContent.trim();
  });
  const ring = (page) => page.evaluate(() => {
    const s = getComputedStyle(document.activeElement);
    return s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2 && s.visibility === 'visible';
  });

  await Promise.all(Object.entries(A11Y_PAGES).map(async ([where, { url, kind }]) => {
    const t = (name) => `${where}: ${name}`;
    const home = kind === 'home';
    const card = CHANNEL_KINDS[kind];
    const html = pageOf(A11Y_CARDS.map((c) => card(...c)).join(''), home);
    let page = await open(url, html);

    // Tab through the whole page: every button is reached, in order, with a name and a ring.
    const wanted = await page.evaluate(() => [...document.querySelectorAll('.yt-grid-ages button, .yt-grid-hide, .yt-grid-hide-channel')]
      .filter((b) => b.getClientRects().length).length);
    const names = [];
    const rings = [];
    for (let i = 0; i < 60; i++) {
      await page.keyboard.press('Tab');
      if (await focused(page) === 'nothing') break;
      if (!await page.evaluate(() => document.activeElement.matches('button'))) continue;
      names.push(await focused(page));
      rings.push(await ring(page));
    }
    check(t('Tab reaches every button, each with its own name'), [names.length, names], [wanted, [
      ...(home ? [] : ['Any', 'Hour', 'Day', 'Week', 'Month', 'Year']),
      ...A11Y_CARDS.flatMap(([id, byline]) => [`Hide ${id}`, `Hide channel ${byline.match(/>(\w+)<\/a>$/)[1]}`])]]);
    check(t('each shows the focus'), rings.every(Boolean), true);
    check(t('Chrome gives a screen reader the same names'), await page.getByRole('button', { name: 'Hide channel Beta', exact: true }).count(), 1);
    await page.focus('[data-ch="two"] > .yt-grid-hide');
    await page.waitForFunction(() => getComputedStyle(document.activeElement).opacity === '1').catch(() => {});
    check(t('a focused Hide can be seen'), await page.evaluate(() => getComputedStyle(document.activeElement).opacity), '1');
    await told(page);

    // Hide with the keyboard: on to the next card, and from the last one back.
    await page.keyboard.press('Enter');
    check(t('Hide goes on to the next video'), [await focused(page), await told(page)], ['Hide three', ['1 video hidden']]);
    await page.focus('[data-ch="four"] > .yt-grid-hide');
    await page.keyboard.press('Space');
    check(t('Hide on the last video goes back one'), await focused(page), 'Hide three');
    await told(page);

    // A reused card: the names follow.
    await page.evaluate(() => {
      const [title] = [...document.querySelectorAll('[data-ch="three"] a[href*="/watch"]')];
      title.textContent = 'Another';
      document.querySelectorAll('[data-ch="three"] a[href*="/@"]').forEach((a) => { a.setAttribute('href', '/@delta'); if (a.textContent) a.textContent = 'Delta'; });
      document.querySelector('[data-ch="three"]').append(document.createElement('i'));
    });
    await page.waitForTimeout(100);
    check(t('a reused card gets new names'), await page.evaluate(() => [...document.querySelectorAll('[data-ch="three"] > button')]
      .map((b) => b.getAttribute('aria-label'))), ['Hide Another', 'Hide channel Delta']);
    await page.context().close();

    // Hide channel: to Undo, and from there back to the videos by each way out.
    for (const [key, then, count] of [['Enter', 'Hide channel Alpha', 4], ['Tab', 'Hide channel Beta', 2], ['Shift+Tab', 'Hide channel Beta', 2], ['Escape', 'Hide channel Beta', 2]]) {
      page = await open(url, html);
      await told(page);
      await page.focus('[data-ch="one"] > .yt-grid-hide-channel');
      await page.keyboard.press('Enter');
      const first = [await focused(page), await ring(page), await told(page)];
      if (key === 'Enter') check(t('Hide channel goes to Undo, and says how many went'), first, ['Undo', true, ['Channel hidden: Alpha, 2 videos']]);
      await page.keyboard.press(key);
      check(t(`${key} on Undo goes back to the videos`), [await focused(page), await page.locator('[data-ch]').filter({ visible: true }).count()], [then, count]);
      if (key === 'Enter') check(t('Undo says so once'), await told(page), ['Channel shown: Alpha, 2 videos']);
      await page.context().close();
    }

    // With the mouse the focus isn't moved.
    page = await open(url, html);
    await page.hover('[data-ch="one"]');
    await page.click('[data-ch="one"] > .yt-grid-hide');
    check(t('a mouse click moves no focus to another card'), await page.evaluate(() => document.activeElement.matches('.yt-grid-hide') && document.activeElement.getClientRects().length > 0), false);
    await page.context().close();
  }));

  // The number, once, however the cards arrive.
  const old = (n, from = 0) => Array.from({ length: n }, (_, i) => rowCard('3y ago', from + i)).join('');
  let page = await open(ROW_URL, pageOf(old(3) + rowCard('1h ago', 90), false));
  const press = async (name) => { await page.getByRole('button', { name, exact: true }).focus(); await page.keyboard.press('Enter'); };
  await told(page);
  await press('Week');
  check('a limit: the number once', await told(page), ['3 videos hidden']);
  check('which limit is on can be read', await page.getByRole('button', { name: 'Week', exact: true, pressed: true }).count(), 1);
  await press('Show hidden videos');
  check('Show: the number once, and the focus stays', [await told(page), await focused(page)], [['3 older videos shown'], 'Hide older videos']);
  await press('Hide older videos');
  check('Hide: the number once', await told(page), ['3 videos hidden']);
  await page.evaluate(async (cards) => {
    for (const html of cards) {
      document.querySelector('ytd-item-section-renderer > #contents').insertAdjacentHTML('beforeend', html);
      await new Promise((done) => setTimeout(done, 60));
    }
  }, Array.from({ length: 12 }, (_, i) => old(1, 20 + i)));
  check('twelve cards, one after another: one message', await told(page), ['15 videos hidden']);
  await page.evaluate((html) => document.querySelector('ytd-item-section-renderer > #contents').insertAdjacentHTML('beforeend', html), rowCard('2h ago', 60));
  check('a video that stays: no message', await told(page), []);
  await press('Any');
  check('Any: says that nothing is hidden', await told(page), ['No videos hidden']);
  await press('Year');
  await page.evaluate(() => {
    history.pushState({}, '', '/watch?v=x');
    document.querySelector('ytd-search').remove();
    document.dispatchEvent(new Event('yt-navigate-finish'));
  });
  check('leaving the page: no message', await told(page), []);
  const { nodes } = await (await page.context().newCDPSession(page)).send('Accessibility.getFullAXTree');
  check('the messages are where a screen reader finds them', nodes.some((n) => !n.ignored && n.role?.value === 'status'), true);
  await page.context().close();

  page = await open(ROW_URL, pageOf(rowCard('3d ago', 1), false), { minAgeDays: 30 });
  await told(page);
  await press('Week');
  check('a limit that turns another off says so', await told(page), ['No videos hidden. Turned off: hide newer than 1 month']);
  await page.context().close();

  // A channel tab, where the row leaves with the last hidden video.
  for (const [name, [kind, address]] of Object.entries(CHANNEL_PAGES)) {
    page = await open('https://www.youtube.com' + address, channelPage(kind, ['1h ago', '3y ago']), { maxAgeDays: 7 });
    await told(page);
    await press('Any');
    check(`${name}: Any takes the row away, and the focus goes to the first video`, [await focused(page), await told(page)], ['C0000000000', ['No videos hidden']]);
    await page.context().close();
  }

  // Contrast in both themes, at rest and pointed at. Hide sits on the card, so on the page's colour.
  for (const dark of [false, true]) {
    const base = dark ? [15, 15, 15] : [255, 255, 255];
    const theme = dark ? 'dark' : 'light';
    page = await open(ROW_URL, pageOf(A11Y_CARDS.map((c) => CHANNEL_KINDS['signed-in.html'](...c)).join('') + old(1), false, dark), { maxAgeDays: 45, minAgeDays: 1 });
    await page.getByRole('button', { name: 'Show hidden videos' }).click();
    enough(`${theme}: the row`, await lowestContrast(page, '.yt-grid-ages > :not([hidden])', base));
    for (const button of await page.locator('.yt-grid-ages button:visible').all()) {
      await button.hover();
      enough(`${theme}: ${await button.textContent()}, pointed at`, await lowestContrast(page, '.yt-grid-ages button:hover', base));
    }
    for (const [on, colour] of [['white', [255, 255, 255]], ['black', [0, 0, 0]]]) {
      enough(`${theme}: Hide and Hide channel on ${on}`, await lowestContrast(page, '.yt-grid-hide, .yt-grid-hide-channel', colour));
    }
    await page.focus('[data-ch="one"] > .yt-grid-hide-channel');
    await page.keyboard.press('Enter');
    enough(`${theme}: Undo, focused`, await lowestContrast(page, '.yt-grid-undo span, .yt-grid-undo button', base));
    await page.hover('.yt-grid-undo button');
    enough(`${theme}: Undo, pointed at`, await lowestContrast(page, '.yt-grid-undo button:hover', base));
    if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, `a11y-${theme}.png`) });
    await page.context().close();
  }

  // The popup, with everything in it open.
  const p = await (await browser.newContext({ viewport: { width: 264, height: 600 } })).newPage();
  const html = fs.readFileSync(path.join(ROOT, 'popup.html'), 'utf8').replace(/<script.*<\/script>/, '');
  await p.route('https://popup.test/', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: html }));
  await p.addInitScript(() => {
    window.sync = { maxAgeDays: 45, minAgeDays: 2, hideWatched: true };
    window.local = { moreOpen: true, hiddenVideos: ['v1', 'v2'], hiddenChannels: ['Alpha', 'Beta', 'Gamma'].map((name) => ({ id: '@' + name, name })) };
    const area = (data) => ({ get: (d, cb) => cb({ ...d, ...data }), set: (o, cb) => { Object.assign(data, o); cb(); } });
    window.chrome = { storage: { sync: area(window.sync), local: area(window.local) } };
  });
  await goTo(p, 'https://popup.test/');
  await p.addScriptTag({ content: fs.readFileSync(path.join(ROOT, 'popup.js'), 'utf8') });
  await p.evaluate(() => document.dispatchEvent(new Event('DOMContentLoaded')));
  const total = await p.evaluate(() => [...document.querySelectorAll('input, select, button, a')].filter((el) => el.getClientRects().length).length);
  const stops = [];
  for (let i = 0; i < 60; i++) {
    await p.keyboard.press('Tab');
    const stop = await p.evaluate(() => {
      const el = document.activeElement;
      if (el === document.body) return null;
      const s = getComputedStyle(el), r = el.getBoundingClientRect();
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return { id: el.id || el.textContent, ring: s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2, seen: el === top || el.contains(top) };
    });
    if (!stop) break;
    stops.push(stop);
  }
  check('popup: Tab reaches every control', [stops.length, new Set(stops.map((s) => s.id)).size >= total - 2], [total, true]);
  check('popup: each shows the focus, not under the sticky heading', stops.filter((s) => !s.ring || !s.seen), []);
  const { nodes: tree } = await (await p.context().newCDPSession(p)).send('Accessibility.getFullAXTree');
  const controls = tree.filter((n) => !n.ignored && ['spinbutton', 'combobox', 'checkbox', 'button', 'link'].includes(n.role?.value));
  check('popup: every control has a name of its own', [controls.length, controls.filter((n) => !n.name?.value).length, new Set(controls.map((n) => n.name.value)).size], [total, 0, total]);
  check('popup: checkboxes say if they are on', controls.filter((n) => n.role.value === 'checkbox')
    .map((n) => n.properties.find((q) => q.name === 'checked')?.value.value), ['false', 'false', 'false', 'true']);
  enough('popup: contrast', await lowestContrast(p, 'h1, h2, legend, label, .hint, button, .support a', [255, 255, 255]));
  await p.focus('#hideShorts');
  await p.keyboard.press('Space');
  await p.focus('#save');
  await p.keyboard.press('Enter');
  check('popup: Space ticks, Enter saves, and it says so', [await p.evaluate(() => window.sync.hideShorts), await p.locator('#status').textContent()], [true, 'Saved']);
  enough('popup: contrast of "Saved"', await lowestContrast(p, '#status', [255, 255, 255]));
  await p.selectOption('#agePreset', '0');
  await p.focus('#agePreset');
  await p.keyboard.press('End');
  check('popup: the arrow keys can pass Custom', await p.evaluate(() => [document.activeElement.id, document.getElementById('agePreset').value, document.getElementById('customAge').hidden]), ['agePreset', 'custom', false]);
  const now = () => p.evaluate(() => [document.activeElement.getAttribute('aria-label') || document.activeElement.textContent, document.getElementById('spoken').textContent]);
  await p.focus('#unhide');
  await p.keyboard.press('Enter');
  check('popup: Unhide all videos keeps the focus', [await now(), await p.locator('#unhide').getAttribute('aria-disabled')], [['Unhide all videos', 'No videos hidden'], 'true']);
  enough('popup: contrast of the button when there is nothing to unhide', await lowestContrast(p, '#unhide', [255, 255, 255]));
  await p.getByRole('button', { name: 'Unhide Beta' }).focus();
  await p.keyboard.press('Enter');
  check('popup: Unhide goes on to the next channel', await now(), ['Unhide Gamma', 'Unhidden: Beta. 2 hidden channels left']);
  await p.keyboard.press('Enter');
  check('popup: from the last one, back one', await now(), ['Unhide Alpha', 'Unhidden: Gamma. 1 hidden channel left']);
  await p.keyboard.press('Enter');
  check('popup: none left, to the heading', await now(), ['Hidden channels', 'Unhidden: Alpha. No hidden channels left']);
  return results;
}

async function main() {
  const { chromium } = resolvePlaywright();
  const launch = () => chromium.launch({ headless: true, executablePath: CHROME });
  // Each big group gets its own browser, closed after, so its many pages don't pile up in memory.
  const alone = async (group) => {
    const own = await launch();
    try { return await group(own); } finally { await own.close(); }
  };
  const browser = await launch();
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();

  const failures = [];
  let checks = 0;

  for (const file of ['signed-out.html', 'signed-in.html']) {
    const { gridFound, gridWidth, results } = await checkFixture(page, file);
    console.log(`\n${file}  (grid ${gridFound ? gridWidth + 'px' : 'NOT FOUND'})`);
    if (!gridFound) failures.push(`${file}: no display:grid container found`);

    for (const r of results) {
      checks++;
      const ok = r.actual === r.expect;
      const stackNote =
        r.stacked === undefined ? '' : r.stacked ? '  stacked✓' : '  NOT-STACKED✗';
      console.log(
        `  ${ok ? 'PASS' : 'FAIL'}  ${r.test.padEnd(18)} expect ${r.expect.padEnd(4)} ` +
        `got ${r.actual.padEnd(4)} (${r.width}px)${stackNote}`
      );
      if (!ok) failures.push(`${file}: ${r.test} expected ${r.expect}, got ${r.actual}`);
      if (r.stacked === false) {
        checks++;
        failures.push(`${file}: ${r.test} lockup did not stack vertically`);
      }
    }

    // The grid must reflow: narrower cards => more columns. Use a wide vs
    // narrow setting far enough apart that the fixture's handful of cells
    // shows the change (at 1000px: 500px cards => 1 col, 150px => many).
    await checkFixture(page, file); // reset CSS var to default via re-inject
    const colsWide = await measureColumns(page, 500);
    const colsNarrow = await measureColumns(page, 150);
    checks++;
    const reflowOk = colsNarrow > colsWide;
    console.log(
      `  ${reflowOk ? 'PASS' : 'FAIL'}  reflow             500px=${colsWide}col 150px=${colsNarrow}col`
    );
    if (!reflowOk) failures.push(`${file}: grid did not add columns as cards narrow (${colsWide} -> ${colsNarrow})`);
  }

  console.log('\nhide button');
  const hidePage = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  for (const r of await checkHide(hidePage)) {
    checks++;
    console.log(`  ${r.ok ? 'PASS' : 'FAIL'}  ${r.test.padEnd(18)} shown/present [dated, undated] = ${JSON.stringify(r.got)}`);
    if (!r.ok) failures.push(`hide button: ${r.test} got ${JSON.stringify(r.got)}`);
  }

  for (const file of ['ages-search.html', 'ages-home.html']) {
    const agePage = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
    const { parsed, cards } = await checkAges(agePage, file);
    if (file === 'ages-search.html') {
      console.log('\nageInMinutes');
      AGE_CASES.forEach(([text, expected], i) => {
        checks++;
        const ok = parsed[i] === expected;
        console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${JSON.stringify(text).padEnd(40)} ${parsed[i]}`);
        if (!ok) failures.push(`ageInMinutes(${JSON.stringify(text)}) expected ${expected}, got ${parsed[i]}`);
      });
    }
    console.log(`\n${file}  (30 days)`);
    checks++;
    if (!cards.length) failures.push(`${file}: no cards found`);
    for (const c of cards) {
      checks++;
      const ok = c.got === c.expect;
      console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${c.test.padEnd(20)} expect ${c.expect.padEnd(6)} got ${c.got}`);
      if (!ok) failures.push(`${file}: ${c.test} expected ${c.expect}, got ${c.got}`);
    }
  }

  console.log('\nage row and popup');
  for (const r of await alone(checkAgeRow)) {
    checks++;
    console.log(`  ${r.ok ? 'PASS' : 'FAIL'}  ${r.test}`);
    if (!r.ok) failures.push(`age row: ${r.test}: expected ${r.expect}, got ${r.got}`);
  }

  console.log('\npopup: More');
  for (const r of await alone(checkMore)) {
    checks++;
    console.log(`  ${r.ok ? 'PASS' : 'FAIL'}  ${r.test}`);
    if (!r.ok) failures.push(`popup, More: ${r.test}: expected ${r.expect}, got ${r.got}`);
  }

  console.log('\nnewest first');
  for (const r of await alone(checkOrder)) {
    checks++;
    console.log(`  ${r.ok ? 'PASS' : 'FAIL'}  ${r.test}`);
    if (!r.ok) failures.push(`newest first: ${r.test}: expected ${r.expect}, got ${r.got}`);
  }

  console.log('\nother languages');
  for (const r of await alone(checkLanguages)) {
    checks++;
    console.log(`  ${r.ok ? 'PASS' : 'FAIL'}  ${r.test}`);
    if (!r.ok) failures.push(`other languages: ${r.test}: expected ${r.expect}, got ${r.got}`);
  }

  console.log('\nhide Shorts and shelves');
  for (const r of await alone(checkKinds)) {
    checks++;
    console.log(`  ${r.ok ? 'PASS' : 'FAIL'}  ${r.test}`);
    if (!r.ok) failures.push(`hide Shorts and shelves: ${r.test}: expected ${r.expect}, got ${r.got}`);
  }

  console.log('\nlength and views');
  for (const r of await alone(checkLimits)) {
    checks++;
    console.log(`  ${r.ok ? 'PASS' : 'FAIL'}  ${r.test}`);
    if (!r.ok) failures.push(`length and views: ${r.test}: expected ${r.expect}, got ${r.got}`);
  }

  console.log('\nhide channel');
  for (const r of await alone(checkChannels)) {
    checks++;
    console.log(`  ${r.ok ? 'PASS' : 'FAIL'}  ${r.test}`);
    if (!r.ok) failures.push(`hide channel: ${r.test}: expected ${r.expect}, got ${r.got}`);
  }

  console.log('\nnewer than, ranges and past streams');
  for (const r of await alone(checkRange)) {
    checks++;
    console.log(`  ${r.ok ? 'PASS' : 'FAIL'}  ${r.test}`);
    if (!r.ok) failures.push(`range: ${r.test}: expected ${r.expect}, got ${r.got}`);
  }

  console.log('\nhide watched');
  for (const r of await alone(checkWatched)) {
    checks++;
    console.log(`  ${r.ok ? 'PASS' : 'FAIL'}  ${r.test}`);
    if (!r.ok) failures.push(`hide watched: ${r.test}: expected ${r.expect}, got ${r.got}`);
  }

  console.log('\nwhere each setting works');
  for (const r of await alone(checkScope)) {
    checks++;
    console.log(`  ${r.ok ? 'PASS' : 'FAIL'}  ${r.test}`);
    if (!r.ok) failures.push(`where each setting works: ${r.test}: expected ${r.expect}, got ${r.got}`);
  }

  console.log('\nthe row on channel pages');
  for (const r of await alone(checkChannelRow)) {
    checks++;
    console.log(`  ${r.ok ? 'PASS' : 'FAIL'}  ${r.test}`);
    if (!r.ok) failures.push(`the row on channel pages: ${r.test}: expected ${r.expect}, got ${r.got}`);
  }

  console.log('\nkeyboard, names, announcements and contrast');
  for (const r of await alone(checkAccessibility)) {
    checks++;
    console.log(`  ${r.ok ? 'PASS' : 'FAIL'}  ${r.test}`);
    if (!r.ok) failures.push(`accessibility: ${r.test}: expected ${r.expect}, got ${r.got}`);
  }

  console.log('\nmany results');
  for (const r of await alone(checkManyResults)) {
    checks++;
    console.log(`  ${r.ok ? 'PASS' : 'FAIL'}  ${r.test}`);
    if (!r.ok) failures.push(`many results: ${r.test}: expected ${r.expect}, got ${r.got}`);
  }

  console.log('\nremembered cards');
  for (const r of await alone(checkRemembered)) {
    checks++;
    console.log(`  ${r.ok ? 'PASS' : 'FAIL'}  ${r.test}`);
    if (!r.ok) failures.push(`remembered cards: ${r.test}: expected ${r.expect}, got ${r.got}`);
  }

  await browser.close();

  console.log(`\n${checks - failures.length}/${checks} checks passed.`);
  if (failures.length) {
    console.error('\nFAILURES:');
    for (const f of failures) console.error('  - ' + f);
    process.exit(1);
  }
  console.log('All checks passed.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
