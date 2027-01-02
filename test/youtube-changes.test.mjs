// Does Search Grid notice when YouTube changes? Made-up pages, one thing changed at a
// time, for scripts/check-youtube.mjs, and for the popup's notice. No network.
//
// Run: node test/youtube-changes.test.mjs   (needs what grid.test.mjs needs)
import fs from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { resolvePlaywright } from './playwright.mjs';
import { checkYouTube } from '../scripts/check-youtube.mjs';

const read = (file) => fs.readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const SEARCH = read('test/fixtures/made-up-search.html');
const CHANNEL = read('test/fixtures/made-up-channel.html');
const CONTENT_JS = read('content.js');

let failed = 0;
let passed = 0;
function check(name, got, expected) {
  const ok = isDeepStrictEqual(got, expected);
  if (ok) passed++; else failed++;
  if (!ok) console.log(`  FAIL  ${name}\n        expected ${JSON.stringify(expected)}\n        got      ${JSON.stringify(got)}`);
}
// Changes the page, and fails if the thing to change isn't there.
const swap = (html, from, to) => {
  const out = html.replaceAll(from, to);
  if (out === html) throw new Error(`nothing to change: ${from}`);
  return out;
};
const PAGE = {
  search: { name: 'Search', url: 'https://www.youtube.com/results?search_query=x', wants: ['age', 'length', 'views', 'channel', 'grid', 'shorts', 'live'] },
  channel: { name: 'Channel', url: 'https://www.youtube.com/@x/streams', wants: ['age', 'length', 'views', 'live', 'streams'] },
};

const { chromium } = resolvePlaywright();
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome' });

// Runs the command's own check on one made-up page: how it ends, and what it says changed.
async function command(kind, answer) {
  const context = await browser.newContext({ locale: 'en-US' });
  const opened = [];
  await context.route('**/*', (route) => {
    opened.push(route.request().url());
    return route.fulfill({ status: 200, contentType: 'text/html', ...(typeof answer === 'string' ? { body: answer } : answer(route.request().url())) });
  });
  const said = [];
  const pages = [].concat(kind).map((k) => PAGE[k]);
  const end = await checkYouTube(context, { pages, pause: 0, patience: 300, say: (line) => said.push(line) });
  await context.close();
  return { end, changed: said.filter((l) => l.startsWith('  CHANGED: ')).map((l) => l.slice(11, -1)), said: said.join('\n'), opened };
}

const same = await command(['search', 'channel'], (url) => ({ body: url.includes('/results') ? SEARCH : CHANNEL }));
check('nothing changed', [same.end, same.changed], [0, []]);
check('what it read', same.said.match(/^ {2}\d.*$/gm), [
  '  15 videos, 12 of them finished: age on 12, length on 12, views on 12, channel on 12. 3 live, 1 past streams, 3 rows with Shorts.',
  '  15 videos, 12 of them finished: age on 12, length on 12, views on 12, channel on 0. 2 live, 12 past streams.']);
check('one request for each page', same.opened.length, 2);

