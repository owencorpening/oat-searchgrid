const DEFAULTS = { cardWidth: 320, maxAgeDays: 0 }; // maxAgeDays: 0 = filter off

let settings = { ...DEFAULTS };

// Video IDs the user chose to hide. Kept in storage.local, not storage.sync:
// sync caps each item at 8 KB, and a long hide list could go past that.
let hiddenIds = new Set();

// The video ID of a card, from its watch link. Null for playlists, channels,
// shelves and anything else without a single video.
function videoIdFor(renderer) {
  const link = renderer.querySelector('a[href*="/watch?v="]');
  if (!link) return null;
  try {
    return new URL(link.href, location.origin).searchParams.get('v');
  } catch (e) {
    return null;
  }
}

function hideVideo(id) {
  hiddenIds.add(id);
  chrome.storage.local.set({ hiddenVideos: [...hiddenIds] });
  applyAll();
}

// A small Hide button on each video card. The ID is read from the card at
// click time, not captured when the button is made, because YouTube can
// reuse a card element for a different video as the page updates.
function ensureHideButton(renderer) {
  if (renderer.querySelector(':scope > .yt-grid-hide')) return;
  const btn = document.createElement('button');
  btn.className = 'yt-grid-hide';
  btn.type = 'button';
  btn.textContent = 'Hide';
  btn.title = 'Hide this video in the grid';
  btn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    const id = videoIdFor(renderer);
    if (id) hideVideo(id);
  });
  renderer.appendChild(btn);
}

function applyCardWidth(width) {
  document.documentElement.style.setProperty('--yt-grid-card-width', width + 'px');
}

// Parses YouTube's relative-time text into an approximate age in days.
// Returns null if the text doesn't match. Confirmed live against real
// search results (2026-08-25): YouTube renders abbreviated units ("1y
// ago", "4mo ago", "22h ago", "4d ago"), not the full words ("1 year
// ago") this originally only matched — meaning the filter never matched
// anything, on any page, ever. Full words kept too in case they show up
// in some other context.
// Finished live streams and premieres put one word in front ("Streamed 4y
// ago", "Premiered 2y ago") and count the same. The match covers the whole
// text, so upcoming ones ("Premieres ...", "Scheduled for ...") and titles
// that merely contain these words are not read as an age.
function ageInDays(text) {
  const m = text.trim().match(/^(?:(?:streamed|premiered)\s+)?(\d+)\s*(second|sec|s|minute|min|m|hour|hr|h|day|d|week|w|month|mo|year|y)s?\s+ago$/i);
  if (!m) return null;
  const n = parseInt(m[1], 10);
  switch (m[2].toLowerCase()) {
    case 'second':
    case 'sec':
    case 's':
    case 'minute':
    case 'min':
    case 'm':
    case 'hour':
    case 'hr':
    case 'h':
      return 0;
    case 'day':
    case 'd':   return n;
    case 'week':
    case 'w':   return n * 7;
    case 'month':
    case 'mo':  return n * 30;
    case 'year':
    case 'y':   return n * 365;
  }
  return null;
}

// Search results may also come as yt-lockup-view-model (the newer
// component, which uses the same metadata span as the homepage); playlist
// and course lockups have no "N ago" text and are left alone.
// Search results (ytd-video-renderer) use the legacy metadata markup
// (span.inline-metadata-item). The homepage (ytd-rich-item-renderer) uses
// YouTube's newer "lockup" component instead, where the same relative-time
// text lives in span.ytContentMetadataViewModelMetadataText — confirmed
// live against the real homepage DOM (2026-08-25). Shorts-shelf items on
// the homepage carry a view count but no relative-time span at all; those
// fall through the existing "no parsable date, leave it alone" path below,
// same as streams that are live now and upcoming videos.
function applyAgeFilter() {
  document.querySelectorAll('ytd-video-renderer, ytd-rich-item-renderer, ytd-search yt-lockup-view-model').forEach((renderer) => {
    const id = videoIdFor(renderer);
    if (id !== null) ensureHideButton(renderer);
    if (id !== null && hiddenIds.has(id)) {
      gridCellFor(renderer).style.display = 'none';
      return;
    }
    const spans = renderer.querySelectorAll(
      'span.inline-metadata-item, span.ytContentMetadataViewModelMetadataText'
    );
    let age = null;
    spans.forEach((span) => {
      const a = ageInDays(span.textContent);
      if (a !== null) age = a;
    });
    // No parsable date: the age filter can't judge it, so show it. This also
    // brings back a card that was hidden by the Hide button and then unhidden.
    const tooOld = age !== null && settings.maxAgeDays > 0 && age > settings.maxAgeDays;
    gridCellFor(renderer).style.display = tooOld ? 'none' : '';
  });
}

