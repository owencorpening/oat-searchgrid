// maxAgeDays hides older videos, minAgeDays newer ones: 0 = off. A fraction is
// allowed: the Hour preset is 1/24.
// order: 'youtube', 'newest' or 'views'. Anything else is YouTube's order.
// shorterThan and longerThan are minutes, minViews is a number of views: 0 = off.
// hideWatched hides videos watched to at least watchedPercent.
const DEFAULTS = {
  cardWidth: 320, maxAgeDays: 0, order: 'youtube', hideShorts: false, hideShelves: false,
  shorterThan: 0, longerThan: 0, minViews: 0, minAgeDays: 0, hideStreams: false,
  hideWatched: false, watchedPercent: 90,
};

// The age row's choices, in minutes. popup.html lists the same ones.
const AGE_PRESETS = [
  { label: 'Any', minutes: 0 },
  { label: 'Hour', minutes: 60 },
  { label: 'Day', minutes: 1440 },
  { label: 'Week', minutes: 7 * 1440 },
  { label: 'Month', minutes: 30 * 1440 },
  { label: 'Year', minutes: 365 * 1440 },
];

let settings = { ...DEFAULTS };

// Video IDs the user chose to hide. Kept in storage.local, not storage.sync:
// sync caps each item at 8 KB, and a long hide list could go past that.
let hiddenIds = new Set();

// Channels the user chose to hide: channel key -> name, for the popup's list.
// Kept in storage.local too, as hiddenChannels: [{ id, name }].
let hiddenChannels = new Map();

// What was read from each card, kept until YouTube changes that card, so a long
// page isn't read again from the start for every 20 new results. The card holds
// its own answers: one that is removed takes them with it. Answers only, never
// what a setting makes of them, so settings apply to every card at once.
let facts = new WeakMap();
let factsLanguage;
const CARDS = 'ytd-video-renderer, ytd-rich-item-renderer, ytd-search yt-lockup-view-model';

function remembered(card, what, read) {
  let known = facts.get(card);
  if (!known) facts.set(card, known = {});
  if (!(what in known)) known[what] = read(card);
  return known[what];
}

// YouTube reuses a card element for another video, and changes links and texts
// in place. Whatever changed, every card around it is read again. A card that is
// put back is too: changes made while it was off the page weren't seen.
function forget(records) {
  for (const { type, attributeName, target, addedNodes, removedNodes } of records) {
    if (type === 'childList' && !removedNodes.length && [...addedNodes].every(isOurButton)) continue;
    // A class says which text is which inside a card. On the card itself it says
    // nothing about the video, and this script puts one there.
    let el = attributeName === 'class' ? target.parentElement : target;
    for (; el; el = el.parentElement) facts.delete(el);
    for (const node of addedNodes) {
      if (node.nodeType !== Node.ELEMENT_NODE) continue;
      facts.delete(node);
      node.querySelectorAll('*').forEach((inner) => facts.delete(inner));
    }
  }
}

const isOurButton = (node) => node.nodeType === Node.ELEMENT_NODE && node.matches('.yt-grid-hide, .yt-grid-hide-channel');

// Re-apply the filters and the order as more results load in (infinite scroll).
// Links and texts that change in place only make their card be read again.
const observer = new MutationObserver(onPageChange);
function onPageChange(records) {
  forget(records);
  if (records.some(({ type }) => type === 'childList')) scheduleApply();
}

// Before the cards are gone through: what changed just now and wasn't reported
// yet, and the page's language, which decides how every age and count is read.
function catchUp() {
  onPageChange(observer.takeRecords());
  const language = document.documentElement.lang;
  if (language !== factsLanguage) facts = new WeakMap();
  factsLanguage = language;
}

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

// What a screen reader is told, in one place, outside <body> like the Undo message.
// It waits until the page has been quiet for a moment, so a batch of results that
// comes in piece by piece is one message with the last count, not one for each card.
const QUIET_MS = 700;
let speaker = null;
let speakTimer;
let action = ''; // what a button just did
let count = ''; // what the age row says now, in full words
let spokenCount = '';
let countPage = '';

function speakSoon() {
  if (!speaker) {
    speaker = document.createElement('div');
    speaker.className = 'yt-grid-spoken';
    speaker.lang = 'en';
    speaker.setAttribute('role', 'status');
    document.documentElement.append(speaker);
  }
  clearTimeout(speakTimer);
  speakTimer = setTimeout(() => {
    const parts = [action];
    if (count !== spokenCount) parts.push(count || 'No videos hidden');
    action = '';
    spokenCount = count;
    const text = parts.filter(Boolean).join('. ');
    if (!text) return;
    // A new element each time: the same words twice are still news.
    const line = document.createElement('div');
    line.textContent = text;
    speaker.replaceChildren(line);
  }, QUIET_MS);
}

function sayAction(text) {
  action = text;
  speakSoon();
}

// A new page starts from nothing: leaving one isn't "No videos hidden".
function sayCount(text) {
  const page = location.pathname + location.search;
  if (page !== countPage) {
    countPage = page;
    spokenCount = '';
    if (speaker) speaker.replaceChildren();
  } else if (text === count) return;
  count = text;
  speakSoon();
}

const videos = (n, kind = '') => `${n} ${kind}${n === 1 ? 'video' : 'videos'}`;
const isShown = (el) => el.getClientRects().length > 0;
const shownVideos = () => [...document.querySelectorAll(CARDS)].filter(isShown).length;

// Where the keyboard goes when the card it was on is hidden: the same button on the
// next card that is shown, else on the one before, else the age row.
function focusNear(button) {
  if (isShown(button)) return button.focus();
  const others = [...document.querySelectorAll('.' + button.className)].filter(isShown);
  const next = others.find((b) => button.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
  const to = next || others.at(-1) || (ageRow && ageRow.isConnected && ageRow.querySelector('[aria-pressed="true"], button'));
  if (to) to.focus();
}

// The video's title, for the names of its buttons.
function titleOf(renderer) {
  const link = renderer.querySelector('#video-title, h3') ||
    [...renderer.querySelectorAll('a[href*="/watch?v="]')].find((a) => a.textContent.trim());
  return link ? link.textContent.trim().replace(/\s+/g, ' ') : '';
}

// "Hide" on every card says nothing in a list of buttons, so the name has the video or
// channel too. It starts with the words on the button, for people who speak them.
function nameButton(btn, about) {
  const name = `${btn.textContent} ${about}`.trim();
  if (btn.getAttribute('aria-label') !== name) btn.setAttribute('aria-label', name);
}

// A small Hide button on each video card. The ID is read from the card at
// click time, not captured when the button is made, because YouTube can
// reuse a card element for a different video as the page updates.
function ensureHideButton(renderer) {
  let btn = renderer.querySelector(':scope > .yt-grid-hide');
  if (btn) return nameButton(btn, titleOf(renderer));
  btn = document.createElement('button');
  btn.className = 'yt-grid-hide';
  btn.type = 'button';
  btn.textContent = 'Hide';
  btn.title = 'Hide this video in the grid';
  btn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    const id = videoIdFor(renderer);
    if (!id) return;
    hideVideo(id);
    sayAction('1 video hidden');
    if (e.detail === 0) focusNear(btn); // pressed with the keyboard
  });
  nameButton(btn, titleOf(renderer));
  renderer.appendChild(btn);
}

