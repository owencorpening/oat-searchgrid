# Partner Center privacy answers: Search Grid

For the **Privacy** page in Partner Center
([Microsoft's description, step 6](https://learn.microsoft.com/en-us/microsoft-edge/extensions/publish/publish-extension)).
The answers match the code on `main` on 2026-12-31. **OWEN** marks what only you
can decide or certify.

## Single purpose description

```
Changes how YouTube shows lists of videos: a grid layout for search results, an optional newest-first or most-viewed order, and optional filters that hide videos by age, length or view count, videos already watched, past live streams, Shorts, suggestion shelves, and videos or channels the user chose to hide.
```

## Permission justification

Expect a box for `storage`. The page doesn't say whether the site access gets
its own box, so there is an answer for that too.

### storage

```
Saves the user's settings (card width, maximum and minimum video age, whether to hide past streams, whether to hide watched videos and past what percentage, length and view limits, order, and whether to hide Shorts and suggestion shelves) so they persist between visits, and the lists of videos and channels the user hid with the Hide buttons, kept in this browser only.
```

In the code: settings are in `chrome.storage.sync`, the two hide lists in
`chrome.storage.local`, both in `content.js` and `popup.js`. `popup.js` also
keeps there whether **More** was left open.

### https://www.youtube.com/*

```
The extension's only job is to change the layout of YouTube pages. Its content script runs only on www.youtube.com, reads the date, length, view count, watched bar and links shown on each result, and hides cards outside the user's settings or sorts them by date or view count. Nothing is read from or sent to anywhere else.
```

In the code: `content_scripts` in `manifest.json` names this one site.

## Are you using remote code?

**No, I am not using remote code.** Every script is in the zip, and none makes a
network request. `npm run test:edge` checks that.

## Data usage: what user data do you plan to collect?

**OWEN: your call, because it is your public statement.** Suggested: **tick
none**, the same as in the Chrome Web Store.

- Nothing the extension reads or keeps reaches you or any server of yours, and it
  makes no requests. When someone removes it, the browser opens the goodbye page on
  your site (`background.js`). That is an ordinary page visit, counted by
  GoatCounter like any other, and its address carries nothing from the extension.
- It does read video cards on YouTube, in the page, to decide what to hide.
- It keeps the settings, and the IDs of videos and channels the user chose to
  hide. The hide lists stay on the computer. The settings use the browser's own
  sync storage.
- The page doesn't say whether data that only stays in the browser counts as
  collected. If the form's own help says it does, tick **Website content**.

## Certifications

**OWEN: you certify these.** Microsoft asks for all three, and the code supports
them.

- I do not sell or transfer user data to third parties, outside of the approved use cases
- I do not use or transfer user data for purposes that are unrelated to my item's single purpose
- I do not use or transfer user data to determine creditworthiness or for lending purposes

The wording is from the Sectionmark submission notes; the form may differ
slightly.

## Privacy policy URL

```
https://owensappliedthinking.com/tools/search-grid/privacy/
```

**Change the page first.** It opens, but two things don't fit:

1. [Policy 1.5.2](https://learn.microsoft.com/en-us/legal/microsoft-edge/extensions/developer-policies)
   says a privacy policy "should primarily refer to the Microsoft Edge browser
   and not other browsers". The page explains sync only as Chrome's, through a
   Google account.
2. It covers 1.4.0. Hide watched videos came after that, and it adds two settings
   and reads the red bar on the thumbnail.

Suggested wording for the sync part, which fits every store:

> They are saved with your browser's own settings storage. If you have turned on
> sync in your browser, it may copy them to your other computers through the
> account you use there: a Microsoft account in Microsoft Edge, a Google account
> in Chrome.

The page is made in `oat-tools`, `tools/site/lib/writeSite.js`.
