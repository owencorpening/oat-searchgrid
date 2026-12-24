const DEFAULTS = { cardWidth: 320, maxAgeDays: 0 }; // maxAgeDays: the Hour preset is 1/24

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

function showHiddenCount(ids) {
  const n = ids.length;
  document.getElementById('hiddenCount').textContent =
    n === 0 ? 'None' : n + (n === 1 ? ' video hidden' : ' videos hidden');
  document.getElementById('unhide').disabled = n === 0;
}

document.addEventListener('DOMContentLoaded', () => {
  chrome.storage.sync.get(DEFAULTS, (s) => {
    document.getElementById('cardWidth').value = s.cardWidth;
    showAge(s.maxAgeDays);
  });
  chrome.storage.local.get({ hiddenVideos: [] }, (s) => showHiddenCount(s.hiddenVideos));
});

document.getElementById('unhide').addEventListener('click', () => {
  chrome.storage.local.set({ hiddenVideos: [] }, () => showHiddenCount([]));
});

document.getElementById('save').addEventListener('click', () => {
  const cardWidth = parseInt(document.getElementById('cardWidth').value, 10) || DEFAULTS.cardWidth;
  const maxAgeDays = chosenAge();
  chrome.storage.sync.set({ cardWidth, maxAgeDays }, () => {
    showAge(maxAgeDays);
    const status = document.getElementById('status');
    status.textContent = 'Saved';
    setTimeout(() => (status.textContent = ''), 2000);
  });
});