// The element to hide is the grid's own child (the cell), not necessarily the
// renderer. If YouTube wraps a result in another element, hiding only the
// inner renderer leaves an empty wrapper that still takes a grid slot, which
// shows up as a blank hole in the grid (seen 2026-11-22). Outside the search
// grid (e.g. the homepage), the renderer itself is hidden as before.
const SEARCH_GRID = 'ytd-search #contents.ytd-item-section-renderer';
function gridCellFor(renderer) {
  const grid = renderer.closest(SEARCH_GRID);
  if (!grid) return renderer;
  let el = renderer;
  while (el.parentElement && el.parentElement !== grid) el = el.parentElement;
  return el.parentElement === grid ? el : renderer;
}

// Vertical spacing between grid items is a bottom margin, not row-gap
// (see grid.css). An item that renders nothing (empty ad slot, section
// header, collapsed shelf) gets no margin, so a run of them between two
// rows of videos no longer stacks up into a big empty band (seen
// 2026-11-22: ~170px between row 1 and row 2 on a "soccer" search).
const GRID_ITEMS = [
  'ytd-search #contents.ytd-item-section-renderer > *',
  'ytd-search ytd-section-list-renderer > #contents > *',
  'ytd-search ytd-section-list-renderer > #contents > ytd-item-section-renderer > *'
].join(', ');
function collapseEmptyItems() {
  document.querySelectorAll(GRID_ITEMS).forEach((el) => {
    const display = getComputedStyle(el).display;
    if (display === 'contents' || display === 'none') return;
    // Measure with any earlier full-row override removed, so an item that
    // has since gained content gets its normal cell back.
    el.style.removeProperty('grid-column');
    if (el.getBoundingClientRect().height === 0) {
      el.style.setProperty('margin-bottom', '0', 'important');
      // A 0-height item still claims a column; on a full row it claims none,
      // so it can't leave a blank cell at the end of a row of videos.
      el.style.setProperty('grid-column', '1 / -1', 'important');
    } else {
      el.style.removeProperty('margin-bottom');
    }
  });
}

function applyAll() {
  applyCardWidth(settings.cardWidth);
  applyAgeFilter();
  collapseEmptyItems();
}

// Coalesce bursts of DOM changes into one pass per animation frame.
let pending = false;
function scheduleApply() {
  if (pending) return;
  pending = true;
  requestAnimationFrame(() => {
    pending = false;
    applyAgeFilter();
    collapseEmptyItems();
  });
}

chrome.storage.sync.get(DEFAULTS, (stored) => {
  settings = { ...DEFAULTS, ...stored };
  applyAll();
});

chrome.storage.local.get({ hiddenVideos: [] }, (stored) => {
  hiddenIds = new Set(stored.hiddenVideos);
  applyAll();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local') {
    if (changes.hiddenVideos) {
      hiddenIds = new Set(changes.hiddenVideos.newValue || []);
      applyAll();
    }
    return;
  }
  if (area !== 'sync') return;
  if (changes.cardWidth) settings.cardWidth = changes.cardWidth.newValue;
  if (changes.maxAgeDays) settings.maxAgeDays = changes.maxAgeDays.newValue;
  applyAll();
});

// Re-apply the age filter as more results load in (infinite scroll)
const observer = new MutationObserver(scheduleApply);
observer.observe(document.body, { childList: true, subtree: true });

// YouTube is a single-page app: navigating between pages by using its own
// search box or nav links is a client-side route change (history.pushState),
// not a real browser navigation. Content scripts only ever inject on real
// navigations, so without this listener the grid/filter would apply once on
// the very first full page load and never again until a manual reload —
// even though the extension is working correctly. YouTube fires this event
// on `document` after every internal route change finishes.
document.addEventListener('yt-navigate-finish', applyAll);