// The channel a link goes to: "@handle" or the /channel/ ID, or null. Handles
// ignore case, IDs don't. Never the display name, which two channels can share.
function channelKey(link) {
  try {
    const { pathname } = new URL(link.getAttribute('href'), location.origin);
    const m = pathname.match(/^\/(?:@([^/]+)|channel\/([\w-]+))/);
    if (!m) return null;
    return m[1] ? '@' + decodeURIComponent(m[1]).normalize('NFC').toLowerCase() : m[2];
  } catch (e) {
    return null;
  }
}

// The channels a card links to, as key -> name, the uploader first. Seen on
// signed-out search (2026-12-24): a card gives the @handle only, on the byline
// and the avatar, and a video by several channels links only its uploader and
// writes "A and B" with no link. A channel known by one key isn't recognised
// on a card that gives only the other.
function channelsOf(renderer) {
  const channels = new Map();
  renderer.querySelectorAll('a[href*="/@"], a[href*="/channel/"]').forEach((link) => {
    const key = channelKey(link);
    if (key === null) return;
    const name = link.textContent.trim().split('\n')[0].trim();
    if (!channels.has(key) || (name && channels.get(key) === key)) channels.set(key, name || key);
  });
  return channels;
}

function saveChannels() {
  chrome.storage.local.set({ hiddenChannels: [...hiddenChannels].map(([id, name]) => ({ id, name })) });
  applyAll();
}

function readChannels(list) {
  return new Map((Array.isArray(list) ? list : []).filter((c) => c && c.id).map(({ id, name }) => [id, name || id]));
}

const ADS = 'ytd-ad-slot-renderer, ytd-search-pyv-renderer, ytd-promoted-sparkles-web-renderer';

// Next to Hide: hides every video from the card's channel. Like Hide, a click
// reads the card again. Not there on an ad, or on a card with no channel link.
function ensureChannelButton(renderer) {
  let btn = renderer.querySelector(':scope > .yt-grid-hide-channel');
  const channels = remembered(renderer, 'channels', channelsOf);
  const wanted = channels.size > 0 && !renderer.closest(ADS);
  if (!btn && !wanted) return;
  if (!btn) {
    btn = document.createElement('button');
    btn.className = 'yt-grid-hide-channel';
    btn.type = 'button';
    btn.textContent = 'Hide channel';
    btn.title = 'Hide every video from this channel';
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const [channel] = channelsOf(renderer);
      if (!channel) return;
      const before = shownVideos();
      hiddenChannels.set(...channel);
      saveChannels();
      sayAction(`Channel hidden: ${channel[1]}, ${videos(before - shownVideos())}`);
      offerUndo(...channel, e.detail === 0 ? btn : null);
    });
    renderer.appendChild(btn);
  }
  if (wanted) nameButton(btn, [...channels.values()][0]);
  if (btn.hidden === wanted) btn.hidden = !wanted;
}

// Once for each video on a card, and again if YouTube takes a button away.
function addButtons(renderer) {
  ensureHideButton(renderer);
  ensureChannelButton(renderer);
  return true;
}

// "Hidden: <channel>" with Undo, for 10 seconds, longer while it's pointed at
// or focused. It sits outside <body>, so the observer below never sees it, and
// is last in the Tab order. `from` is the button that was pressed with the keyboard,
// or null: Tab, Escape and Undo go back to where it was.
let undoBar = null;
let undoTimer;
function offerUndo(id, name, from) {
  if (!undoBar) {
    undoBar = document.createElement('div');
    undoBar.className = 'yt-grid-undo';
    undoBar.lang = 'en';
    const text = document.createElement('span');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = 'Undo';
    undoBar.append(text, btn);
    const leave = () => {
      clearTimeout(undoTimer);
      undoTimer = setTimeout(() => {
        if (undoBar.matches(':hover, :focus-within')) leave();
        else undoBar.hidden = true;
      }, 10000);
    };
    undoBar.leaveSoon = leave;
    document.documentElement.append(undoBar);
  }
  const [text, btn] = undoBar.children;
  undoBar.hidden = false;
  text.textContent = `Channel hidden: ${name}`;
  btn.onclick = (e) => {
    const before = shownVideos();
    hiddenChannels.delete(id);
    undoBar.hidden = true;
    saveChannels();
    sayAction(`Channel shown: ${name}, ${videos(shownVideos() - before)}`);
    if (from && e.detail === 0) focusNear(from);
  };
  undoBar.onkeydown = (e) => {
    if (!from || (e.key !== 'Tab' && e.key !== 'Escape')) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.key === 'Escape') undoBar.hidden = true;
    focusNear(from);
  };
  // The button that was pressed is hidden now, so the keyboard would be lost.
  if (from) btn.focus();
  undoBar.leaveSoon();
}

// Hides the cards of hidden channels: videos, playlists and the channel's own
// card. A class does it, apart from the inline styles the filters set, so one
// never shows what the other hid. In a shelf only the channel's cards go, or
// the whole shelf when no other video is left in it. A video by several
// channels goes if any channel it links to is hidden. Returns what it hid.
const CHANNEL_CARDS = 'ytd-video-renderer, ytd-rich-item-renderer, ytd-search yt-lockup-view-model, ' +
  'ytd-search ytd-channel-renderer, ytd-search ytd-playlist-renderer, ytd-search ytd-grid-video-renderer';
const SHELVES = 'ytd-shelf-renderer, ytd-reel-shelf-renderer, grid-shelf-view-model, ytd-horizontal-card-list-renderer';
const CHANNEL_HIDDEN = 'yt-grid-channel-hidden';
function applyChannels() {
  const gone = new Set();
  const shelves = new Set();
  if (hiddenChannels.size) {
    document.querySelectorAll(CHANNEL_CARDS).forEach((card) => {
      if (card.closest(ADS) || ![...remembered(card, 'channels', channelsOf).keys()].some((key) => hiddenChannels.has(key))) return;
      const cell = gridCellFor(card);
      const shelf = cell.matches(SHELVES);
      gone.add(shelf ? card : cell);
      if (shelf) shelves.add(cell);
    });
    shelves.forEach((shelf) => {
      const left = [...shelf.querySelectorAll('a[href*="/watch?v="], a[href*="/shorts/"]')]
        .some((link) => ![...gone].some((card) => card.contains(link)));
      if (!left) gone.add(shelf);
    });
  }
  document.querySelectorAll('.' + CHANNEL_HIDDEN).forEach((el) => {
    if (!gone.has(el)) el.classList.remove(CHANNEL_HIDDEN);
  });
  gone.forEach((el) => el.classList.add(CHANNEL_HIDDEN));
  return gone;
}

function applyCardWidth(width) {
  document.documentElement.style.setProperty('--yt-grid-card-width', width + 'px');
}

// Parses YouTube's relative-time text into an approximate age in minutes.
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
// The page's language says which words to expect. Other languages are read by
// ageInOtherLanguage, and a language not listed there is never guessed at.
function ageInMinutes(text, language = pageLanguage()) {
  if (language !== 'en') return ageInOtherLanguage(text, language);
  const m = text.trim().match(/^(?:(?:streamed|premiered)\s+)?(\d+)\s*(second|sec|s|minute|min|m|hour|hr|h|day|d|week|w|month|mo|year|y)s?\s+ago$/i);
  if (!m) return ageInRegionalEnglish(text);
  const n = parseInt(m[1], 10);
  switch (m[2].toLowerCase()) {
    case 'second':
    case 'sec':
    case 's':   return 0;
    case 'minute':
    case 'min':
    case 'm':   return n;
    case 'hour':
    case 'hr':
    case 'h':   return n * 60;
    case 'day':
    case 'd':   return n * 1440;
    case 'week':
    case 'w':   return n * 7 * 1440;
    case 'month':
    case 'mo':  return n * 30 * 1440;
    case 'year':
    case 'y':   return n * 365 * 1440;
  }
  return null;
}

