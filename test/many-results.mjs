// A long results page for scripts/measure-many-results.mjs and grid.test.mjs: cards like
// those in fixtures/, added 20 at a time as YouTube adds them, with content.js running on
// them. The counters are put in before content.js starts.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

export const BATCH = 20;
// Every home page card is a ytd-rich-item-renderer around a yt-lockup-view-model, signed in or
// out, so home has one form. Search has two.
export const LAYOUTS = ['search, signed out', 'search, signed in', 'home'];
export const SETTINGS = {
  off: {},
  usual: { maxAgeDays: 365, hideShorts: true, order: 'newest' },
  all: {
    maxAgeDays: 1825, minAgeDays: 1, order: 'views', hideShorts: true, hideShelves: true,
    shorterThan: 2, longerThan: 60, minViews: 1000, hideStreams: true,
  },
};
// With "all": 100 hidden videos and 30 hidden channels, some of them on the page.
const HIDDEN = {
  hiddenVideos: Array.from({ length: 100 }, (_, i) => 'VIDEO' + String(i * 7).padStart(6, '0')),
  hiddenChannels: Array.from({ length: 30 }, (_, i) => ({ id: '@channel' + i * 9, name: 'Channel ' + i * 9 })),
};

const PAGE = (layout) => `<!doctype html><html lang="en"><head><style>
  html, body { margin: 0; }
  ytd-search { display: block; width: 1200px; }
  ytd-section-list-renderer, ytd-item-section-renderer, ytd-video-renderer, yt-lockup-view-model, ytd-rich-item-renderer,
  ytd-playlist-renderer, ytd-shelf-renderer, grid-shelf-view-model, ytd-ad-slot-renderer, ytd-thumbnail { display: block; }
  ytd-rich-grid-renderer { display: grid; grid-template-columns: repeat(4, 1fr); }
  .thumb { height: 120px; background: #333; }
</style></head><body>${layout === 'home' ? '<ytd-rich-grid-renderer><div id="contents"></div></ytd-rich-grid-renderer>'
    : '<ytd-search><ytd-section-list-renderer><div id="contents" class="ytd-section-list-renderer"></div></ytd-section-list-renderer></ytd-search>'}</body></html>`;

