<picture>
  <source media="(prefers-color-scheme: dark)" srcset="brand/banner/search-grid-readme-1280x320-dark.png">
  <img src="brand/banner/search-grid-readme-1280x320.png" alt="Search Grid: YouTube™ search results in a grid you can size, with old videos hidden." width="100%">
</picture>

# Search Grid & Recency Filter for YouTube™

[![Chrome Web Store](https://img.shields.io/chrome-web-store/v/ljghjhddjnnnjmaakpimcbidjckddgdf)](https://chromewebstore.google.com/detail/search-grid-recency-filte/ljghjhddjnnnjmaakpimcbidjckddgdf) [![license](https://img.shields.io/github/license/owencorpening/oat-searchgrid)](LICENSE) [![status](https://img.shields.io/badge/status-stable-green)](https://github.com/owencorpening/oat-searchgrid)

If Search Grid is useful to you, you can [buy me a coffee](https://buymeacoffee.com/owencorpening).

A free Chrome extension for YouTube:

- **Grid view for search results.** Shows search results as a grid of
  cards instead of one long list. You choose how wide each card is, so you
  choose how many columns you get.
- **Recency filter.** A row above the search results has Any, Hour, Day,
  Week, Month and Year. One click hides anything older, on search results
  and on the home page. The row says how many are hidden and can show them
  again. Any other number of days can be set in the popup. Off by default.
- **Newer than, or a range.** The popup can also hide videos newer than an
  age. With both limits set you get a range, and the row says it in words, such
  as "1 week to 1 year old". Off by default.
- **Hide past streams.** A checkbox in the popup hides finished live streams,
  on search results and the home page. Off by default.
- **Hide watched videos.** A checkbox in the popup hides videos you've
  watched past a percentage, 90 unless you change it, on search results and
  the home page. Off by default.
- **Newest first.** Set **Order** in the popup to sort the search results
  loaded so far by the age YouTube shows. More results are sorted in as they
  load. Off by default, which keeps YouTube's own order.
- **Most viewed.** The other choice in **Order**: sorts the loaded search
  results by the view count YouTube shows, highest first.
- **Length and views.** In the popup, keep only videos longer or shorter than
  a number of minutes, or with at least so many views, on search results and
  the home page. The row counts those too, and can show them. Off by default.
- **Hide Shorts, or suggestion shelves.** Two checkboxes in the popup remove
  Shorts and rows such as "People also watched" from search results, so the
  grid isn't broken up. Both are off by default.
- **Hide a video.** Hover a video's title area and click **Hide** to drop
  it from search results and the home page. The popup shows how many are
  hidden and has **Unhide all videos**.
- **Hide a channel.** **Hide channel**, next to **Hide**, drops everything
  from that channel: its videos, its playlists and its own card in search
  results. **Undo** shows for 10 seconds, and the popup lists your hidden
  channels with an **Unhide** button each. Both hide lists stay on this
  computer; they aren't synced.
- **Works on top of YouTube's own filters.** Use YouTube's Filter button
  as usual; the recency filter then hides anything older than your limit
  from what's left.

The card width, the age limit, length and views, the order and the checkboxes are all in the toolbar popup, where they
apply as soon as you press **Save**. The row and the popup share one age
limit. If you click an age in the row that is shorter than your "newer than"
limit, nothing could match, so that limit is turned off and the row says so.

The popup opens with four settings: older than, card width, order and Hide Shorts.
**More** opens the rest, the videos and channels you hid, and the feedback link. It
stays open or closed as you left it, and says how many of its settings are on, such
as "2 on".

The popup groups the settings by where they work: search results only, or
search, home and channel pages. **The filters work on channel pages too**, on a
channel's Videos and Live tabs and its own search. When they hide videos there, the
same row appears above the videos, with how many are hidden and **Show**. With
nothing hidden there is no row. If every video loaded so far is hidden, the row says so.

**[Install from the Chrome Web Store](https://chromewebstore.google.com/detail/search-grid-recency-filte/ljghjhddjnnnjmaakpimcbidjckddgdf)**

- Support and questions: <https://owensappliedthinking.com/tools/search-grid/>
- Privacy policy: <https://owensappliedthinking.com/tools/search-grid/privacy/>

**Keyboard, screen readers and contrast.** `npm test` checks, on made-up pages in Chrome,
that Tab reaches every control in the popup and on the page, that each shows the focus and
has a name and state, that hiding something doesn't lose your place, that the number of
hidden videos is announced once, and that text contrast is at least 4.5:1 in YouTube's light
and dark themes. It hasn't been tried with a real screen reader, or by keyboard on live YouTube.

**Privacy in one line:** it collects nothing, sends nothing anywhere, and
asks only for permission to save its own settings and the lists of
videos and channels you hid, in your browser.

**Limits:** the recency filter works on the results YouTube has loaded. It
doesn't fetch extra ones, so a short limit such as Hour can leave few or
no videos until you scroll or change YouTube's own filters. It reads
YouTube's date text ("3d ago", "hace 2 semanas"), so the age limit, Newest
first and Most viewed only work with YouTube in one of these languages: English
(US, British or Indian), Spanish, Portuguese, French, German, Italian, Dutch,
Romanian, Polish, Ukrainian, Russian, Turkish, Arabic, Hindi, Bengali, Chinese
(Simplified or Traditional), Japanese, Korean, Thai, Vietnamese, Indonesian,
Malay or Filipino. In any other language they leave every video alone. Search
Grid's own buttons and popup are in English. Ages come from YouTube's rounded text, such
as "5y ago" or "3 weeks ago", so the filter is approximate: "1 hour ago"
can be almost two hours, and Month counts as 30 days. Past live streams
and premieres ("Streamed 4y ago") are filtered like any other video; outside
English that covers streams, but not a premiere YouTube labels as one. Only
streams that are live now and items with no date, such as upcoming videos
and Shorts shelves, are always shown.

Those rounded ages make the edges of a range approximate too. "1y ago" covers
almost two years and counts as 365 days, so a range up to 1 year includes a
video from 23 months ago, and "newer than 400 days" hides it. The popup won't
save a range that no YouTube age can fall in, such as 100 to 110 days.

**Hide past streams** goes by YouTube's label ("Streamed 4y ago"), in the same
twenty-three languages. Premieres stay: they are uploaded videos, not streams. Streams
that are live now or upcoming stay as well, and so does a finished stream if
YouTube shows its age without that label.

**Hide watched videos** goes by the red bar YouTube draws on a thumbnail. If
you're signed out, or your watch history is off or paused, there may be no bar
to read, and a video without one always stays. It counts what the bar shows:
a video watched elsewhere without your account isn't marked.

Length and views are read from the badge and the text on each card. A video
that shows neither, a live or upcoming one, a playlist or a Short is left alone.
Views are YouTube's rounded numbers ("1.2K"). Lengths work in any language;
views in the same twenty-three as ages. All were checked on YouTube, signed out,
from tens to billions: [docs/views-by-language.md](docs/views-by-language.md).

Newest first has limits too. It sorts what YouTube has loaded, not every
video that matches, and by those same rounded ages: videos that all say "3d
ago" stay in YouTube's order. Anything without a date (live now, channels,
playlists, shelves, ads) goes after the dated videos. When more results load,
newer ones go in above that group, so you may need to scroll back up to see
them; the card you're looking at stays where it is. Only what you see changes:
the Tab key and screen readers still follow YouTube's order.

Most viewed works the same way, with the same limits. It sorts the results
loaded so far, not every video that matches, and goes by YouTube's rounded
counts: two videos that both say "1.2M views" stay in YouTube's order. "No
views" comes last of the videos with a count. Anything without a count (live
now, channels, playlists, shelves, ads, and members-only videos that show none)
goes after those. Sorting by rating isn't possible: YouTube doesn't show ratings
on the cards.

**Hide Shorts** and **Hide suggestion shelves** only affect search results, not the home page or channel pages. **Hide
Shorts** goes by links: an item whose video links are all Shorts is hidden, so
a normal video with "shorts" in its title stays. With it on, YouTube's own
Shorts filter shows nothing. **Hide suggestion shelves** hides every other row
YouTube adds among the results, whatever its title, so a row such as a
channel's latest videos goes too. Ads are not touched.

**Hide channel** goes by the link on the card, not the name, so another
channel with the same name stays. YouTube links a channel by its @handle or
by its channel ID. A channel hidden by one isn't recognised on a card that
only gives the other, and one that changes its handle comes back until you
hide it again. A video by several channels goes if any channel it links to is
hidden, and its button hides the first. YouTube may link only the channel
that uploaded it and just name the others. Videos inside a shelf go one by
one; the shelf goes once it's empty. Ads and cards without a channel link
have no button.

## Alternatives

- To narrow one search, YouTube's own Filter button on the results page needs nothing installed.
- For more search filters and sorting, such as view count or rating, the "YouTube Last Hour, Upload Date, View Count & Rating Filter" extension adds them.
- To browse one channel's videos as a grid within a date range, ChannelSort does that with your own YouTube API key.

See [docs/competitors.md](docs/competitors.md) for a sourced comparison.

## Developer install

1. Open `chrome://extensions`.
2. Enable **Developer mode** (top-right toggle).
3. Click **Load unpacked** and select this repo's folder.
4. Visit any YouTube search results page — the grid applies immediately.

There's no build step. `manifest.json`, `background.js`, `content.js`, `grid.css`,
`popup.html`, `popup.js`, and `icons/` are the whole extension. The icons
are pre-generated static PNGs (a red 2×2 grid, at 16/32/48/128px) — no
image tooling is a dependency of this repo, so they're committed as-is
rather than built from source on install.

## Settings

Click the extension icon to open the popup. The settings marked * are under **More**:

| Setting | What it does | Where it works | Default |
| --- | --- | --- | --- |
| Card min width (px) | Lower values pack more columns per row (grid uses `auto-fill`, so column count adapts to window width automatically). | Search results only | `320` |
| Order | YouTube's order, Newest first or Most viewed. Sorts the search results loaded so far, by YouTube's rounded ages or view counts. The Tab key and screen readers keep YouTube's order. | Search results only | YouTube's order |
| Hide Shorts | Removes Shorts shelves and single Shorts. | Search results only | Off |
| Hide suggestion shelves * | Removes rows such as "People also watched". | Search results only | Off |
| Hide videos older than | Any, Hour, Day, Week, Month (30 days), Year (365 days), or Custom with a number of days. The same setting as the row above search results, where one click applies it with no Save. Past streams and premieres ("Streamed 4y ago") count too. Only streams live now and undated items (e.g. upcoming videos, homepage shorts-shelf cards) are always shown. | Search, home and channel pages | Any (off) |
| Hide videos newer than * | The same choices. With the one above it makes a range. | Search, home and channel pages | Off |
| Hide past streams * | Hides finished live streams. Live, upcoming and premiered videos stay. | Search, home and channel pages | Off |
| Hide watched videos * | Hides videos whose red bar shows at least this much watched. Videos with no bar stay, which can be all of them when you're signed out or watch history is paused. | Search, home and channel pages | Off; 90% when on |
| Longer than, Shorter than (min) * | Hides videos that are not longer, or not shorter, than this many minutes. `4.5` works. Videos with no length on the card stay. | Search, home and channel pages | Empty (off) |
| At least this many views * | Hides videos with fewer views. Videos with no view count on the card stay. | Search, home and channel pages | Empty (off) |

Videos and channels you hid with the buttons are gone from search, home and channel pages.
`npm test` changes every setting on each kind of page and fails if the popup's
heading above it says something else.

Changes take effect immediately after **Save** — the content script
listens for `chrome.storage.onChanged` and re-applies the settings live,
no tab reload needed.

## How it works

- **Grid view.** Overrides `youtube.com/results` layout with a CSS grid
  (`repeat(auto-fill, minmax(cardWidth, 1fr))`), stacking each result's
  thumbnail over its text like the YouTube homepage grid instead of the
  default side-by-side list rows. Search-results-only — the homepage
  already uses a grid layout natively.
- **Recency filter.** Parses YouTube's relative-time text ("3 days ago",
  "1h ago", "Streamed 3y ago", etc.) on each video card and hides anything older
  than the chosen limit. Runs on both search results
  (`ytd-video-renderer` / `span.inline-metadata-item`, the legacy
  metadata markup) and the homepage (`ytd-rich-item-renderer` /
  `span.ytContentMetadataViewModelMetadataText`, YouTube's newer "lockup"
  component — confirmed live against the real homepage DOM, 2026-08-25).
  A `MutationObserver` re-applies the filter as more cards load in on
  scroll, on both pages. Ages are compared in minutes. The setting is
  stored in days as `maxAgeDays`, where `0` means off and the Hour preset
  is 1/24, so settings saved by earlier versions still work.
  The page's `lang` attribute picks which language's words to read, and a
  language or text that isn't listed is left alone. The words, and where each
  was seen: [docs/ages-by-language.md](docs/ages-by-language.md), and for views
  [docs/views-by-language.md](docs/views-by-language.md).
- **Length and views.** `lengthOf` reads the time badge on the thumbnail and
  `viewsOf` the view count next to the age; comments there say where each was
  seen. A bare number counts as views only right before the age, so a channel
  called "1975" isn't misread. Something unreadable is never hidden.
- **Newest first and Most viewed.** `content.js` ranks the ages or view counts
  on the page and sets each video's CSS `order` to its place, so equal ones keep
  YouTube's order and a count in the billions stays far below the limit on
  `order`. `grid.css` puts items without one after them and the "load more" row
  last. YouTube's elements are never moved, so turning it off gives
  back its order exactly. All results sort together where the sections share
  one grid; in the per-section fallback each section is sorted on its own.
  A shelf, ad or playlist never counts as a video, even with one inside.
- **Hide Shorts and suggestion shelves.** `content.js` puts a class on the page
  root for each setting, and rules in `grid.css` do the hiding. They look at an
  item's links (`/shorts/` or `/watch`), not its title, so they work in any
  language. Items they hide aren't counted in the age row's "N hidden".
- **Age row.** `content.js` puts one row element just above the results
  list and moves it back into place after in-app navigation, so there is
  never a second one. The count covers results hidden for their age, length
  or views, each once, not videos or channels hidden with the **Hide** buttons. **Show** lasts for the current
  search or channel tab, or until the limit changes. On a channel's Videos tab, Live
  tab and search (told apart by the address) the row is there only while
  something is hidden or shown again. If no video is left it says why, and how many
  the **Hide** buttons took.

- **Hide channel.** `content.js` puts a class on each hidden channel's cards,
  apart from the inline styles the filters use, and `grid.css` hides them. The
  Undo message sits outside `<body>`, where the `MutationObserver` doesn't look.

Settings are stored via `chrome.storage.sync` and applied by a content
script. Hidden video IDs, and hidden channels with their names, are kept in
`chrome.storage.local`, not sync, because sync caps each item at 8 KB and a
long hide list could pass that.
There's no options page and no permissions beyond `storage`. The background
service worker, `background.js`, does one thing: it tells the browser which page
to open when Search Grid is removed (`chrome.runtime.setUninstallURL`).

YouTube is a single-page app: navigating to a search results page via
YouTube's own search box is a client-side route change
(`history.pushState`), not a real browser navigation, and content scripts
only ever inject on real navigations. `content.js` listens for YouTube's
own `yt-navigate-finish` event (fired on `document` after every internal
route change) and re-applies the settings — without it, the extension
would only ever work on the very first full page load of a session and
silently stop working on every subsequent in-app search until a manual
reload.

That fix only helps once the script has loaded at all, though — and the
manifest's `matches` pattern covers all of `youtube.com`, not just
`/results*`, specifically so it does. If it were scoped to `/results*`
only, starting a session anywhere else on YouTube (the home page, a watch
page) and then searching in-app would never inject the script in the
first place, since content scripts only evaluate `matches` against real
navigations — no amount of in-page-navigation handling helps if the
script never ran to begin with. `grid.css`'s selectors (`ytd-search
#contents...`) are specific enough to search-results markup that the grid
itself has no effect on other YouTube pages (confirmed live: zero matches
on the home page and a watch page). The recency filter's selectors are
deliberately broader, since it's meant to apply on the homepage too — see
above. They go by the kind of card, not the page, so the filters also reach
other pages with the same cards. Seen on a channel's Videos and Live tabs and its own
search (live, signed out, 2026-12-25); subscriptions wasn't checked.

## When YouTube changes its pages

Search Grid goes by YouTube's own tags, classes and words. When those change, a
filter finds nothing and hides nothing. Two things notice:

**A command, run by hand:**

```
npm run check:youtube
```

It opens three public pages (two searches and a channel's Live tab) in a new,
signed-out Chrome, ten seconds apart, and counts on how many videos `content.js`
finds the age, length, views and channel. It also looks for the live, past-stream
and Shorts marks, for the grid, and whether Hide Shorts leaves any. It doesn't
scroll or load pictures, and takes about a minute. If YouTube refuses, by an error or by sending
it to another page, it stops there and doesn't try to get around it.

It says what changed, such as `CHANGED: no age found on 20 of 20 videos`, and ends
with 0 (nothing changed), 1 (something did) or 2 (it couldn't check everything).

- Run it before a release, and when someone reports that a filter stopped working.
  Once is enough: it isn't scheduled, isn't in `npm test` or CI, and shouldn't be.
  YouTube's robots.txt asks automated visitors not to open search pages, so keep
  it to a person running it now and then.
- YouTube gives different results each time. If no Shorts came, it says that Hide
  Shorts was not checked and ends with 2; that isn't a change.
- One page can be unusual. Look at it in a browser before you change `content.js`.
- It can't see what needs an account (the red watched bar), and it reads English only.

`test/youtube-changes.test.mjs`, part of `npm test`, proves that it notices: made-up
pages with one thing changed at a time. It opens nothing on the web.

**The popup.** It asks the page behind it (`whatIsMissing` in `content.js`). If a
filter is on and what it goes by is read on none of 8 or more finished videos, it
says so. Live and upcoming videos don't count, since they have no age or length. A
missing red bar doesn't either: that is how an unwatched video looks. The answer
goes from the page to the popup, and is neither stored nor sent anywhere.

## Releasing

```sh
bin/release --dry-run 1.4.0   # try it: nothing is committed, pushed or merged
bin/release 1.4.0
```

Run it from a clean, up-to-date `main`. What it does:

1. Raises the version in `manifest.json` and `package.json`, and moves the
   "Unreleased" entries in [CHANGELOG.md](CHANGELOG.md) under the new version.
2. Runs `npm test`.
3. Builds `dist/search-grid-<version>.zip` with `scripts/package.sh` and checks
   the files in it, its version and its size.
4. Commits the bump on a branch, opens a pull request, merges it and pulls.
5. Prints "Your steps", with the zip's path and each store field's text, read
   from `store/listing.md`.

If something fails or you press Ctrl+C, it undoes its edits and says where
things stand. Run it again with the same version after the merge to get the zip
and the steps once more.

What stays with the owner: pushing the tag, and everything on the Chrome Web
Store dashboard. The script never does either. The store rejects a version it
has already seen.

`npm run test:release` tests the script in temporary clones with a stand-in for
GitHub. It isn't part of `npm test`, because the script runs that.

GitHub Actions runs `npm test`, `npm run test:release` and a check of what the
store zip holds (`scripts/check-package.sh`) on every pull request and on every
push to `main`. `bin/release` waits for them. A new file that users need goes in
`scripts/package.sh` and in the check.

A Firefox package is being prepared and isn't published. `npm run
package:firefox` makes it from the Chrome package with a changed manifest, `npm
run lint:firefox` runs Mozilla's checks on it, and `npm run test:firefox` tries
it in a real Firefox with a temporary profile. Results and what's left:
[docs/firefox-port.md](docs/firefox-port.md).

The Chrome zip fits Microsoft's Edge Add-ons store as it is. What to paste and
upload there: [store/edge/checklist.md](store/edge/checklist.md). `npm run
test:edge` checks those files; after a change to the description in
`store/listing.md`, run `npm run test:edge -- --write` to copy it over.

## Development history

Short log of scope decisions, not a commit-by-commit changelog (see
`git log` for that) — kept mainly so a scope choice doesn't get
mistaken for an oversight later.

- v1: grid view + width control, search results page only
  (`ytd-search` / `ytd-video-renderer` selectors).
- v2: added date-based recency filtering, search results only.
- v3 (`d76fd48`): extended the recency filter to the homepage feed
  (`ytd-rich-item-renderer`, `span.ytContentMetadataViewModelMetadataText`
  — different DOM than search results). Width control deliberately
  **not** extended — the homepage already has its own native grid,
  so there was nothing to override.
- v1.1.0: renamed from "YouTube Search Grid + Recency Filter" to
  "Search Grid & Recency Filter for YouTube™" for the Chrome Web Store.
  Store branding rules don't allow a Google trademark as the start of an
  extension name; "… for YouTube™" is the allowed form. The new name
  also names both features, which closes the old gap where "Search Grid"
  didn't mention the homepage filter. Removed the stale "refresh YouTube
  to apply" popup text.
- v1.1.1: fixed blank holes in the search grid (reported 2026-11-22,
  a "soccer" search showed an empty cell at row 1, column 3). The live
  DOM wasn't inspected, so both likely
  causes are handled: the recency filter now hides the grid's own
  cell rather than an inner renderer (a wrapped result left an empty
  wrapper in its slot), and anything in the results list that isn't a
  single result (shelves, ad slots, which are empty for Premium users)
  takes a full row with `grid-auto-flow: dense` so the next result
  fills the gap.
- v1.1.2: signed-out search (seen in Incognito) mixes in sponsored
  cards, Shorts shelves and course cards. As grid cells they overlapped
  each other or left large empty areas. Now only single video results
  are grid cells; everything else takes a full row in YouTube's own
  layout, and every cell is clipped to its column.
- v1.1.3: grid items keep their own height (`align-items: start`)
  instead of stretching to the tallest item in the row, which had
  stretched playlist/course stacked-thumbnail backdrops into tall
  grey blocks.
- v1.1.4: 1.1.2 made only `ytd-video-renderer` a grid cell, which
  lost the grid entirely where YouTube renders videos as
  `yt-lockup-view-model`. Reversed the rule: everything is a cell
  except a named list of wide types (channels, shelves, ads, legacy
  playlists) and lockups with a stacked-thumbnail backdrop
  (`yt-collections-stack`, playlists and courses).
- v1.1.5: YouTube splits search results into several item sections, and
  a grid per section left a lone video at the end of a section with the
  rest of its row empty. The sections are now merged into one grid on
  the section list (`display: contents`), with the per-section grid as
  fallback when that structure isn't present.
- v1.1.6: merging sections pulled their empty children (headers, empty
  ad slots) into the grid as full rows, and each one added a 16px row
  gap, stacking into a big empty band. Vertical spacing is now a bottom
  margin per item, which `content.js` removes from items that render
  nothing. DOM-change handling is coalesced to one pass per frame.
- v1.1.7: an item that renders nothing but isn't on the wide list still
  claimed a grid column, leaving a blank cell at the end of a row
  (signed-out "soccer" search). `content.js` now also moves 0-height
  items to a full row, where they take no space.
- v1.1.8: video results rendered as `yt-lockup-view-model` arrive in a
  horizontal layout (thumbnail left, text right) that got squeezed in a
  grid cell; they now stack thumbnail-over-text. Class names
  (`ytLockupViewModelHorizontal`, `ytLockupViewModelContentImage`,
  `ytLockupViewModelMetadata`) checked against live YouTube.
- v1.1.9: with narrow cards, a long one-line description snippet or a
  chapters/Summary row sized the text column to its full one-line width
  (about 690px in a 278px card), so titles were cut off at the card
  edge. The text column is now pinned to the card width.
- v1.2.0: signed out, YouTube returns playlists and courses as collection
  lockups (`yt-lockup-view-model` with a `yt-collections-stack` backdrop),
  and v1.1.4 had forced every such lockup — plus legacy
  `ytd-playlist-renderer`/`ytd-radio-renderer` rows — to a full row, so
  those results dropped out of the grid and resizing cards did nothing to
  them. They now grid as cells and stack thumbnail-over-text like videos.
  Ads stay full-row because their lockup sits inside
  `ytd-ad-slot-renderer`/`ytd-search-pyv-renderer`, whose wrapper is the
  grid child, not the bare result. Added a fixture-based layout test
  (`test/grid.test.mjs`, `npm test`) covering both the signed-out and
  signed-in result shapes.
- v1.2.1: store name now "Search Grid & Recency Filter for YouTube™: Grid View, Hide Old Videos"
  (69 of 75 characters; `short_name` stays "Search Grid") and a new
  summary/`description`, so the listing matches what people search for.
  `homepage_url` and the support/privacy links moved to
  owensappliedthinking.com. No code change.
- v1.3.0: per-video **Hide** button on search results and the home page,
  in the card's bottom-right corner (the title area, so YouTube's hover
  preview doesn't cover it). Hidden video IDs are saved in
  `chrome.storage.local`; the popup shows the count and has **Unhide all**.
  Cards with no parsable date are now always shown by the recency filter,
  so unhidden cards come back.
- After 1.3.1 (what users see is in [CHANGELOG.md](CHANGELOG.md)): age presets in a row above the search results, with a hidden
  count and Show/Hide. Ages are compared in minutes, so an Hour limit works.
  The popup's days box became the same list of presets plus Custom.
  Hide Shorts and Hide suggestion shelves, checked on live signed-out
  searches (2026-12-24) for the shelves. Single Shorts results and
  `ytd-reel-shelf-renderer` weren't seen live, only in the fixtures.
  An Order setting, Newest first, sorts the loaded search results by age.
  Most viewed, added later, sorts them by view count. Sorting and loading more
  were checked on one live signed-out search (2026-12-24), which had only videos
  with a count; the rest is covered by the fixtures.
  Checked on one live signed-out search (2026-12-24) as well as the fixtures.
  Ages are read in seven more languages. Checked on one live signed-out
  search in Spanish (2026-12-24); the others are covered by the tests.
  Filters by length and views. The readers were checked on the cards of one live
  signed-out search (2026-12-24), which had no `yt-lockup-view-model` videos;
  those and the home page are covered by the tests only.
  Hide channel. The links on real cards, including videos by two channels,
  were read on one live signed-out search (2026-12-24). The finished feature
  is covered by the tests only.
  Newer than, ranges and Hide past streams. Checked on one live
  signed-out search in English (2026-12-24), with later results and off; the
  other languages and the home page are covered by the tests.
  Hide watched videos. Not checked on YouTube: the bar only shows signed in, and
  its markup comes from two other open source tools (named in `content.js`, at
  `WATCHED_BAR`). Covered by the tests only.
  Long search pages: two `:has()` rules in grid.css made Chrome restyle the whole
  page for every new batch, and are now plain. What was read from a card is
  remembered until YouTube changes that card. Timings, and what is still slow:
  [docs/many-results.md](docs/many-results.md).

## Trademark

YouTube is a trademark of Google LLC. This extension is not made,
endorsed, or sponsored by Google or YouTube.

---

<sub>**AN OAT TOOL** from [Owen's Applied Thinking](https://owensappliedthinking.com/): *Where reasoning meets the real world.*</sub>
