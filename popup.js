const DEFAULTS = { cardWidth: 320, maxAgeDays: 0 };

function showHiddenCount(ids) {
  const n = ids.length;
  document.getElementById('hiddenCount').textContent =
    n === 0 ? 'None' : n + (n === 1 ? ' video hidden' : ' videos hidden');
  document.getElementById('unhide').disabled = n === 0;
}

document.addEventListener('DOMContentLoaded', () => {
  chrome.storage.sync.get(DEFAULTS, (s) => {
    document.getElementById('cardWidth').value = s.cardWidth;
    document.getElementById('maxAgeDays').value = s.maxAgeDays;
  });
  chrome.storage.local.get({ hiddenVideos: [] }, (s) => showHiddenCount(s.hiddenVideos));
});

document.getElementById('unhide').addEventListener('click', () => {
  chrome.storage.local.set({ hiddenVideos: [] }, () => showHiddenCount([]));
});

document.getElementById('save').addEventListener('click', () => {
  const cardWidth = parseInt(document.getElementById('cardWidth').value, 10) || DEFAULTS.cardWidth;
  const maxAgeDays = parseInt(document.getElementById('maxAgeDays').value, 10) || 0;
  chrome.storage.sync.set({ cardWidth, maxAgeDays }, () => {
    const status = document.getElementById('status');
    status.textContent = 'Saved';
    setTimeout(() => (status.textContent = ''), 2000);
  });
});
