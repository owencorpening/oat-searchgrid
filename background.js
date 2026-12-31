// The only job here: when Search Grid is removed, the browser opens a page that
// asks why. The address is the same for everyone and says nothing about them.
// Set at install, at each update and at each browser start.
const askWhy = () => chrome.runtime.setUninstallURL('https://owensappliedthinking.com/tools/search-grid/goodbye/');
chrome.runtime.onInstalled.addListener(askWhy);
chrome.runtime.onStartup.addListener(askWhy);