const META = 'inline-metadata-item';
const ROW = 'ytContentMetadataViewModelMetadataText';
for (const [what, kind, html, changed] of [
  ['age: other words', 'search', swap(SEARCH, / ago</g, ' back<'), ['no age found on 12 of 12 videos', 'no view count found on 12 of 12 videos']],
  ['age: words, and views said in full', 'search', swap(swap(SEARCH, / ago</g, ' back<'), /([KM]|693)<\/span>/g, '$1 views</span>'), ['no age found on 12 of 12 videos']],
  ['age and views: another class', 'search', swap(SEARCH, META, 'metadata-2027'), ['no age found on 12 of 12 videos', 'no view count found on 12 of 12 videos']],
  ['age: weeks only', 'search', swap(SEARCH, /(\d+)(h|d) ago/g, '$1$2 back'), ['no age found on 7 of 12 videos', 'no view count found on 7 of 12 videos']],
  ['age: one video', 'search', swap(SEARCH, '>6d ago<', '>last Monday<'), []],
  ['length: another tag', 'search', swap(SEARCH, 'badge-shape', 'badge-2027'), ['no length found on 15 of 15 videos', 'no live mark found on any of 15 videos, on a page that should have live ones']],
  ['length: other words', 'search', swap(SEARCH, /(\d+):(\d\d)<\/div>/g, '$1 min $2<\/div>'), ['no length found on 12 of 12 videos']],
  ['views: other words', 'search', swap(SEARCH, /(\d)([KM]?)<\/span><span/g, '$1$2 plays</span><span'), ['no view count found on 12 of 12 videos']],
  ['channel: another address', 'search', swap(SEARCH, '/@', '/c/'), ['no channel link found on 12 of 12 videos']],
  ['live: another class', 'search', swap(SEARCH, 'ytBadgeShapeLive', 'ytBadgeShapeNow'), ['no live mark found on any of 15 videos, on a page that should have live ones']],
  ['Shorts: another address', 'search', swap(SEARCH, '/shorts/', '/brief/'), ['3 results link to neither a video nor a Short']],
  ['Shorts: thumbnail has another id', 'search', swap(SEARCH, 'id="thumbnail"', 'id="picture"'), ['Hide Shorts leaves 1 of 3 rows with Shorts']],
  ['cards: another tag', 'search', swap(SEARCH, 'ytd-video-renderer', 'ytd-video-2027'), ['no video card recognized, though the page links to 16 videos']],
  ['results: another list', 'search', swap(SEARCH, 'ytd-item-section-renderer', 'ytd-item-2027'), ["the results aren't laid out as a grid"]],
  ['channel page, age: other words', 'channel', swap(CHANNEL, / ago</g, ' back<'), ['no age found on 12 of 12 videos', 'no view count found on 12 of 12 videos']],
  ['channel page, age and views: another class', 'channel', swap(CHANNEL, ROW, 'ytNewText'), ['no age found on 12 of 12 videos', 'no view count found on 12 of 12 videos']],
  ['channel page, streams: other words', 'channel', swap(CHANNEL, 'Streamed ', ''), ['no "Streamed ..." found on any of 12 finished videos of a Live tab']],
  ['channel page, live: another class', 'channel', swap(CHANNEL, 'ytBadgeShapeThumbnailLive', 'ytBadgeShapeNow'), ['no live mark found on any of 15 videos, on a page that should have live ones']],
  ['channel page, cards: another tag', 'channel', swap(CHANNEL, 'ytd-rich-item-renderer', 'ytd-rich-2027'), ['no video card recognized, though the page links to 15 videos']],
]) {
  const { end, changed: got } = await command(kind, html);
  check(what, [got, end], [changed, changed.length ? 1 : 0]);
}

// YouTube refuses: it stops at once, and says that it checked nothing.
for (const [what, answer, words] of [
  ['429', () => ({ status: 429, body: SEARCH }), 'it answered 429'],
  ['403', () => ({ status: 403, body: 'Forbidden' }), 'it answered 403'],
  ['consent page', (url) => (url.includes('consent.') ? { body: 'Before you continue' } : { body: '<script>location.replace("https://consent.youtube.com/m")</script>' }), 'it went to consent.youtube.com/m instead'],
]) {
  const got = await command(['search', 'channel'], answer);
  check(`refused, ${what}`, [got.end, got.said.includes(words), got.opened.some((u) => u.includes('/streams')), got.changed], [2, true, false, []]);
}
const noShorts = await command('search', SEARCH.replace(/<ytd-video-renderer>.*?<\/ytd-video-renderer>/gs, (card) => (card.includes('/shorts/') ? '' : card)));
check('no Shorts came', [noShorts.end, noShorts.changed, /Hide Shorts was not checked/.test(noShorts.said)], [2, [], true]);
const allShorts = await command('search', SEARCH.replace(/<ytd-video-renderer>.*?<\/ytd-video-renderer>/gs, (card) => (card.includes('/shorts/') ? card.repeat(3) : card.includes('LIVE') ? card : '')));
check('only Shorts and live videos', [allShorts.end, allShorts.changed], [0, []]);
const shelf = '<grid-shelf-view-model><a href="/shorts/MADEUP00040">A Short</a></grid-shelf-view-model>';
const shelves = await command('search', SEARCH.replace(/<ytd-video-renderer>.*<\/ytd-video-renderer>/s, shelf.repeat(6)).replace('</body>', '<!-- no live ones either --></body>'));
check('only shelves of Shorts: the grid is not judged', shelves.changed.filter((c) => !c.startsWith('no live mark')), []);
const few = await command('search', '<html><body><a href="/watch?v=1">one</a></body></html>');
check('a page with nothing on it', [few.end, few.changed, /only 1 videos came/.test(few.said)], [2, [], true]);