// British and Indian English write weeks and years as "2 wk ago" and "3 yr ago",
// one or many. Their other short forms ("sec", "min", "hr", "mo") are read above.
// Only on those pages, and only as written there: docs/ages-by-language.md.
function ageInRegionalEnglish(text) {
  if (!/^en-(gb|in)$/i.test(document.documentElement.lang)) return null;
  const m = text.trim().match(/^(?:(?:streamed|premiered)\s+)?(\d+)\s+(wk|yr)\s+ago$/i);
  if (!m) return null;
  return parseInt(m[1], 10) * (m[2].toLowerCase() === 'wk' ? 7 : 365) * 1440;
}

// The page's language without its region: 'es' for es-ES, es-419 and es-US.
// A page that doesn't say is read as English.
function pageLanguage() {
  return (document.documentElement.lang || 'en').toLowerCase().split('-')[0];
}

// How YouTube writes ages in other languages. Sources, dates and what was not
// seen on YouTube: docs/ages-by-language.md. "shape" matches the whole text and
// captures the number and the unit. "units" holds the short and long words for
// second, minute, hour, day, week, month and year, in that order. They must
// match exactly, because look-alikes differ by language: "m" is a month in
// Spanish, and "h" is an hour in Spanish but a day in Indonesian. Finished
// streams are covered; the wording for premieres could not be confirmed.
const UNIT_MINUTES = [0, 1, 60, 1440, 7 * 1440, 30 * 1440, 365 * 1440];
const AGE_LANGUAGES = {
  es: {
    shape: /^(?:(?:emitido|transmitido)\s+)?hace\s+(\d+)\s+(\S+)$/i,
    units: ['s segundo segundos', 'min minuto minutos', 'h hora horas', 'd día días',
      'sem. semana semanas', 'm mes meses', 'a año años'],
  },
  pt: {
    shape: /^(?:transmitido\s+)?há\s+(\d+)\s+(\S+)$/i,
    units: ['s seg. segundo segundos', 'min min. minuto minutos', 'h hora horas', 'dia dias',
      'sem. semana semanas', 'mês meses', 'ano anos'],
  },
  fr: {
    shape: /^(?:diffusée?\s+)?il\s+y\s+a\s+(\d+)\s+(\S+)$/i,
    units: ['s seconde secondes', 'min minute minutes', 'h heure heures', 'j jour jours',
      'sem. semaine semaines', 'm. mois', 'a an ans'],
  },
  de: {
    shape: /^vor\s+(\d+)\s+(\S+)(?:\s+gestreamt)?$/i,
    units: ['sek. sekunde sekunden', 'min. minute minuten', 'std. stunde stunden', 'tag tagen',
      'woche wochen', 'monat monaten', 'jahr jahren'],
  },
  hi: {
    shape: /^(\d+)\s+(\S+)\s+पहले(?:\s+स्ट्रीम\s+किया\s+गया)?$/,
    units: ['से॰ सेकंड', 'मि॰ मिनट', 'घं॰ घंटे', 'दिन', 'सप्ताह', 'माह', 'वर्ष'],
  },
  ja: {
    shape: /^(\d+)\s*(\S+)前(?:\s*に配信済み)?$/,
    units: ['秒', '分', '時間', '日', '週間', 'か月', '年'],
  },
  id: {
    shape: /^(?:streaming\s+)?(\d+)\s+(\S+)(?:\s+yang)?\s+lalu$/i,
    units: ['dtk detik', 'mnt menit', 'jam', 'h hari', 'mgg minggu', 'bln bulan', 'thn tahun'],
  },
  ko: {
    shape: /^(?:스트리밍\s+시간:\s*)?(\d+)\s*(\S+)\s*전$/,
    units: ['초', '분', '시간', '일', '주', '개월', '년'],
  },
  ru: {
    shape: /^(?:трансляция\s+закончилась\s+)?(\d+)\s+(\S+)\s+назад$/i,
    units: ['сек. секунду секунды секунд', 'мин. минуту минуты минут', 'ч час часа часов', 'дн. день дня дней',
      'нед. неделю недели недель', 'мес. месяц месяца месяцев', 'г. л. год года лет'],
  },
  it: {
    shape: /^(?:trasmesso\s+in\s+streaming\s+)?(\d+)\s+(\S+)\s+fa$/i,
    units: ['sec. secondo secondi', 'min minuto minuti', 'h ora ore', 'g gg giorno giorni',
      'sett. settimana settimane', 'mese mesi', 'anno anni'],
  },
  tr: {
    shape: /^(\d+)\s+(\S+)\s+önce(?:\s+yayınlandı)?$/i,
    units: ['sn. saniye', 'dk. dakika', 'sa. saat', 'gün', 'hf. hafta', 'ay', 'yıl'],
  },
  vi: {
    shape: /^(?:phát\s+trực\s+tiếp\s+)?(\d+)\s+(\S+)\s+trước$/i,
    units: ['giây', 'phút', 'giờ', 'ngày', 'tuần', 'tháng', 'năm'],
  },
  // Arabic writes one and two as words, with no digit. On cards, three to ten
  // months start with خلال ("within"), as in the Unicode data; nothing else does.
  ar: {
    shape: /^(?:تم\s+البث\s+)?(?:قبل|خلال(?=\s+\d+\s+أشهر$))\s+(?:(\d+)\s+)?(\S+(?:\s+واحدة?)?)$/,
    units: ['ثانية ثوانٍ ثوانِ', 'دقيقة دقائق', 'ساعة ساعات', 'يوم يومًا أيام', 'أسبوع أسبوعًا أسابيع',
      'شهر شهرًا أشهر', 'سنة سنوات'],
    one: ['ثانية واحدة', 'دقيقة واحدة', 'ساعة واحدة', 'يوم واحد', 'أسبوع واحد', 'شهر واحد', 'سنة واحدة'],
    two: ['ثانيتين', 'دقيقتين', 'ساعتين', 'يومين', 'أسبوعين', 'شهرين', 'سنتين'],
  },
  pl: {
    shape: /^(?:transmisja\s+odbyła\s+się\s+)?(\d+)\s+(\S+)\s+temu$/i,
    units: ['sek. sekundę sekundy sekund', 'min minutę minuty minut', 'godz. godzinę godziny godzin', 'dzień dnia dni',
      'tydz. tyg. tydzień tygodnia tygodnie tygodni', 'mies. miesiąc miesiąca miesiące miesięcy', 'rok roku lata lat'],
  },
  nl: {
    shape: /^(?:gestreamd:\s*)?(\d+)\s+(\S+)\s+geleden$/i,
    units: ['sec. seconde seconden', 'min. minuut minuten', 'uur', 'dag dgn dagen', 'week weken', 'maand maanden', 'jaar'],
  },
  th: {
    shape: /^(?:สตรีมแล้วเมื่อ\s*)?(\d+)\s*(\S+?)\s*ที่(?:แล้ว|ผ่านมา)$/,
    units: ['วินาที', 'นาที', 'ชม. ชั่วโมง', 'วัน', 'สัปดาห์', 'เดือน', 'ปี'],
  },
  // Simplified, Traditional (Taiwan) and Hong Kong: pageLanguage() is zh for all.
  // No word means one thing in one of them and another in the next.
  zh: {
    shape: /^(?:直播(?:时间|時間)：\s*)?(\d+)\s*(\S+?)\s*前(?:曾經串流)?$/,
    units: ['秒 秒钟', '分钟 分鐘', '小时 小時', '天 日', '周 週 星期', '个月 個月', '年'],
  },
  uk: {
    shape: /^(?:трансляція\s+відбулася\s+)?(\d+)\s+(\S+)\s+тому$/i,
    units: ['с секунду секунди секунд', 'хв хвилину хвилини хвилин', 'год годину години годин', 'дн. день дні днів дня',
      'тиж. тиждень тижні тижнів тижня', 'міс. місяць місяці місяців місяця', 'р. рік роки років року'],
  },
  bn: {
    shape: /^(\d+)\s+(\S+)\s+(?:আগে|পূর্বে)(?:\s+এ\s+স্ট্রীম\s+হয়েছে)?$/,
    units: ['সেকেন্ড', 'মিনিট', 'ঘণ্টা', 'দিন', 'সপ্তাহ', 'মাস', 'বছর'],
  },
  // YouTube really does write "(na)": 4 (na) araw ang nakalipas.
  fil: {
    shape: /^(?:nai-stream\s+)?(\d+)\s+(?:\(na\)\s+)?(\S+)\s+ang\s+nakalipas$/i,
    units: ['seg. segundo', 'min. minuto', 'oras', 'araw', 'linggo', 'buwan', 'taon'],
  },
  ms: {
    shape: /^(?:distrim\s+pada\s+)?(\d+)\s+(\S+)\s+lalu$/i,
    units: ['saat', 'min minit', 'jam', 'hari', 'mgu minggu', 'bln bulan', 'thn tahun'],
  },
  ro: {
    shape: /^(?:transmis\s+live\s+)?acum\s+(\d+)\s+(?:de\s+)?(\S+)$/i,
    units: ['sec. secundă secunde', 'min. minut minute', 'h oră ore', 'zi zile', 'săpt. săptămână săptămâni', 'lună luni', 'an ani'],
  },
};