// Runs in the page.
function setUp({ layout, sync, local }) {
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
  window.chrome = { storage: { sync: area('sync', sync), local: area('local', local), onChanged: { addListener: (f) => listeners.push(f) } } };

  // Times what content.js does in each frame, up to the page being laid out. Chrome lays the page
  // out once after such a frame anyway, so that part is measured alone, on a page without content.js.
  const m = window.measured = { passes: [], observerRuns: 0, busy: 0 };
  const frame = window.requestAnimationFrame.bind(window);
  window.frame = frame;
  const layOut = () => document.body.getBoundingClientRect();
  window.requestAnimationFrame = (f) => {
    m.busy++;
    return frame((t) => {
      const start = performance.now();
      f(t);
      layOut();
      m.passes.push(performance.now() - start);
      m.busy--;
    });
  };
  window.layOutOnly = () => window.requestAnimationFrame(() => {});
  const Observer = window.MutationObserver;
  window.MutationObserver = class extends Observer {
    constructor(f) { super((...a) => { m.observerRuns++; f(...a); }); }
  };

  // After countCards, cardsRead gives the cards that content.js looked into since the last call. Not
  // on by itself, because it would slow down what measure-many-results.mjs times.
  const looked = new Set();
  const isCard = 'ytd-video-renderer, ytd-rich-item-renderer, ytd-search yt-lockup-view-model, ytd-search ytd-playlist-renderer';
  window.countCards = () => {
    for (const name of ['querySelector', 'querySelectorAll']) {
      const original = Element.prototype[name];
      Element.prototype[name] = function (...a) {
        if (this.matches(isCard)) looked.add(this);
        return original.apply(this, a);
      };
    }
  };
  window.cardsOnPage = () => [...document.querySelectorAll(isCard)];
  window.cardsRead = () => { const list = [...looked]; looked.clear(); return list; };

  let made = 0;
  const AGES = ['3h ago', '2d ago', '3w ago', '5mo ago', '11mo ago', '2y ago', '4y ago', 'Streamed 1y ago', 'Streamed 6d ago', '9y ago'];
  const video = () => {
    const n = made++;
    const id = 'VIDEO' + String(n).padStart(6, '0');
    const channel = (n * 37) % 300;
    const views = n % 3 ? `${1 + (n * 7) % 900}K` : `${1 + n % 9}.${n % 10}M`;
    const watch = `/watch?v=${id}&amp;pp=ygUGYnJpZGdl`;
    const age = AGES[(n * 7) % AGES.length];
    const time = `${1 + (n * 13) % 75}:${String(n % 60).padStart(2, '0')}`;
    const by = `<a href="/@Channel${channel}">Channel ${channel}</a>`;
    const icon = '<yt-icon><span><div><svg viewBox="0 0 24 24"><path d="M12 4a2 2 0 100 4 2 2 0 000-4Z"></path></svg></div></span></yt-icon>';
    if (layout === 'search, signed in') {
      return `<ytd-video-renderer><div id="dismissible" class="ytd-video-renderer"><ytd-thumbnail class="ytd-video-renderer"><a href="${watch}"><div class="thumb"><img alt=""></div>
        <div id="overlays"><ytd-thumbnail-overlay-time-status-renderer><badge-shape><div>${time}</div></badge-shape></ytd-thumbnail-overlay-time-status-renderer>${icon}${icon}</div></a></ytd-thumbnail>
        <div class="text-wrapper ytd-video-renderer"><div id="meta"><h3><a id="video-title" href="${watch}"><yt-formatted-string>Video number ${n} about bridges</yt-formatted-string></a></h3><div>${icon}</div>
        <ytd-video-meta-block><div id="metadata-line"><span class="inline-metadata-item">${views}</span><span class="inline-metadata-item">${age}</span></div></ytd-video-meta-block></div>
        <div id="channel-info"><a href="/@Channel${channel}"><yt-img-shadow><img alt=""></yt-img-shadow></a><ytd-channel-name><div><div>${by}</div></div></ytd-channel-name></div>
        <div class="metadata-snippet-container"><yt-formatted-string><span>How a </span><span>bridge</span><span> is built, step by step.</span></yt-formatted-string></div></div></div></ytd-video-renderer>`;
    }
    return `<yt-lockup-view-model><div class="ytLockupViewModelHorizontal"><a href="${watch}" class="ytLockupViewModelContentImage"><yt-thumbnail-view-model><div class="thumb"><img alt=""></div>
      <yt-thumbnail-overlay-badge-view-model><yt-thumbnail-badge-view-model><badge-shape><div>${time}</div></badge-shape></yt-thumbnail-badge-view-model></yt-thumbnail-overlay-badge-view-model>${icon}${icon}</yt-thumbnail-view-model></a>
      <div class="ytLockupViewModelMetadata"><yt-lockup-metadata-view-model><div><a href="/@Channel${channel}"><yt-avatar-shape><div><img alt=""></div></yt-avatar-shape></a></div><div><h3><a href="${watch}"><span>Video number ${n} about bridges</span></a></h3>
      <yt-content-metadata-view-model><div class="ytContentMetadataViewModelMetadataRow"><span class="ytContentMetadataViewModelMetadataText">${by}</span></div>
      <div class="ytContentMetadataViewModelMetadataRow"><span class="ytContentMetadataViewModelMetadataText">${views}</span><span> • </span><span class="ytContentMetadataViewModelMetadataText">${age}</span></div></yt-content-metadata-view-model></div>
      <button-view-model>${icon}</button-view-model></yt-lockup-metadata-view-model></div></div></yt-lockup-view-model>`;
  };
  const list = '/playlist?list=PL1';
  const playlist = () => (layout === 'search, signed in' ? `<ytd-playlist-renderer><a href="${list}">A playlist</a> <a href="/@Channel5">Channel 5</a></ytd-playlist-renderer>`
    : `<yt-lockup-view-model><div class="ytLockupViewModelHorizontal"><a href="/watch?v=PLAYLIST001&amp;list=PL1"><yt-collections-stack></yt-collections-stack><div class="thumb"></div></a><div>A playlist</div></div></yt-lockup-view-model>`);
  const shorts = () => `<grid-shelf-view-model>${'<ytm-shorts-lockup-view-model><a href="/shorts/SHORT000001"><div class="thumb"></div>A Short</a></ytm-shorts-lockup-view-model>'.repeat(4)}</grid-shelf-view-model>`;
  const shelf = () => `<ytd-shelf-renderer><div>People also watched</div>${video()}${video()}</ytd-shelf-renderer>`;
  let batches = 0;
  // 20 results: on search 16 videos, a shelf with 2, a playlist and an empty ad slot, plus Shorts
  // in every second batch; at home 20 videos.
  window.addBatch = (size) => {
    batches++;
    const contents = document.querySelector('#contents');
    if (layout === 'home') {
      contents.insertAdjacentHTML('beforeend', Array.from({ length: size }, () => `<ytd-rich-item-renderer><div id="content">${video()}</div></ytd-rich-item-renderer>`).join(''));
      return;
    }
    const items = Array.from({ length: size - 4 }, video);
    items.splice(3, 0, batches % 2 ? shorts() : '');
    items.splice(8, 0, '<ytd-ad-slot-renderer></ytd-ad-slot-renderer>', playlist(), shelf());
    contents.insertAdjacentHTML('beforeend', `<ytd-item-section-renderer><div id="header"></div><div id="contents" class="ytd-item-section-renderer">${items.join('')}</div></ytd-item-section-renderer>`);
  };
  // What content.js did since the last call, once it has nothing left to do.
  window.settle = async () => {
    let quiet = 0;
    while (quiet < 3) {
      await new Promise((r) => frame(() => setTimeout(r)));
      quiet = m.busy ? 0 : quiet + 1;
    }
    const { passes, observerRuns } = m;
    Object.assign(m, { passes: [], observerRuns: 0 });
    return { passes, observerRuns };
  };
}

