# Firefox port: what it would take

Research for [#24](https://github.com/owencorpening/oat-searchgrid/issues/24),
2026-12-24, on version 1.3.1. Nothing was submitted and no account was made.

## Recommendation: go

It's a small job. The code needs no changes that I could find; the manifest
needs a shorter name and one extra block. **About half a day of work**, plus
Owen's time for the listing. The condition: try it on real YouTube in Firefox
before submitting, because that hasn't been done yet.

## What has to change

| What | Why | Size |
| :--- | :--- | :--- |
| A name of 45 characters or fewer | `web-ext lint` rejects the current one (69). "Search Grid & Recency Filter for YouTube™" is 41 and passes. | Tiny |
| An add-on ID, `browser_specific_settings.gecko.id` | [Required for Manifest V3](https://extensionworkshop.com/documentation/develop/extensions-and-the-add-on-id/). Choose it once: it identifies the add-on from then on. | Tiny |
| `data_collection_permissions: { "required": ["none"] }` | [Required for new extensions since 2025-11-03](https://extensionworkshop.com/documentation/develop/firefox-builtin-data-consent/). "None" is true here: it collects nothing. | Tiny |
| `strict_min_version: "140.0"` | The first version with the built-in data consent the line above uses. | Tiny |
| A second package | The Chrome name can stay as it is, so `scripts/package.sh` would write a Firefox zip with its own manifest changes. | 1 hour |
| Wording | The listing and privacy text mention Chrome sync; Firefox has its own. | 30 min |

The block to add:

```json
"browser_specific_settings": {
  "gecko": {
    "id": "search-grid@owensappliedthinking.com",
    "strict_min_version": "140.0",
    "data_collection_permissions": { "required": ["none"] }
  }
}
```

The ID is a suggestion. It has to look like an email address but needn't be one.

## APIs

The extension calls only `chrome.storage.sync`, `chrome.storage.local` and
`chrome.storage.onChanged`. It has no background script, which is where Chrome
and Firefox differ most in Manifest V3. Firefox has all three calls and accepts
the `chrome.` prefix with callbacks, which is how they're written here.

- **YouTube access:** since Firefox 127, sites listed in `content_scripts` are
  [shown in the install prompt and granted on installation](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/host_permissions).
  People can take that back later, and then the grid stops working.
- **Layout:** `grid.css` relies on `:has()`, which Firefox has had since
  version 121, well under the minimum above.
- **Phones:** leave Firefox for Android out. It gets YouTube's mobile site,
  which this extension doesn't cover.

## Lint

`web-ext` 10.10.0, run on copies in a temporary folder:

| Build | Errors | Warnings |
| :--- | :--- | :--- |
| 1.3.1 as it is | 2 (name too long, no add-on ID) | 5 (no data collection key; 4 about `storage.sync` with no ID) |
| With the changes above | 0 | 1 (Firefox for Android has the data consent key only from 142) |
| The same, plus `"gecko_android": { "strict_min_version": "142.0" }` | 0 | 0 |

The one warning doesn't block an upload. It's about a platform this port leaves
out, so the block above does without the Android key.

## Listing on addons.mozilla.org

The steps, from [Mozilla's guide](https://extensionworkshop.com/documentation/publish/submitting-an-add-on/):

1. Sign in with a Mozilla account (Owen).
2. In the Developer Hub choose **Submit a New Add-on**, then **On this site**.
3. Upload the zip. It runs the same checks as the lint above.
4. Pick the platforms: desktop Firefox only.
5. Say whether source code is needed. It isn't: nothing is minified or built.
6. Fill in name, summary (250 characters at most), description, categories,
   license (MIT), support details and privacy policy. Notes for reviewers can
   say: no account needed, search for anything on youtube.com.

It's published after the automatic checks, and Mozilla may review it by hand
later.

[The rules](https://extensionworkshop.com/documentation/publish/add-on-policies/)
that matter here, all met today: it does only what it says, loads no remote
code, is readable as shipped, and sends no data. The listing should keep the
line saying it isn't made or endorsed by Google or YouTube.

## Effort

| Part | Who | Time |
| :--- | :--- | :--- |
| Firefox manifest and packaging, with a test | Code | 1–2 hours |
| Try it on YouTube: search, home page, popup, hide button, signed in and out | Owen | 30 min |
| Fix what that turns up | Code | 0–2 hours |
| Account, listing, new screenshots in Firefox | Owen | 1 hour |

After that, each release means one more upload.

## Not checked

- **It hasn't been run in Firefox.** The computer was too low on memory to open
  another browser safely. The API and CSS points come from Mozilla's
  documentation, the lint and reading the code. The test suite only drives
  Chrome.
- Whether YouTube sends Firefox the same page structure. The grid and the date
  filter both depend on it, so this is the main risk.
- How many people would install it. Mozilla's store is smaller than Chrome's;
  the case for the port is that it costs little.