// How a finished stream's age differs from a plain one, by page language: the
// same words the shapes above allow. A premiere ("Premiered 2y ago") isn't a
// stream, and neither is one that is live now or upcoming: those have no age.
const STREAM_WORDS = {
  en: /^streamed\s/i,
  es: /^(?:emitido|transmitido)\s/i,
  pt: /^transmitido\s/i,
  fr: /^diffusée?\s/i,
  de: /\sgestreamt$/i,
  hi: /\sस्ट्रीम\s+किया\s+गया$/,
  ja: /配信済み$/,
  id: /^streaming\s/i,
  ko: /^스트리밍\s+시간:/,
  ru: /^трансляция\s/i,
  it: /^trasmesso\s/i,
  tr: /\syayınlandı$/i,
  vi: /^phát\s/i,
  ar: /^تم\s+البث\s/,
  pl: /^transmisja\s/i,
  nl: /^gestreamd:/i,
  th: /^สตรีมแล้วเมื่อ/,
  zh: /^直播(?:时间|時間)：|曾經串流$/,
  uk: /^трансляція\s/i,
  bn: /\sস্ট্রীম\s+হয়েছে$/,
  fil: /^nai-stream\s/i,
  ms: /^distrim\s/i,
  ro: /^transmis\s/i,
};

function isPastStream(text, language = pageLanguage()) {
  return ageInMinutes(text, language) !== null && STREAM_WORDS[language].test(text.normalize('NFC').trim());
}

function ageInOtherLanguage(text, language) {
  if (!Object.hasOwn(AGE_LANGUAGES, language)) return null;
  const { shape, units, one, two } = AGE_LANGUAGES[language];
  const m = text.normalize('NFC').trim().match(shape);
  if (!m) return null;
  if (m[1] === undefined) { // no digit: one or two, in a language that has words for them
    const words = m[2].replace(/\s+/, ' ');
    for (const [i, forms] of [one, two].entries()) {
      if (forms.includes(words)) return (i + 1) * UNIT_MINUTES[forms.indexOf(words)];
    }
    return null;
  }
  const unit = units.findIndex((words) => words.split(' ').includes(m[2].toLowerCase()));
  return unit === -1 ? null : parseInt(m[1], 10) * UNIT_MINUTES[unit];
}

// A video's length in seconds from the badge on its thumbnail: "11:03" or
// "1:35:33". Null for any other badge ("LIVE", "SHORTS", "22 videos", "4K").
function lengthInSeconds(text) {
  const m = text.trim().match(/^(?:(\d+):)?(\d{1,2}):(\d{2})$/);
  return m ? Number(m[1] || 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) : null;
}

// Where the badge is:
// - ytd-video-renderer: ytd-thumbnail-overlay-time-status-renderer holds a
//   badge-shape with the time as its text. Seen on a live signed-out search,
//   2026-12-24, on all 26 videos that weren't live. It is there before the card
//   is scrolled to, and stays (not displayed) while a preview plays.
// - yt-lockup-view-model: not in that search. yt-dlp, which reads the same page
//   data, takes the length from the text of a "thumbnailBadgeViewModel" on the
//   thumbnail (its youtube/_tab.py, read 2026-12-24). So the badge is looked for
//   under both names; if neither is there the video is left alone.
function lengthOf(renderer) {
  for (const badge of renderer.querySelectorAll('badge-shape, yt-thumbnail-badge-view-model')) {
    const seconds = lengthInSeconds(badge.textContent);
    if (seconds !== null) return seconds;
  }
  return null;
}

