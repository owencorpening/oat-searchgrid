# Changelog

What changed for people who use Search Grid. New entries go under "Unreleased";
`bin/release` moves them to a version (README, "Releasing"). Versions before
1.3.1 are in the README's development history.

## Unreleased

- A simpler popup. It opens with four settings: hide videos older than, card width, order and Hide Shorts. Everything else is under **More**, which stays open or closed as you left it and says how many of its settings are on, such as "2 on". All your settings, hidden videos and hidden channels are kept, and every setting works as before. If a limit under More rules out the age you pick, Save opens More and says so.
- The popup tells you when a filter can't work. If a filter is on and Search Grid can't read what it goes by on any video of a page full of them, such as the age, the popup says so. That can happen when YouTube changes its pages, or in a language Search Grid doesn't read. It sends nothing and asks for no new permission.
- Hide Shorts now also hides Shorts that YouTube shows with a line of what is said in them. Those stayed on the page before.

## 1.5.0 (2026-12-31)

- **Send feedback** in the popup opens a page on owensappliedthinking.com with ways to reach me. When you remove Search Grid, your browser opens a page there that asks why; answering is optional. The extension sends nothing itself, and asks for no new permission.
- Easier with a keyboard or a screen reader. Every button shows when it has the focus. Hide and Hide channel say which video or channel they are for. Hiding a video goes on to the next one, and after Hide channel, Undo or Tab goes back to where you were. The number of hidden videos is announced once when it changes, not again for each batch of results. In the popup, Unhide keeps your place too. In the dark theme, Undo is easier to read when pointed at.
- Seven more YouTube languages: Chinese (Simplified, and Traditional as in Taiwan and Hong Kong), Thai, Ukrainian, Bengali, Filipino, Malay and Romanian. The age limit, Newest first, Most viewed, Hide past streams and the views filter work in them. With the eight below, that makes twenty-three.
- Eight more YouTube languages: the age limit, Newest first, Most viewed, Hide past streams and the views filter now also work with YouTube in Korean, Russian, Italian, Turkish, Vietnamese, Arabic, Polish and Dutch. Search Grid's own text stays in English.
- Channel pages say how many videos are hidden: on a channel's Videos tab, Live tab and search, the row from the search results appears when a filter hides videos, with Show to bring them back. If every video loaded so far is hidden, it says so. With nothing hidden, no row. (#1)
- The popup says where each setting works: a group for search results only, and one for search, home and channel pages. No setting changed what it does. The filters have worked on channel pages all along, which nothing said before. Screen readers now read the group and the hint with each setting. (#1)
- Hide watched videos: a checkbox in the popup hides videos watched past a percentage, 90 unless you change it, in search results and on the home page. It goes by the red bar on the thumbnail, so a video without one stays. Off by default. (#38)
- Faster on long search pages: with hundreds of results loaded, adding more takes about a third to a half as long as before. Nothing looks different.
- Faster on a long home page too: about half as long, or less. Search Grid no longer reads a video again when nothing about it has changed.
- Nothing changes in Chrome: `npm run package:firefox` makes a Firefox package from the same files, for trying out. It isn't published. (#24)
- View counts were checked on YouTube in Spanish, Portuguese, French, German, Hindi, Japanese and Indonesian. The short counts on the cards were already read right. Counts written out in words, such as "6,4 millones de visualizaciones", are now read too, in case YouTube shows them.

## 1.4.0 (2026-12-25)

- A row above the search results hides videos older than an hour, day, week, month or year with one click. It says how many are hidden and can show them again. The popup has the same choices, plus any number of days. (#43)
- Newest first: an Order setting sorts the search results loaded so far by the age YouTube shows. Off by default. (#46)
- Hide Shorts, and hide suggestion rows such as "People also watched", in search results. Two settings, both off by default. (#47)
- Filter by length and by views: hide videos shorter or longer than a number of minutes, or with fewer views than you choose. In the popup, for search results and the home page. Off by default.
- Hide videos newer than an age, in the popup. Together with "older than" it makes a range, which the row above the results shows in words. Off by default.
- Most viewed: a third choice under Order sorts the search results loaded so far by the view count YouTube shows, highest first.
- Hide past streams: a checkbox in the popup for finished live streams. Premieres, live and upcoming videos stay. Off by default.
- Hide channel: a second button on each video hides everything from its channel, in search results and on the home page, with Undo. The popup lists hidden channels with an Unhide button each. **Unhide all** is now **Unhide all videos** and leaves channels alone.
- The age limit and Newest first now also work with YouTube in Spanish, Portuguese, French, German, Hindi, Japanese and Indonesian. Search Grid's own text stays in English.
- The age limit and Newest first now read the weeks and years YouTube writes in British and Indian English, such as "2 wk ago" and "1 yr ago". Before, those videos had no age and were left alone.
- Fixed: past live streams and premieres ("Streamed 4y ago") are now hidden by age like any other video. (#41)

## 1.3.1

- A "Buy me a coffee" link in the popup. (#32, #34)
