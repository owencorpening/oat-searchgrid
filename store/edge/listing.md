# Edge Add-ons listing: Search Grid

Text to paste into Partner Center. The limits are from Microsoft's
[Publish a Microsoft Edge extension](https://learn.microsoft.com/en-us/microsoft-edge/extensions/publish/publish-extension),
steps 5 and 7, updated 2026-11-23 and read 2026-12-25.

| Field | Rule | Ours |
| :--- | :--- | :--- |
| Extension name | Read-only, from the manifest. No limit given | 69 characters |
| Short description | Read-only, from the manifest. No limit given | 114 characters |
| Description | Required, 250 to 10,000 characters | about 4,500 characters |
| Extension logo | Required, square, 300 × 300 recommended, at least 128 × 128 | 300 × 300 |
| Small promotional tile | Optional, 440 × 280 | 440 × 280 |
| Large promotional tile | Optional, 1400 × 560 | 1400 × 560 |
| Screenshots | Optional, at most 6, each 640 × 480 or 1280 × 800 | None yet |
| YouTube video | Optional | None |
| Search terms | Optional, at most 7, each 30 characters, 21 words in all | 7 terms, 18 words |

`npm run test:edge` checks all of this against the files.

## Extension name

From the package:

```
Search Grid & Recency Filter for YouTube™: Grid View, Hide Old Videos
```

## Short description

From the package:

```
Turns YouTube™ search results into a grid you can size, and can hide old videos by upload date. Free, no tracking.
```

## Description

The same text as `store/listing.md`, except that the sync line names Edge.
[Microsoft's policy 1.1.2](https://learn.microsoft.com/en-us/legal/microsoft-edge/extensions/developer-policies)
says a listing must not name other browsers. When the Chrome text changes, run
`npm run test:edge -- --write` to copy it here.

It describes the code on `main`, which can be ahead of the last release. Paste
it together with a zip made by `bin/release` from the same code.

```
Search results on YouTube come as one long list, a few videos per screen. Search Grid lays them out as a grid you can size, so a wide monitor shows a full row of videos instead of one.

It can also hide old videos. Click Hour, Day, Week, Month or Year above the results and anything uploaded longer ago disappears from search results and the home page. That helps with news, game updates, software tutorials, or any search where last year's video is the wrong answer.

What it does
• Grid view for YouTube search results. Pick a card width; the number of columns follows your window, so big monitors fill up instead of leaving empty space.
• Titles and chapter rows stay inside their card, even with narrow cards.
• Recency filter by upload date. One click above the results: Any, Hour, Day, Week, Month or Year. Or set any number of days in the popup. Off until you turn it on.
• Hide newer videos too, or set a range such as 1 week to 1 year old. In the popup. Off until you turn it on.
• Hide past live streams. One checkbox in the popup, off until you turn it on.
• Hide videos you've already watched, past a percentage you choose. It goes by the red bar on the thumbnail. Off until you turn it on.
• Filter by length and views. Keep only videos longer or shorter than you choose, or with at least so many views. Off until you turn it on.
• Newest first. Sort the search results loaded so far by upload date, with new results sorted in as you scroll. Off until you turn it on.
• Most viewed. Or sort those results by view count, highest first. Off until you turn it on.
• Hide Shorts, and hide suggestion rows such as "People also watched", in search results. Two checkboxes, both off until you turn them on.
• See how many videos were hidden, and show them again with one click.
• Works signed in or signed out, and keeps working as more results load while you scroll.
• Works on top of YouTube's own filters. Use YouTube's Filter button as usual; the recency filter then hides anything older than your limit from what's left.
• Hide button on every video. Hide a video you don't want to see again, which YouTube's search results don't let you do.
• Hide channel, next to it, removes everything from a channel at once, with Undo. The popup lists your hidden channels so you can bring any of them back. Your hide lists stay on this computer.

How to use it
Pick an age in the row above the search results; it applies at once. For the card width, newer than, past streams, watched videos, length, views, order, Shorts and shelves, or a custom number of days, click the toolbar icon, make your change and press Save. No reload needed.

Privacy
It collects nothing and sends nothing anywhere. Its only permission is to save its own data: its settings, which Microsoft Edge may sync to your other computers if its sync is on, and the lists of videos and channels you hid, which stay on this computer. If you remove it, your browser opens a page on my website that asks why. Answering is optional, and the page's address says nothing about you.

Limits
The recency filter works on the results YouTube has loaded; it doesn't fetch extra ones. It reads YouTube's date text ("3 days ago"), so it works when YouTube is in English, Spanish, Portuguese, French, German, Italian, Dutch, Romanian, Polish, Ukrainian, Russian, Turkish, Arabic, Hindi, Bengali, Chinese (Simplified or Traditional), Japanese, Korean, Thai, Vietnamese, Indonesian, Malay or Filipino. Ages come from YouTube's rounded text, such as "5y ago" or "3 weeks ago", so the filter and the edges of a range are approximate: "1 year ago" can be almost two years. Hide past streams goes by YouTube's "Streamed" label, so premieres stay. Newest first sorts the results loaded so far by those same rounded ages, so videos that both say "3 days ago" stay in YouTube's order, and items with no date come after the dated videos. Most viewed does the same with YouTube's rounded view counts. Only what you see changes: the Tab key and screen readers keep YouTube's order. Past live streams and premieres are filtered by their date too. Only streams that are live now and items with no date, such as upcoming videos and Shorts shelves, are always shown. The length and views filters use what each card shows, with YouTube's rounded view counts, and leave a video alone if it shows neither. Hide watched videos needs the red bar YouTube puts on a thumbnail, so it does nothing for a video without one, such as when you're signed out or watch history is paused.

Free and open source (MIT): https://github.com/owencorpening/oat-searchgrid
Support: https://owensappliedthinking.com/tools/search-grid/

YouTube is a trademark of Google LLC. This extension is not made, endorsed, or sponsored by Google or YouTube.
```

## Category

**Productivity**, or **Search tools** if the list has it. The page doesn't name
the choices and the list shows only after you sign in.

## Search terms

One per box:

```
YouTube grid view
YouTube search filter
hide old videos
hide watched videos
hide Shorts
hide channel
upload date
```

## Links

| Field | Value |
| :--- | :--- |
| Website (optional) | Leave empty for now. The product page, https://owensappliedthinking.com/tools/search-grid/, says "Free Chrome extension" and "Add to Chrome", and still describes version 1.3.1 |
| Support contact (optional) | https://github.com/owencorpening/oat-searchgrid/issues |
| Privacy policy | https://owensappliedthinking.com/tools/search-grid/privacy/ ([needs a change first](privacy-answers.md#privacy-policy-url)) |

## Images

| What | File | State |
| :--- | :--- | :--- |
| Logo, 300 × 300 | `store/edge/logo-300.png` | Made for this. It is the toolbar icon redrawn as a vector (`logo.svg`), without its soft shadow |
| Small tile, 440 × 280 | `store/promo-440x280.png` | The Chrome one fits as it is |
| Large tile, 1400 × 560 | `brand/exports/cws-marquee-1400x560.png` | The Chrome one fits as it is |
| Screenshots, 1280 × 800 | None in this repo | **Owen**, optional. The five shots in `store/listing.md` are the right size for both stores. Take them in Edge, or crop to the page so no other browser shows |

The logo matches the toolbar icon. The two tiles carry the brand's other
drawing of it, with a lighter face, as they do in the Chrome Web Store.