// How a view count is written, by page language. English "28K", "3.6M" and
// "223" were seen on a live signed-out search (2026-12-24), and "2.3K views" on
// Shorts there. The others were seen on YouTube on 2026-12-25 and 27; what still comes
// only from CLDR 48.0.0 is in docs/views-by-language.md. Cards show the short
// units with no word for "views". The long units ("mille", "Millionen") and the
// words were seen in the aria-label and on Shorts, and are read in case YouTube
// shows them, as it does in English.
const VIEW_LANGUAGES = {
  en: { units: { k: 1e3, m: 1e6, b: 1e9, bn: 1e9, l: 1e5, lakh: 1e5, cr: 1e7, crore: 1e7 }, words: 'views?' },
  es: { units: { k: 1e3, mil: 1e3, m: 1e6, 'millón': 1e6, millones: 1e6 }, words: 'visualizaciones|visualización|vistas?' },
  pt: { units: { mil: 1e3, m: 1e6, mi: 1e6, 'milhão': 1e6, 'milhões': 1e6, bi: 1e9, mm: 1e9 }, words: 'visualizações|visualização' },
  fr: { units: { k: 1e3, mille: 1e3, m: 1e6, million: 1e6, millions: 1e6, md: 1e9, g: 1e9 }, words: 'vues?' },
  de: { units: { 'mio.': 1e6, million: 1e6, millionen: 1e6, 'mrd.': 1e9 }, words: 'aufrufe?' },
  hi: { units: { 'हज़ार': 1e3, 'लाख': 1e5, 'क॰': 1e7, 'करोड़': 1e7, 'अ॰': 1e9 }, words: 'व्यू' },
  ja: { units: { '万': 1e4, '億': 1e8 }, words: '回視聴' },
  id: { units: { rb: 1e3, ribu: 1e3, jt: 1e6, juta: 1e6, m: 1e9 }, words: 'x ditonton' },
  ko: { units: { '천': 1e3, '만': 1e4, '억': 1e8 }, before: '조회수', words: '회' },
  ru: { units: { 'тыс.': 1e3, 'тысяча': 1e3, 'тысячи': 1e3, 'тысяч': 1e3, 'млн': 1e6, 'миллион': 1e6, 'миллиона': 1e6,
    'миллионов': 1e6, 'млрд': 1e9, 'миллиард': 1e9, 'миллиарда': 1e9, 'миллиардов': 1e9 }, words: 'просмотр(?:а|ов)?' },
  it: { units: { k: 1e3, mila: 1e3, mln: 1e6, milione: 1e6, milioni: 1e6, mld: 1e9, miliardo: 1e9, miliardi: 1e9 }, words: 'visualizzazion[ei]' },
  tr: { units: { b: 1e3, bin: 1e3, mn: 1e6, milyon: 1e6, mr: 1e9, milyar: 1e9 }, words: 'görüntüleme' },
  vi: { units: { n: 1e3, 'nghìn': 1e3, tr: 1e6, 'triệu': 1e6, t: 1e9, 'tỷ': 1e9 }, words: 'lượt xem' },
  ar: { units: { 'ألف': 1e3, 'آلاف': 1e3, 'مليون': 1e6, 'ملايين': 1e6, 'مليار': 1e9 }, words: 'مشاهدة|مشاهدات' },
  pl: { units: { 'tys.': 1e3, 'tysiąc': 1e3, 'tysiąca': 1e3, 'tysiące': 1e3, 'tysięcy': 1e3, mln: 1e6, milion: 1e6, miliona: 1e6,
    miliony: 1e6, 'milionów': 1e6, mld: 1e9, miliard: 1e9, miliarda: 1e9, miliardy: 1e9, 'miliardów': 1e9 }, words: 'wyświetle(?:nie|nia|ń)' },
  nl: { units: { k: 1e3, duizend: 1e3, 'mln.': 1e6, miljoen: 1e6, 'mld.': 1e9, miljard: 1e9 }, words: 'weergaven?' },
  th: { units: { 'พัน': 1e3, 'หมื่น': 1e4, 'แสน': 1e5, 'ล้าน': 1e6, 'พันล้าน': 1e9, 'หมื่นล้าน': 1e10 }, before: 'การดู', words: 'ครั้ง' },
  zh: { units: { '万': 1e4, '萬': 1e4, '亿': 1e8, '億': 1e8, k: 1e3, m: 1e6, b: 1e9 }, before: '(?:觀看次數|收看次數)：', words: '次观看|次' },
  uk: { units: { 'тис.': 1e3, 'тисяча': 1e3, 'тисячі': 1e3, 'тисяч': 1e3, 'млн': 1e6, 'мільйон': 1e6, 'мільйона': 1e6, 'мільйони': 1e6,
    'мільйонів': 1e6, 'млрд': 1e9, 'мільярд': 1e9, 'мільярда': 1e9, 'мільярди': 1e9, 'мільярдів': 1e9 }, words: 'перегляд(?:и|ів|у)?' },
  bn: { units: { 'হা': 1e3, 'হাজার': 1e3, 'লা': 1e5, 'লাখ': 1e5, 'কো': 1e7, 'কোটি': 1e7 }, words: '(?:টি\\s*)?ভিউ' },
  fil: { units: { k: 1e3, libo: 1e3, m: 1e6, milyon: 1e6, b: 1e9, bilyon: 1e9 }, words: 'panonood' },
  ms: { units: { k: 1e3, ribu: 1e3, j: 1e6, juta: 1e6, b: 1e9, bilion: 1e9 }, words: 'tontonan' },
  ro: { units: { k: 1e3, mie: 1e3, mii: 1e3, 'mil.': 1e6, milion: 1e6, milioane: 1e6, 'mld.': 1e9, miliard: 1e9, miliarde: 1e9 }, words: 'vizionări|vizionare' },
};

// Reads "1.2K", "3M", "1,234", "1 view" or "No views". Returns null if the text
// isn't a view count ("913 watching"), else {count, named}: named is false for a
// bare number, which could be something else, such as a channel's name.
function viewsInText(text, language = pageLanguage()) {
  if (!Object.hasOwn(VIEW_LANGUAGES, language)) return null;
  const { units, words, before = '' } = VIEW_LANGUAGES[language]; // "before" is a word ahead of the number
  const whole = text.normalize('NFC').trim().toLowerCase();
  if (language === 'en' && whole === 'no views') return { count: 0, named: true };
  const bare = whole.replace(new RegExp(`\\s*(?:d[ei]\\s+)?(?:${words.normalize('NFC')})$`), '')
    .replace(new RegExp(`^${before.normalize('NFC')}\\s*`), '');
  // Romanian and Filipino can put a word between: "445 de mii", "174 na libo".
  const m = bare.match(/^(\d[\d.,\s]*?)\s*(?:(?:de|na)\s+)?([^\d.,\s]\S*)?$/);
  if (!m) return null;
  const unitName = Object.keys(units).find((u) => u.normalize('NFC') === m[2]);
  if (m[2] && !unitName) return null;
  // The decimal sign differs by region (1,2 M in Spain, 1.2 M in Mexico), so go
  // by the digits: three after the last sign means thousands, else a fraction.
  const digits = m[1].replace(/\s/g, '');
  let n;
  if (/^\d{1,3}(?:[.,]\d{2,3})*[.,]\d{3}$/.test(digits)) n = Number(digits.replace(/[.,]/g, ''));
  else if (/^\d+$/.test(digits) || (unitName && /^\d+[.,]\d{1,2}$/.test(digits))) n = Number(digits.replace(',', '.'));
  else return null;
  return { count: Math.round(n * (unitName ? units[unitName] : 1)), named: bare !== whole };
}

const METADATA = 'span.inline-metadata-item, span.ytContentMetadataViewModelMetadataText';

// A card's view count, or null if it shows none that can be read. A bare number
// counts only right before the age, in the same row, which is where YouTube puts
// it. yt-dlp reads the newer cards' page data the same way (2026-12-24).
function viewsOf(renderer) {
  const spans = [...renderer.querySelectorAll(METADATA)];
  const row = (span) => span.closest('[class*="MetadataRow"]');
  for (const [i, span] of spans.entries()) {
    const views = viewsInText(span.textContent);
    if (views === null) continue;
    const next = spans[i + 1];
    if (views.named || (next && row(next) === row(span) && ageInMinutes(next.textContent) !== null)) return views.count;
  }
  return null;
}