// Opens an empty page of this layout with content.js running, or another script in its place.
// settings: a name from SETTINGS, or { sync, local } as saved.
export async function openLongPage(page, layout, settings, contentJs = read('content.js')) {
  const url = 'https://www.youtube.com/' + (layout === 'home' ? '' : 'results?search_query=bridge');
  await page.route('https://www.youtube.com/**', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: PAGE(layout) }));
  await page.goto(url, { waitUntil: 'load' });
  await page.addStyleTag({ content: read('grid.css') });
  await page.evaluate(setUp, { layout, sync: {}, local: {}, ...savedAs(settings) });
  await page.addScriptTag({ content: contentJs });
  await page.evaluate(() => window.settle());
}

// The saved settings behind a name from SETTINGS.
export const savedAs = (settings) => (typeof settings === 'object' ? settings
  : { sync: { ...SETTINGS[settings] }, local: settings === 'all' ? HIDDEN : {} });

export const addBatch = (page) => page.evaluate((size) => { window.addBatch(size); return window.settle(); }, BATCH);

// For a page without content.js: the time Chrome needs to lay out the new batch.
export const NO_CONTENT = '// nothing';
export const addBatchAlone = (page) => page.evaluate((size) => { window.addBatch(size); window.layOutOnly(); return window.settle(); }, BATCH);

// How many elements Chrome works out the style of while `work` runs. A count, not a time, so it is
// the same on a slow machine.
export async function restyled(cdp, work) {
  const events = [];
  const collect = ({ value }) => events.push(...value);
  cdp.on('Tracing.dataCollected', collect);
  await cdp.send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { includedCategories: ['devtools.timeline'] } });
  await work();
  const complete = new Promise((resolve) => cdp.once('Tracing.tracingComplete', resolve));
  await cdp.send('Tracing.end');
  await complete;
  cdp.off('Tracing.dataCollected', collect);
  const counts = events.filter((e) => e.name === 'UpdateLayoutTree' && e.args.elementCount !== undefined).map((e) => e.args.elementCount);
  if (!counts.length) throw new Error('Chrome reported no style work, so nothing was measured');
  return counts.reduce((a, b) => a + b, 0);
}
