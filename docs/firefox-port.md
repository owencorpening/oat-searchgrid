# Firefox port

For [#24](https://github.com/owencorpening/oat-searchgrid/issues/24). Researched
2026-12-24 on version 1.3.1; built and tried in Firefox 2026-12-25 on 1.4.0.
Nothing was submitted and no account was made.

## Where it stands: ready to submit

The package is built, passes Mozilla's checks and works in Firefox 162,
including one signed-out search on real YouTube. No code changed, only the
manifest. What's left is Owen's: [the steps](#owens-steps-to-submit).

| Command | What it does |
| :--- | :--- |
| `npm run package:firefox` | Makes the Chrome zip as before, then `dist/search-grid-<version>-firefox.zip` from it with a changed manifest |
| `npm run lint:firefox` | Mozilla's checks, `web-ext` 10.10.0 |
| `npm run test:firefox` | Tries the package in a headless Firefox with a temporary profile, on made-up pages. Needs Firefox; `FIREFOX_PATH` picks another one |
| `npm run test:firefox -- live` | One signed-out search on real YouTube |

`npm test` still covers Chrome only. GitHub Actions makes and lints the Firefox
package but doesn't start Firefox.

## Tried in Firefox 162 (2026-12-25)

**On made-up pages**, with the package really installed: the grid on the
signed-out and signed-in fixtures, all six ages in the age row, Newest first,
past streams, newer than, Hide Shorts, Hide shelves, card width, hiding a video
and a channel, Undo, both remembered after a reload, and unhiding from the
popup. Settings saved in the popup reach the open page without a reload, and so
does turning them all off. Everything passed.

**On real YouTube**, one signed-out search ("soccer"): YouTube sent the page the
extension expects. All 20 videos were `ytd-video-renderer`, and all 20 had an
age, a length and a channel link where the extension looks. The grid had three
columns, with the age row above it and both Hide buttons on every video. "Year"
hid nothing, because no result was that old, so hiding by age was seen only on
the made-up pages.

### Differences from Chrome

- **Removing the extension with YouTube open:** Firefox drops the grid at once,
  Chrome keeps it until a reload. In both, the age row and the Hide buttons stay
  until a reload.
- No other difference was found.

### Not checked

- Signed in, the home page on real YouTube, and scrolling for more results there.
- Firefox 140, the oldest version it allows. Only 162 was run.
- The popup in its small window: it was opened as a page in a tab.
- Whether Firefox Sync carries the settings to another computer.

## What changes in the manifest

| What | Why | State |
| :--- | :--- | :--- |
| A name of 45 characters or fewer | `web-ext lint` rejects the current one (69). "Search Grid & Recency Filter for YouTube™" is 41 and passes. | Done |
| An add-on ID, `browser_specific_settings.gecko.id` | [Required for Manifest V3](https://extensionworkshop.com/documentation/develop/extensions-and-the-add-on-id/). Choose it once: it identifies the add-on from then on. | Done |
| `data_collection_permissions: { "required": ["none"] }` | [Required for new extensions since 2025-11-03](https://extensionworkshop.com/documentation/develop/firefox-builtin-data-consent/). "None" is true here: it collects nothing. | Done |
| `strict_min_version: "140.0"` | The first version with the built-in data consent the line above uses. | Done |
| A second package | `scripts/package-firefox.sh` makes the changes above; the Chrome package keeps its name and manifest. | Done |
| Wording | The listing text mentions Chrome sync; Firefox has its own. See the steps below. | Owen, in the listing |

The added block:

```json
"browser_specific_settings": {
  "gecko": {
    "id": "search-grid@owensappliedthinking.com",
    "strict_min_version": "140.0",
    "data_collection_permissions": { "required": ["none"] }
  }
}
```

The ID has to look like an email address but needn't be one. It can be changed
until the first upload, in `scripts/package-firefox.sh`, and never after.

## APIs

The extension calls only `chrome.storage.sync`, `chrome.storage.local`,
`chrome.storage.onChanged` and, in `background.js`, `chrome.runtime.setUninstallURL`,
`onInstalled` and `onStartup`. The popup also asks the open page a question with
`chrome.tabs.query`, `chrome.tabs.sendMessage` and `chrome.runtime.onMessage`, which
needs no permission (`npm run test:firefox` checks it). Chrome runs that file as a service worker and Firefox as
a background script, so the packaging changes the manifest's `background` entry.
Firefox has all of these calls and accepts
the `chrome.` prefix with callbacks, which is how they're written here.

- **YouTube access:** since Firefox 127, sites listed in `content_scripts` are
  [shown in the install prompt and granted on installation](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/host_permissions).
  People can take that back later, and then the grid stops working.
- **Layout:** `grid.css` relies on `:has()`, which Firefox has had since
  version 121, well under the minimum above.
- **Phones:** leave Firefox for Android out. It gets YouTube's mobile site,
  which this extension doesn't cover.

## Lint

`web-ext` 10.10.0, by `npm run lint:firefox`.

The 1.4.0 Firefox package has **0 errors and 1 warning**
(`KEY_FIREFOX_ANDROID_UNSUPPORTED_BY_MIN_VERSION`): Firefox for Android has the
data consent key only from version 142, and the package says 140.

The one warning doesn't block an upload. It's about a platform this port leaves
out, so the block above does without the Android key.

## Owen's steps to submit

From [Mozilla's guide](https://extensionworkshop.com/documentation/publish/submitting-an-add-on/),
read 2026-12-24:

1. Decide whether to publish, and whether the ID above is the one to keep.
2. Try it signed in: `npm run package:firefox`, then in Firefox open
   `about:debugging#/runtime/this-firefox`, **Load Temporary Add-on**, and pick
   the `-firefox.zip`. Look at a search, the home page and the popup. It goes
   away when Firefox closes.
3. Sign in to the [Developer Hub](https://addons.mozilla.org/developers/) with a
   Mozilla account. Choose **Submit a New Add-on**, then **On this site**.
4. Upload `dist/search-grid-<version>-firefox.zip`. It runs the same checks as
   the lint; expect the one warning.
5. Platforms: desktop Firefox only, not Android.
6. Source code: not needed. Nothing is minified or built.
7. The listing. Take the description from `store/listing.md`, and change "Chrome
   may sync ... if Chrome sync is on" to "Firefox may sync ... if Firefox Sync is
   on". Keep the line saying it isn't made or endorsed by Google or YouTube.
   - Summary (250 characters at most): the manifest's description fits.
   - License: MIT. Privacy policy:
     https://owensappliedthinking.com/tools/search-grid/privacy/. It speaks only of
     Chrome's storage today, so it needs a line about Firefox first (the page is
     made in `oat-tools`, `tools/site/lib/writeSite.js`).
   - Screenshots: new ones, taken in Firefox.
   - Notes for reviewers: "No account needed. Search for anything on
     youtube.com."

It's published after the automatic checks, and Mozilla may review it by hand
later. Each release after that means one more upload.

[The rules](https://extensionworkshop.com/documentation/publish/add-on-policies/)
that matter here, all met today: it does only what it says, loads no remote
code, is readable as shipped, and sends no data.