// The red bar YouTube draws along the bottom of a thumbnail you've watched some
// of. Its inline width is the share watched, such as "width: 95%". Not checked
// on a signed-in page: the names come from two open source tools that read the
// same bar, looked at 2026-12-25. If YouTube renames it, this is the one place.
// - ytd-video-renderer and older home cards: "#progress" in the overlay.
//   https://github.com/insin/control-panel-for-youtube (page.js, hideWatched)
// - yt-lockup-view-model: the "Segment" classes.
//   https://github.com/EvHaus/youtube-hide-watched (main.user.js, findWatchedElements)
// The bar of a preview that plays on hover has other names, so it isn't read.
const WATCHED_BAR = 'ytd-thumbnail-overlay-resume-playback-renderer #progress, ' +
  '.ytThumbnailOverlayProgressBarHostWatchedProgressBarSegment, ' +
  '.ytThumbnailOverlayProgressBarHostWatchedProgressBarSegmentModern';

// How much of a card's video was watched, in percent. Null if there is no bar,
// or its width isn't a percentage.
function watchedOf(renderer) {
  const m = renderer.querySelector(WATCHED_BAR)?.style.width.match(/^(\d+(?:\.\d+)?)%$/);
  return m ? Number(m[1]) : null;
}

const limitOf = (value) => (value > 0 ? value : 0);

// A card's age in minutes, or null, and whether it is a past stream.
function ageOf(renderer) {
  let age = null;
  let stream = false;
  renderer.querySelectorAll(METADATA).forEach((span) => {
    const a = ageInMinutes(span.textContent);
    if (a === null) return;
    age = a;
    if (isPastStream(span.textContent)) stream = true;
  });
  return { age, stream };
}

// Watched, length and views. A video whose bar, length or views can't be read passes.
// The bar is read every time: its width is a style, and those aren't watched for changes.
function isFilteredOut(renderer) {
  if (settings.hideWatched === true) {
    const watched = watchedOf(renderer);
    if (watched !== null && watched >= (limitOf(settings.watchedPercent) || DEFAULTS.watchedPercent)) return true;
  }
  const shorter = limitOf(settings.shorterThan) * 60;
  const longer = limitOf(settings.longerThan) * 60;
  if (shorter || longer) {
    const seconds = remembered(renderer, 'length', lengthOf);
    if (seconds !== null && ((shorter && seconds >= shorter) || (longer && seconds <= longer))) return true;
  }
  const least = limitOf(settings.minViews);
  if (!least) return false;
  const views = remembered(renderer, 'views', viewsOf);
  return views !== null && views < least;
}

// Whether anything besides the "older than" limit hides videos.
function hasOtherFilters() {
  return settings.hideStreams === true || settings.hideWatched === true ||
    [settings.shorterThan, settings.longerThan, settings.minViews, settings.minAgeDays].some((v) => limitOf(v) > 0);
}

// The saved setting in whole minutes. 0 means the filter is off, which is
// also how a negative or unreadable value is treated.
function limitInMinutes(maxAgeDays) {
  return maxAgeDays > 0 ? Math.round(maxAgeDays * 1440) : 0;
}

function isTooOld(ageMinutes, limitMinutes) {
  return ageMinutes !== null && limitMinutes > 0 && ageMinutes > limitMinutes;
}

// "Newer than" keeps a video that is exactly at the limit, as "older than" does.
function isTooNew(ageMinutes, limitMinutes) {
  return ageMinutes !== null && ageMinutes < limitMinutes;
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
// The newer than, past streams, watched, length and views filters hide cards here too, on both pages: the home
// page's cards show the same badge and metadata as the search page's newer ones.
// Returns what the row says about the page it is on. "out" is how many videos are
// older than the limit or fail one of those, whether hidden now or shown again
// with the row's Show button. "byHand" is how many the Hide and Hide channel
// buttons hid, and "left" how many are still to be seen.
function applyFilters() {
  const limit = limitInMinutes(settings.maxAgeDays);
  const newest = limitInMinutes(settings.minAgeDays);
  const outCells = new Set();
  const sortBy = new Map(); // grid cell -> age or views, for applyOrder
  const onChannel = onChannelTab();
  const channelList = findChannelList();
  let byHand = 0;
  let left = 0;
  catchUp();
  const removed = applyKinds();
  const gone = applyChannels();
  document.querySelectorAll(CARDS).forEach((renderer) => {
    const id = remembered(renderer, 'id', videoIdFor);
    if (id !== null) remembered(renderer, 'buttons', addButtons);
    const cell = gridCellFor(renderer);
    const counted = onChannel ? channelList !== null && channelList.contains(renderer) : renderer.closest('ytd-search') !== null;
    if (id !== null && hiddenIds.has(id)) {
      cell.style.display = 'none';
      if (counted) byHand++;
      return;
    }
    const { age, stream } = remembered(renderer, 'age', ageOf);
    const oneVideo = !cell.matches(NOT_ONE_VIDEO);
    if (oneVideo) {
      const value = settings.order === 'newest' ? age : settings.order === 'views' ? remembered(renderer, 'views', viewsOf) : null;
      if (value !== null) sortBy.set(cell, value);
    }
    // No parsable date: the age filter can't judge it, so show it. This also
    // brings back a card that was hidden by the Hide button and then unhidden.
    const out = isTooOld(age, limit) || (oneVideo && (isTooNew(age, newest) || (stream && settings.hideStreams === true) || isFilteredOut(renderer)));
    if (counted) {
      const goneToo = gone.has(cell) || gone.has(renderer);
      if (out && !removed.has(cell) && !goneToo) outCells.add(cell);
      else outCells.delete(cell);
      if (goneToo) byHand++;
      else if (id !== null && (!out || showHidden)) left++;
    }
    cell.style.display = out && !(counted && showHidden) ? 'none' : '';
  });
  applyOrder(sortBy);
  return { out: outCells.size, byHand, left };
}

// Hide Shorts, and Hide suggestion shelves. The classes turn on the rules in
// grid.css, which decide what is hidden. Returns the grid cells those rules hide
// (they carry --yt-grid-removed), so the age row doesn't count them.
function applyKinds() {
  const root = document.documentElement;
  root.classList.toggle('yt-grid-no-shorts', settings.hideShorts === true);
  root.classList.toggle('yt-grid-no-shelves', settings.hideShelves === true);
  if (!settings.hideShorts && !settings.hideShelves) return new Set();
  return new Set([...document.querySelectorAll(SEARCH_GRID + ' > *')].filter((cell) =>
    getComputedStyle(cell).getPropertyValue('--yt-grid-removed').trim() === '1'));
}

// Newest first and Most viewed. Each video's CSS "order" is its place among the
// ages or view counts on the page, so the grid sorts itself: equal ones share a
// place and keep YouTube's order, and results that load later fall into place.
// A place, not the count itself: "order" has a limit, and grid.css uses the
// numbers from 1000000000. YouTube's own elements are never moved, and taking
// the numbers and the class away gives back its order. grid.css puts what has
// no number after the sorted videos and the "load more" row last. Only styles
// change here, which the observer below doesn't watch, so this can't loop.
const SORTED_CLASS = 'yt-grid-sorted';
// Shelves and ads can hold dated videos, and a playlist links to one; none of
// them is a single dated video.
const NOT_ONE_VIDEO = 'ytd-shelf-renderer, ytd-reel-shelf-renderer, grid-shelf-view-model, ' +
  'ytd-horizontal-card-list-renderer, ytd-ad-slot-renderer, ytd-search-pyv-renderer, ' +
  'ytd-promoted-sparkles-web-renderer, :has(yt-collections-stack)';
function applyOrder(sortBy) {
  const sorted = settings.order === 'newest' || settings.order === 'views';
  const places = [...new Set(sortBy.values())].sort((a, b) => (settings.order === 'views' ? b - a : a - b));
  const placeOf = new Map(places.map((value, i) => [value, String(i + 1)]));
  document.documentElement.classList.toggle(SORTED_CLASS, sorted);
  document.querySelectorAll(SEARCH_GRID + ' > *').forEach((cell) => {
    const order = sortBy.has(cell) ? placeOf.get(sortBy.get(cell)) : '';
    if (cell.style.order !== order) cell.style.order = order;
  });
}

// A channel's Videos tab, Live tab and own search, which get the age row too. By
// address, so in any language: /@name/videos, /channel/ID/streams, /@name/search.
const onChannelTab = () => /^\/.+\/(?:videos|streams|search)\/?$/.test(location.pathname);

// The list of videos on such a page, or null. The tabs have the home page's grid
// and the search a section list, both right inside #primary (live, signed out,
// 2026-12-27). YouTube keeps pages you left in the document, marked hidden.
function findChannelList() {
  if (!onChannelTab()) return null;
  return [...document.querySelectorAll('ytd-browse[page-subtype="channels"] #primary > :is(ytd-rich-grid-renderer, ytd-section-list-renderer)')]
    .find((list) => !list.closest('[hidden]')) || null;
}

// The age row above the search grid: the presets, then "N hidden" and a
// Show/Hide button. On a channel it is there only while videos are hidden, or
// shown again with Show. It works on the results YouTube has loaded and never asks
// for more. There is one row element, moved into place when needed, so in-app
// navigation can't leave a second one behind.
let showHidden = false; // Show was pressed for the current search or channel tab
let ageRow = null;

// Said in the row when a preset turned "newer than" off, until the next change.
let ageNote = '';

// A preset below the "newer than" limit would leave nothing to show, so that
// limit goes, and the row says so. Any other preset leaves it alone.
function setAge(minutes) {
  showHidden = false;
  ageNote = '';
  settings.maxAgeDays = minutes / 1440;
  const change = { maxAgeDays: settings.maxAgeDays };
  const newest = limitInMinutes(settings.minAgeDays);
  if (minutes && newest > minutes) {
    ageNote = `Turned off: hide newer than ${ageWords(newest)}`;
    settings.minAgeDays = change.minAgeDays = 0;
  }
  chrome.storage.sync.set(change);
  applyAll();
}

// "1 week" for a preset, else a number of days.
function ageWords(minutes) {
  const preset = AGE_PRESETS.find((p) => p.minutes > 0 && p.minutes === minutes);
  if (preset) return '1 ' + preset.label.toLowerCase();
  const days = minutes / 1440;
  return `${days} ${days === 1 ? 'day' : 'days'}`;
}

function buildAgeRow() {
  const row = document.createElement('div');
  row.className = 'yt-grid-ages';
  row.lang = 'en';
  row.setAttribute('role', 'group');
  row.setAttribute('aria-label', 'Hide videos older than');
  row.title = 'Search Grid: hides older videos from the results YouTube has loaded. It doesn\'t fetch extra ones. ' +
    'The count includes videos hidden by the popup\'s newer than, past streams, watched, length and views settings.';
  AGE_PRESETS.forEach(({ label, minutes }) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'yt-grid-age';
    btn.textContent = label;
    btn.dataset.minutes = minutes;
    btn.addEventListener('click', () => setAge(minutes));
    row.appendChild(btn);
  });
  const custom = document.createElement('span');
  custom.className = 'yt-grid-age yt-grid-age-custom';
  const count = document.createElement('span');
  count.className = 'yt-grid-age-count';
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'yt-grid-age-toggle';
  toggle.addEventListener('click', () => {
    showHidden = !showHidden;
    applyAll();
  });
  const note = document.createElement('span');
  note.className = 'yt-grid-age-note';
  const empty = document.createElement('span');
  empty.className = 'yt-grid-age-empty';
  row.append(custom, count, toggle, note, empty);
  return row;
}

