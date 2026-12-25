// maxAgeDays: the Hour preset is 1/24. The last three: 0 = off.
const DEFAULTS = {
  cardWidth: 320, maxAgeDays: 0, order: 'youtube', hideShorts: false, hideShelves: false,
  shorterThan: 0, longerThan: 0, minViews: 0,
};
const LIMITS = ['shorterThan', 'longerThan', 'minViews'];

const agePreset = document.getElementById('agePreset');
const customAge = document.getElementById('customAge');
const maxAgeInput = document.getElementById('maxAgeDays');

// The menu's values are minutes. A saved age that isn't one of them is Custom.
function showAge(days) {
  const minutes = days > 0 ? Math.round(days * 1440) : 0;
  const preset = [...agePreset.options].find((o) => o.value === String(minutes));
  agePreset.value = preset ? preset.value : 'custom';
  maxAgeInput.value = preset ? '' : days;
  customAge.hidden = !!preset;
}

function chosenAge() {
  if (agePreset.value !== 'custom') return Number(agePreset.value) / 1440;
  return Math.max(0, parseInt(maxAgeInput.value, 10) || 0);
}

agePreset.addEventListener('change', () => {
  customAge.hidden = agePreset.value !== 'custom';
  if (!customAge.hidden) maxAgeInput.focus();
});

// An empty box, a minus or anything unreadable is off.
const limitIn = (id) => Math.max(0, parseFloat(document.getElementById(id).value) || 0);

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
    showAge(s.maxAgeDays);
    document.getElementById('order').value = s.order === 'newest' ? 'newest' : 'youtube';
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
  const maxAgeDays = chosenAge();
  const order = document.getElementById('order').value;
  const hideShorts = document.getElementById('hideShorts').checked;
  const hideShelves = document.getElementById('hideShelves').checked;
  const [shorterThan, longerThan, minViews] = LIMITS.map(limitIn);
  if (shorterThan && longerThan >= shorterThan) {
    showStatus('Not saved: no video is longer than ' + longerThan + ' and shorter than ' + shorterThan + ' minutes.', true);
    return;
  }
  chrome.storage.sync.set({ cardWidth, maxAgeDays, order, hideShorts, hideShelves, shorterThan, longerThan, minViews }, () => {
    showAge(maxAgeDays);
    showStatus('Saved');
  });
});
