# Chrome Web Store listing

Copy these into the developer dashboard. Keep them in sync with
`manifest.json` when either changes.

## Store listing tab

**Name** (from the manifest, can't be edited in the dashboard)
Search Grid & Recency Filter for YouTube™: Grid View, Hide Old Videos

**Summary** (from the manifest `description`, max 132 characters)
Turns YouTube™ search results into a grid you can size, and can hide old videos by upload date. Free, no tracking.

**Description**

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
It collects nothing and sends nothing anywhere. Its only permission is to save its own data: its settings, which Chrome may sync to your other computers if Chrome sync is on, and the lists of videos and channels you hid, which stay on this computer. If you remove it, your browser opens a page on my website that asks why. Answering is optional, and the page's address says nothing about you.

Limits
The recency filter works on the results YouTube has loaded; it doesn't fetch extra ones. It reads YouTube's date text ("3 days ago"), so it works when YouTube is in English, Spanish, Portuguese, French, German, Italian, Dutch, Romanian, Polish, Ukrainian, Russian, Turkish, Arabic, Hindi, Bengali, Chinese (Simplified or Traditional), Japanese, Korean, Thai, Vietnamese, Indonesian, Malay or Filipino. Ages come from YouTube's rounded text, such as "5y ago" or "3 weeks ago", so the filter and the edges of a range are approximate: "1 year ago" can be almost two years. Hide past streams goes by YouTube's "Streamed" label, so premieres stay. Newest first sorts the results loaded so far by those same rounded ages, so videos that both say "3 days ago" stay in YouTube's order, and items with no date come after the dated videos. Most viewed does the same with YouTube's rounded view counts. Only what you see changes: the Tab key and screen readers keep YouTube's order. Past live streams and premieres are filtered by their date too. Only streams that are live now and items with no date, such as upcoming videos and Shorts shelves, are always shown. The length and views filters use what each card shows, with YouTube's rounded view counts, and leave a video alone if it shows neither. Hide watched videos needs the red bar YouTube puts on a thumbnail, so it does nothing for a video without one, such as when you're signed out or watch history is paused.

Free and open source (MIT): https://github.com/owencorpening/oat-searchgrid
Support: https://owensappliedthinking.com/tools/search-grid/

YouTube is a trademark of Google LLC. This extension is not made, endorsed, or sponsored by Google or YouTube.

**Category:** Tools (or the closest match in the dashboard list)

**Language:** English

## Graphics

- Store icon 128×128: `icons/icon128.png`
- Small promo tile 440×280: `store/promo-440x280.png`
- Screenshots, 1280×800: take these yourself on real YouTube (see
  "Screenshots" below). At least one is required; up to five.

### Screenshots

Each 1280×800, taken in a real 1280-wide Chrome window, with one short
caption in large type along the top.

1. The grid: a search like "guitar lesson", card width about 260, 4-5
   columns. Caption: "YouTube search results as a grid"
2. The popup open over that grid. Caption: "Set the card width, or a
   custom number of days"
3. Recency filter: a fast-moving search (game patch or news) with "Week"
   picked in the age row and "N hidden" showing, every card showing days,
   not years. Caption: "Hide older videos with one click"
4. Card width about 220, many columns. Caption: "Smaller cards, more
   columns"
5. Home page with a 30-day filter. Caption: "Works on the home page too"

## Privacy practices tab

**Single purpose**
Changes how YouTube shows lists of videos: a grid layout for search results, an optional newest-first or most-viewed order, and optional filters that hide videos by age, length or view count, videos already watched, past live streams, Shorts, suggestion shelves, and videos or channels the user chose to hide.

**Permission justification: storage**
Saves the user's settings (card width, maximum and minimum video age, whether to hide past streams, whether to hide watched videos and past what percentage, length and view limits, order, and whether to hide Shorts and suggestion shelves) so they persist between visits, and the lists of videos and channels the user hid with the Hide buttons, kept in this browser only.

**Host permission justification: https://www.youtube.com/***
The extension's only job is to change the layout of YouTube pages. Its content script runs only on youtube.com, reads the date, length, view count, watched bar and links shown on each result, and hides cards outside the user's settings or sorts them by date or view count. Nothing is read from or sent to anywhere else.

**Remote code:** No, I am not using remote code.

**Data usage:** tick none of the data types. Then certify all three:
does not sell or transfer user data to third parties, does not use it
for unrelated purposes, does not use it for creditworthiness or lending.

**Privacy policy URL**
https://owensappliedthinking.com/tools/search-grid/privacy/

## Distribution tab

Free. Visibility: Public. Regions: all.

## Support

**Support URL / homepage:** https://owensappliedthinking.com/tools/search-grid/