// The extension's own answer to the popup.
async function asked(url, html, sync, local = {}) {
  const page = await browser.newPage();
  await page.route('**/*', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: html }));
  await page.addInitScript(([s, l]) => {
    const area = (data) => ({ get: (d, cb) => cb({ ...d, ...data }), set() { window.stored = true; } });
    window.chrome = { storage: { sync: area(s), local: area(l), onChanged: { addListener() {} } },
      runtime: { onMessage: { addListener: (f) => { window.ask = f; } } } };
  }, [sync, local]);
  await page.goto(url);
  await page.addScriptTag({ content: CONTENT_JS });
  const got = await page.evaluate(() => { let a; window.ask('something else', {}, () => { a = 'answered'; }); if (a) return a; window.ask('what is missing', {}, (x) => { a = x; }); return [a, !!window.stored]; });
  await page.close();
  check('asking stores nothing', got[1], false);
  return got[0] && [got[0].missing, got[0].count, got[0].knownLanguage].slice(0, got[0].missing.length ? 3 : 1);
}
const SEARCH_URL = PAGE.search.url;
const noAges = swap(SEARCH, META, 'metadata-2027');
const noLengths = swap(SEARCH, 'ytd-thumbnail-overlay-time-status-renderer', 'x').replaceAll(/<badge-shape class="ytBadgeShapeHost ytBadgeShapeThumbnailDefault.*?<\/badge-shape>/g, '');
const noCards = swap(SEARCH, 'ytd-video-renderer', 'ytd-video-2027');
// Only live videos: no ages, and nothing wrong.
const liveOnly = SEARCH.replace(/<ytd-video-renderer>.*?<\/ytd-video-renderer>/gs, (card) => (card.includes('LIVE') ? card.repeat(5) : ''));
const everything = { maxAgeDays: 30, shorterThan: 20, minViews: 10, hideWatched: true };
for (const [what, url, html, sync, local, expected] of [
  ['all well', SEARCH_URL, SEARCH, everything, { hiddenChannels: [{ id: '@a' }] }, [[]]],
  ['no ages, no filter on', SEARCH_URL, noAges, {}, {}, [[]]],
  ['no ages, older than', SEARCH_URL, noAges, { maxAgeDays: 30 }, {}, [['age'], 12, true]],
  ['no ages, newer than', SEARCH_URL, noAges, { minAgeDays: 1 }, {}, [['age'], 12, true]],
  ['no ages, past streams', SEARCH_URL, noAges, { hideStreams: true }, {}, [['age'], 12, true]],
  ['no ages, newest first', SEARCH_URL, noAges, { order: 'newest' }, {}, [['age'], 12, true]],
  ['no ages, a length filter', SEARCH_URL, noAges, { shorterThan: 20 }, {}, [[]]],
  ['no views, most viewed', SEARCH_URL, noAges, { order: 'views' }, {}, [['views'], 12, true]],
  ['no ages or views', SEARCH_URL, noAges, everything, {}, [['age', 'views'], 12, true]],
  ['no lengths', SEARCH_URL, noLengths, { longerThan: 4 }, {}, [['length'], 12, true]],
  ['no channels', SEARCH_URL, swap(SEARCH, '/@', '/c/'), {}, { hiddenChannels: [{ id: '@a' }] }, [['channel'], 12, true]],
  ['no cards', SEARCH_URL, noCards, { maxAgeDays: 30 }, {}, [['video'], 16, true]],
  ['no cards, only Hide was used', SEARCH_URL, noCards, {}, { hiddenVideos: ['x'] }, [['video'], 16, true]],
  ['no cards, no filter on', SEARCH_URL, noCards, {}, {}, [[]]],
  ['only live videos', SEARCH_URL, liveOnly, { maxAgeDays: 30, shorterThan: 20 }, {}, [[]]],
  ['a few videos', SEARCH_URL, noAges.replace(/(<ytd-video-renderer>.*?<\/ytd-video-renderer>\s*){8}/s, ''), { maxAgeDays: 30 }, {}, [[]]],
  ['a language that is read', SEARCH_URL, swap(swap(SEARCH, 'lang="en"', 'lang="es-ES"'), /(\d+)\w+ ago</g, 'hace $1 d<'), { maxAgeDays: 30 }, {}, [[]]],
  ['a language that is not', SEARCH_URL, swap(SEARCH, 'lang="en"', 'lang="sv-SE"'), { maxAgeDays: 30 }, {}, [['age'], 12, false]],
  ['channel tab, all well', PAGE.channel.url, CHANNEL, everything, { hiddenChannels: [{ id: '@a' }] }, [[]]],
  ['channel tab, no ages', PAGE.channel.url, swap(CHANNEL, ROW, 'ytNewText'), { maxAgeDays: 30 }, {}, [['age'], 12, true]],
  ['channel tab, order is for search', PAGE.channel.url, swap(CHANNEL, ROW, 'ytNewText'), { order: 'newest' }, {}, [[]]],
  ['a page left behind, hidden', PAGE.channel.url, swap(CHANNEL, ROW, 'ytNewText').replace('<ytd-browse', '<ytd-browse hidden'), { maxAgeDays: 30 }, {}, [[]]],
  ['home page', 'https://www.youtube.com/', swap(CHANNEL, ROW, 'ytNewText'), { maxAgeDays: 30 }, {}, [['age'], 12, true]],
  ['any other page', 'https://www.youtube.com/watch?v=1', noAges, { maxAgeDays: 30 }, {}, null],
]) check(`popup is told: ${what}`, await asked(url, html, sync, local), expected);

// The popup. "answers" are the page's, in turn; the last one is repeated.
async function popup(answers) {
  const page = await browser.newPage({ viewport: { width: 264, height: 500 } });
  await page.route('https://popup.test/', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: read('popup.html').replace(/<script.*<\/script>/, '') }));
  await page.addInitScript((list) => {
    window.asked = 0;
    const area = { get: (d, cb) => cb(d), set: (o, cb) => cb && cb() };
    const runtime = {};
    window.chrome = { storage: { sync: area, local: area }, runtime, tabs: {
      query: (q, cb) => cb([{ id: 7 }]),
      sendMessage: (id, message, cb) => {
        const answer = list[Math.min(window.asked++, list.length - 1)];
        if (answer === 'nobody') { runtime.lastError = { message: 'no receiver' }; cb(); delete runtime.lastError; } else cb(answer);
      } } };
  }, answers);
  await page.goto('https://popup.test/');
  await page.addScriptTag({ content: read('popup.js') });
  await page.evaluate(() => document.dispatchEvent(new Event('DOMContentLoaded')));
  return page;
}
const notice = (page) => page.evaluate(() => [document.getElementById('noticeText').textContent, document.getElementById('noticeText').getClientRects().length > 0, document.getElementById('noticeLink').getClientRects().length > 0]);
const lacks = (missing, count = 20, knownLanguage = true) => ({ missing, count, knownLanguage });
for (const [what, answer, expected] of [
  ['age', lacks(['age']), ["Can't read the age of any of the 20 videos on this page. Nothing is hidden or sorted by age. YouTube may have changed.", true, true]],
  ['three', lacks(['age', 'length', 'views']), ["Can't read the age, the length or the views of any of the 20 videos on this page. Nothing is hidden or sorted by age. Nothing is hidden by length. Nothing is hidden or sorted by views. YouTube may have changed.", true, true]],
  ['channel', lacks(['channel']), ["Can't read the channel of any of the 20 videos on this page. Videos from hidden channels may show. YouTube may have changed.", true, true]],
  ['no cards', lacks(['video']), ["Search Grid doesn't recognize any of the 20 videos on this page, so no filter works on it. YouTube may have changed.", true, true]],
  ['language', lacks(['age'], 20, false), ["Can't read the age of any of the 20 videos on this page. Nothing is hidden or sorted by age. Search Grid doesn't read ages and views in this page's language.", true, false]],
  ['nothing missing', { missing: [] }, ['', false, false]],
  ['not a page with videos', null, ['', false, false]],
  ['not YouTube', 'nobody', ['', false, false]],
]) {
  const page = await popup([answer]);
  await page.waitForTimeout(1200);
  check(`popup says: ${what}`, await notice(page), expected);
  if (what === 'age' && process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/notice.png' });
  await page.close();
}
{
  const page = await popup([lacks(['age']), { missing: [] }, lacks(['age'])]);
  await page.waitForTimeout(1200);
  check('a page that was still loading is no problem', [await notice(page), await page.evaluate(() => window.asked)], [['', false, false], 2]);
  await page.evaluate(() => document.getElementById('save').click());
  await page.waitForTimeout(1200);
  check('asked again after Save', (await notice(page))[1], true);
  await page.close();
}

await browser.close();
console.log(`${passed}/${passed + failed} checks that changes are noticed passed.`);
process.exitCode = failed ? 1 : 0;