// Only touches the page when something changed: the observer below sees every
// change made here, so an unconditional write would loop.
function setText(el, text) {
  if (el.textContent !== text) el.textContent = text;
}

// The ages that are left, when there is a "newer than" limit.
function rangeWords(newest, oldest) {
  if (!oldest) return `${ageWords(newest)} old or more`;
  return newest === oldest ? `${ageWords(newest)} old` : `${ageWords(newest)} to ${ageWords(oldest)} old`;
}

// Why a channel tab looks empty. What the Hide buttons hid isn't in the count,
// and Show doesn't bring it back.
function emptyWords(byHand) {
  const all = 'Every video loaded so far is hidden.';
  return byHand ? `${all} ${byHand} with Hide or Hide channel: unhide in the popup.` : all;
}

function updateAgeRow({ out: outCount, byHand, left }) {
  const onChannel = onChannelTab();
  const results = onChannel ? findChannelList()
    : document.querySelector('ytd-search ytd-section-list-renderer') || document.querySelector(SEARCH_GRID);
  const empty = onChannel && left === 0 && outCount + byHand > 0;
  if (!results || (onChannel && outCount === 0 && !empty)) {
    // A channel's other tabs share its page, so the row must not stay behind.
    if (ageRow && ageRow.closest('ytd-browse')) {
      // Any, pressed with the keyboard, takes the row away: go on to the first video.
      const link = ageRow.contains(document.activeElement) && results && [...results.querySelectorAll('a[href]')].find(isShown);
      ageRow.remove();
      if (link) link.focus();
    }
    sayCount('');
    return;
  }
  if (!ageRow) ageRow = buildAgeRow();
  if (ageRow.nextElementSibling !== results) results.before(ageRow);

  const limit = limitInMinutes(settings.maxAgeDays);
  let isPreset = false;
  ageRow.querySelectorAll('button.yt-grid-age').forEach((btn) => {
    const on = Number(btn.dataset.minutes) === limit;
    if (on) isPreset = true;
    btn.setAttribute('aria-pressed', String(on));
  });
  const custom = ageRow.querySelector('.yt-grid-age-custom');
  const days = settings.maxAgeDays;
  const newest = limitInMinutes(settings.minAgeDays);
  custom.hidden = isPreset && !newest;
  setText(custom, newest ? rangeWords(newest, limit)
    : isPreset ? '' : `Custom: ${days} ${days === 1 ? 'day' : 'days'}`);
  const note = ageRow.querySelector('.yt-grid-age-note');
  note.hidden = ageNote === '';
  setText(note, ageNote);
  const emptyNote = ageRow.querySelector('.yt-grid-age-empty');
  emptyNote.hidden = !empty;
  setText(emptyNote, empty ? emptyWords(byHand) : '');

  // "older" only while the "older than" limit is the one thing that hides videos.
  const others = hasOtherFilters();
  const off = (limit === 0 && !others) || (onChannel && outCount === 0);
  setText(ageRow.querySelector('.yt-grid-age-count'),
    off ? '' : showHidden ? `${outCount} ${others ? 'filtered' : 'older'} shown` : `${outCount} hidden`);
  sayCount([
    off ? '' : showHidden ? `${videos(outCount, others ? 'filtered ' : 'older ')} shown` : outCount ? `${videos(outCount)} hidden` : 'No videos hidden',
    ageNote, empty ? emptyWords(byHand) : '',
  ].filter(Boolean).join('. '));
  const toggle = ageRow.querySelector('.yt-grid-age-toggle');
  toggle.hidden = off || outCount === 0;
  setText(toggle, showHidden ? 'Hide' : 'Show');
  toggle.setAttribute('aria-label',
    !showHidden ? 'Show hidden videos' : others ? 'Hide filtered videos' : 'Hide older videos');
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

// What can be read on this page, for the popup's notice and scripts/check-youtube.mjs.
// A live or upcoming video has no age and no length, and a playlist or mix has neither
// too, so they aren't judged. Marks seen on signed-out search and channel pages,
// 2027-01-02: a live one has a badge-shape with ytBadgeShapeLive or
// ytBadgeShapeThumbnailLive, an upcoming one a word for a length.
const LIVE_MARK = 'badge-shape:is(.ytBadgeShapeLive, .ytBadgeShapeThumbnailLive)';
const THUMBNAIL_BADGE = 'badge-shape.ytBadgeShapeThumbnailBadge, yt-thumbnail-badge-view-model';
const isLive = (card) => card.querySelector(LIVE_MARK) !== null;
const isUnfinished = (card) => isLive(card) ||
  [...card.querySelectorAll(THUMBNAIL_BADGE)].some((b) => /^[^\p{N}]+$/u.test(b.textContent.trim()));
// By its first link: a Short can have a later one to /watch, and has no length.
const isShort = (card) => card.querySelector('a[href*="/watch?"], a[href*="/shorts/"]')?.matches('[href*="/shorts/"]') === true;
const inPlay = (el) => !el.closest('[hidden]') && !el.closest(ADS);

// "loose" is how many videos are linked outside the cards this script knows: many of
// them and no card means that YouTube changed the cards. null on any other kind of page.
function whatIsRead() {
  const kind = onChannelTab() ? 'channel' : { '/results': 'search', '/': 'home' }[location.pathname];
  if (!kind) return null;
  catchUp();
  const found = [...document.querySelectorAll(CARDS)].filter((card) => inPlay(card) && !isShort(card) && videoIdFor(card) !== null &&
    !card.querySelector('yt-collections-stack') && !/[?&]list=/.test(card.querySelector('a[href*="/watch?v="]').href));
  const judged = found.filter((card) => !isUnfinished(card));
  const loose = new Set([...document.querySelectorAll('a[href*="/watch?v="]')]
    .filter((a) => inPlay(a) && !a.closest(CARDS) && !/[?&]list=/.test(a.href)).map((a) => new URL(a.href).searchParams.get('v')));
  const read = (fact) => judged.filter(fact).length;
  return {
    kind,
    language: pageLanguage(),
    knownLanguage: Object.hasOwn(VIEW_LANGUAGES, pageLanguage()),
    videos: found.length,
    judged: judged.length,
    loose: loose.size,
    live: found.filter(isLive).length,
    streams: read((card) => remembered(card, 'age', ageOf).stream),
    age: read((card) => remembered(card, 'age', ageOf).age !== null),
    length: read((card) => remembered(card, 'length', lengthOf) !== null),
    views: read((card) => remembered(card, 'views', viewsOf) !== null),
    channel: read((card) => remembered(card, 'channels', channelsOf).size > 0),
  };
}

// The popup's question: is there a filter on that can't work here, because what it goes
// by isn't read on a single video of a page full of them? Fewer videos than this prove
// nothing. Watched isn't among them: no red bar is what an unwatched video looks like.
const PAGE_FULL = 8;
function whatIsMissing() {
  const page = whatIsRead();
  if (!page) return null;
  const on = (...keys) => keys.some((key) => limitOf(settings[key]) > 0);
  const sorts = (order) => page.kind === 'search' && settings.order === order;
  const needs = {
    age: on('maxAgeDays', 'minAgeDays') || settings.hideStreams === true || sorts('newest'),
    length: on('shorterThan', 'longerThan'),
    views: on('minViews') || sorts('views'),
    // A channel's own pages don't name the channel on each card.
    channel: page.kind !== 'channel' && hiddenChannels.size > 0,
  };
  const used = Object.keys(needs).filter((fact) => needs[fact]);
  if (page.videos === 0 && page.loose >= PAGE_FULL && (used.length || settings.hideWatched === true || hiddenIds.size)) {
    return { missing: ['video'], count: page.loose, knownLanguage: true };
  }
  if (page.judged < PAGE_FULL) return { missing: [] };
  return { missing: used.filter((fact) => page[fact] === 0), count: page.judged, knownLanguage: page.knownLanguage };
}

// Only the popup asks, and the answer goes to it alone. Nothing is stored or sent on.
chrome.runtime?.onMessage?.addListener((message, sender, answer) => {
  if (message === 'what is missing') answer(whatIsMissing());
});

function applyAll() {
  applyCardWidth(settings.cardWidth);
  updateAgeRow(applyFilters());
  collapseEmptyItems();
}

// Coalesce bursts of DOM changes into one pass per animation frame.
let pending = false;
function scheduleApply() {
  if (pending) return;
  pending = true;
  requestAnimationFrame(() => {
    pending = false;
    updateAgeRow(applyFilters());
    collapseEmptyItems();
  });
}

chrome.storage.sync.get(DEFAULTS, (stored) => {
  settings = { ...DEFAULTS, ...stored };
  applyAll();
});

chrome.storage.local.get({ hiddenVideos: [], hiddenChannels: [] }, (stored) => {
  hiddenIds = new Set(stored.hiddenVideos);
  hiddenChannels = readChannels(stored.hiddenChannels);
  applyAll();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local') {
    if (changes.hiddenVideos) hiddenIds = new Set(changes.hiddenVideos.newValue || []);
    if (changes.hiddenChannels) hiddenChannels = readChannels(changes.hiddenChannels.newValue);
    if (changes.hiddenVideos || changes.hiddenChannels) applyAll();
    return;
  }
  if (area !== 'sync') return;
  if (changes.cardWidth) settings.cardWidth = changes.cardWidth.newValue;
  if (changes.order) settings.order = changes.order.newValue;
  if (changes.hideShorts) settings.hideShorts = changes.hideShorts.newValue;
  if (changes.hideShelves) settings.hideShelves = changes.hideShelves.newValue;
  if (changes.maxAgeDays && changes.maxAgeDays.newValue !== settings.maxAgeDays) {
    settings.maxAgeDays = changes.maxAgeDays.newValue;
    showHidden = false;
    ageNote = '';
  }
  for (const key of ['shorterThan', 'longerThan', 'minViews', 'minAgeDays', 'hideStreams', 'hideWatched', 'watchedPercent']) {
    if (!changes[key] || changes[key].newValue === settings[key]) continue;
    settings[key] = changes[key].newValue;
    showHidden = false;
    ageNote = '';
  }
  applyAll();
});

observer.observe(document.body, {
  childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['href', 'class'],
});

// YouTube is a single-page app: navigating between pages by using its own
// search box or nav links is a client-side route change (history.pushState),
// not a real browser navigation. Content scripts only ever inject on real
// navigations, so without this listener the grid/filter would apply once on
// the very first full page load and never again until a manual reload —
// even though the extension is working correctly. YouTube fires this event
// on `document` after every internal route change finishes.
// Show applies to one search or channel tab, so a new one starts with them hidden.
let lastPage = location.pathname + location.search;
document.addEventListener('yt-navigate-finish', () => {
  if (location.pathname + location.search !== lastPage) {
    lastPage = location.pathname + location.search;
    showHidden = false;
    ageNote = '';
  }
  applyAll();
});
