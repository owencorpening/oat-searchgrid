// maxAgeDays and minAgeDays: the Hour preset is 1/24. A number that is 0 is off.
const DEFAULTS = {
  cardWidth: 320, maxAgeDays: 0, order: 'youtube', hideShorts: false, hideShelves: false,
  shorterThan: 0, longerThan: 0, minViews: 0, minAgeDays: 0, hideStreams: false,
  hideWatched: false, watchedPercent: 90,
};
const LIMITS = ['shorterThan', 'longerThan', 'minViews'];

// The two age menus. Their values are minutes; a saved age that isn't one of
// them is Custom, in days.
function ageMenu(presetId, customId, daysId) {
  const [preset, custom, input] = [presetId, customId, daysId].map((id) => document.getElementById(id));
  preset.addEventListener('change', () => {
    custom.hidden = preset.value !== 'custom';
    if (!custom.hidden) input.focus();
  });
  return {
    show(days) {
      const minutes = days > 0 ? Math.round(days * 1440) : 0;
      const option = [...preset.options].find((o) => o.value === String(minutes));
      preset.value = option ? option.value : 'custom';
      input.value = option ? '' : days;
      custom.hidden = !!option;
    },
    chosen() {
      if (preset.value !== 'custom') return Number(preset.value) / 1440;
      return Math.max(0, parseInt(input.value, 10) || 0);
    },
    words() {
      if (preset.value !== 'custom') return '1 ' + preset.selectedOptions[0].textContent.toLowerCase();
      return this.chosen() === 1 ? '1 day' : this.chosen() + ' days';
    },
  };
}
const oldest = ageMenu('agePreset', 'customAge', 'maxAgeDays');
const newest = ageMenu('newerPreset', 'customNewer', 'minAgeDays');

// Whether YouTube has an age between the two, in days. Past a month it writes
// whole months (30 days here) or years (365), so 100 to 110 days has none.
// Weeks are allowed to run to 8, further than YouTube takes them.
function someAgeBetween(from, to) {
  if (from > to) return false;
  if (from <= 30) return true;
  const steps = [...[5, 6, 7, 8].map((n) => n * 7), ...Array.from({ length: 11 }, (_, i) => (i + 2) * 30)];
  return steps.some((days) => days >= from && days <= to) || Math.floor(to / 365) * 365 >= from;
}

// An empty box, a minus or anything unreadable is off.
const limitIn = (id) => Math.max(0, parseFloat(document.getElementById(id).value) || 0);

// The percentage shows only while its checkbox is on. Out of range is brought
// into it, and anything unreadable is the default.
const watchedBox = document.getElementById('hideWatched');
const showWatchedLimit = () => { document.getElementById('watchedLimit').hidden = !watchedBox.checked; };
watchedBox.addEventListener('change', showWatchedLimit);
const percentOf = (value) => Math.min(100, Math.max(0, parseInt(value, 10) || 0)) || DEFAULTS.watchedPercent;

// "Saved" goes away by itself; a problem stays until the next Save.
let statusTimer;
function showStatus(text, problem = false) {
  clearTimeout(statusTimer);
  const status = document.getElementById('status');
  status.textContent = text;
  status.classList.toggle('problem', problem);
  if (text && !problem) statusTimer = setTimeout(() => showStatus(''), 2000);
}

function showHiddenCount(ids) {
  const n = ids.length;
  document.getElementById('hiddenCount').textContent =
    n === 0 ? 'None' : n + (n === 1 ? ' video hidden' : ' videos hidden');
  document.getElementById('unhide').disabled = n === 0;
}

// Each hidden channel by name, with its own Unhide button.
function showChannels(channels) {
  document.getElementById('noChannels').hidden = channels.length > 0;
  document.getElementById('channels').replaceChildren(...channels.map(({ id, name }) => {
    const item = document.createElement('li');
    const label = document.createElement('span');
    label.textContent = name || id;
    label.title = name && name !== id ? `${name} (${id})` : id;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = 'Unhide';
    btn.setAttribute('aria-label', 'Unhide ' + (name || id));
    btn.addEventListener('click', () => unhideChannel(id));
    item.append(label, btn);
    return item;
  }));
}

// Reads the list again first: a YouTube tab may have added to it since.
function unhideChannel(id) {
  chrome.storage.local.get({ hiddenChannels: [] }, (s) => {
    const left = s.hiddenChannels.filter((c) => c.id !== id);
    chrome.storage.local.set({ hiddenChannels: left }, () => showChannels(left));
  });
}

document.addEventListener('DOMContentLoaded', () => {
  chrome.storage.sync.get(DEFAULTS, (s) => {
    document.getElementById('cardWidth').value = s.cardWidth;
    oldest.show(s.maxAgeDays);
    newest.show(s.minAgeDays);
    document.getElementById('hideStreams').checked = s.hideStreams === true;
    watchedBox.checked = s.hideWatched === true;
    document.getElementById('watchedPercent').value = percentOf(s.watchedPercent);
    showWatchedLimit();
    document.getElementById('order').value = ['newest', 'views'].includes(s.order) ? s.order : 'youtube';
    document.getElementById('hideShorts').checked = s.hideShorts === true;
    document.getElementById('hideShelves').checked = s.hideShelves === true;
    LIMITS.forEach((id) => { document.getElementById(id).value = s[id] > 0 ? s[id] : ''; });
  });
  chrome.storage.local.get({ hiddenVideos: [], hiddenChannels: [] }, (s) => {
    showHiddenCount(s.hiddenVideos);
    showChannels(s.hiddenChannels);
  });
});

document.getElementById('unhide').addEventListener('click', () => {
  chrome.storage.local.set({ hiddenVideos: [] }, () => showHiddenCount([]));
});

document.getElementById('save').addEventListener('click', () => {
  const cardWidth = parseInt(document.getElementById('cardWidth').value, 10) || DEFAULTS.cardWidth;
  const maxAgeDays = oldest.chosen();
  const minAgeDays = newest.chosen();
  const hideStreams = document.getElementById('hideStreams').checked;
  const hideWatched = watchedBox.checked;
  const watchedPercent = percentOf(document.getElementById('watchedPercent').value);
  const order = document.getElementById('order').value;
  const hideShorts = document.getElementById('hideShorts').checked;
  const hideShelves = document.getElementById('hideShelves').checked;
  const [shorterThan, longerThan, minViews] = LIMITS.map(limitIn);
  if (maxAgeDays && minAgeDays && !someAgeBetween(minAgeDays, maxAgeDays)) {
    showStatus(minAgeDays > maxAgeDays
      ? `Not saved: hiding videos newer than ${newest.words()} and older than ${oldest.words()} leaves none.`
      : `Not saved: YouTube rounds ages, and none falls between ${minAgeDays} and ${maxAgeDays} days.`, true);
    return;
  }
  if (shorterThan && longerThan >= shorterThan) {
    showStatus('Not saved: no video is longer than ' + longerThan + ' and shorter than ' + shorterThan + ' minutes.', true);
    return;
  }
  chrome.storage.sync.set({ cardWidth, maxAgeDays, order, hideShorts, hideShelves, shorterThan, longerThan, minViews, minAgeDays, hideStreams, hideWatched, watchedPercent }, () => {
    document.getElementById('watchedPercent').value = watchedPercent;
    oldest.show(maxAgeDays);
    newest.show(minAgeDays);
    showStatus('Saved');
  });
});
