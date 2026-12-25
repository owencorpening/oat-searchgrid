# How long Search Grid takes on a long page

Measured 2026-12-25 on an AMD Ryzen 7 5700U laptop (Linux, Chrome 156.0.8078.47, no window),
with the processor slowed four times. Milliseconds, the middle of 3 runs. The pages are made
by `test/many-results.mjs` from cards like the test fixtures, not taken from live YouTube,
whose own scripts add more. Measure again with `node scripts/measure-many-results.mjs`.

- Each number is for the 20 results that bring the page to that size: from the start of
  content.js's work until the page is laid out.
- "No content.js" is the layout alone, with grid.css. content.js costs the difference.
- "Any other change" is what one unrelated change on the page costs at 600 results.
- Off: all settings at their defaults. Usual: older than a year hidden, Shorts hidden, Newest
  first. All: every filter, Most viewed, 100 hidden videos and 30 hidden channels.
- The home page has one kind of card, signed in or out, so it has one form here.

## Before

| Page | Settings | At 20 | At 100 | At 200 | At 300 | At 400 | At 500 | At 600 | Longest pause | Passes | Observer runs | Any other change |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| search, signed out | no content.js | 30 | 35 | 61 | 86 | 111 | 137 | 162 | | | | |
| search, signed out | off | 48 | 72 | 125 | 181 | 274 | 276 | 362 | 280 | 2 | 2 | 81 |
| search, signed out | usual | 54 | 113 | 207 | 353 | 389 | 493 | 581 | 496 | 2 | 2 | 86 |
| search, signed out | all | 43 | 75 | 125 | 185 | 247 | 309 | 345 | 222 | 2 | 2 | 127 |
| search, signed in | no content.js | 27 | 38 | 64 | 92 | 116 | 160 | 177 | | | | |
| search, signed in | off | 50 | 79 | 127 | 228 | 274 | 327 | 428 | 348 | 2 | 2 | 86 |
| search, signed in | usual | 53 | 114 | 222 | 353 | 393 | 508 | 591 | 505 | 2 | 2 | 83 |
| search, signed in | all | 41 | 70 | 130 | 186 | 243 | 298 | 342 | 220 | 2 | 2 | 121 |
| home | no content.js | 29 | 18 | 18 | 19 | 19 | 19 | 20 | | | | |
| home | off | 49 | 47 | 66 | 92 | 114 | 172 | 157 | 104 | 2 | 2 | 71 |
| home | usual | 42 | 41 | 63 | 88 | 110 | 135 | 156 | 87 | 2 | 2 | 75 |
| home | all | 23 | 46 | 81 | 123 | 163 | 207 | 245 | 125 | 2 | 2 | 121 |

## What was slow

Time grew in step with the results, not with their square, but a batch at 600 took far more
than the 50 ms aimed for. On the search page the biggest part was Chrome working out the style
of the whole page again for every batch, twice with the usual settings: 38,515 elements at 600
results. Two rules in grid.css caused it. They had the form "a list that `:has()` sections >
`:not(section)`", which Chrome can't narrow down to the elements that changed. Neither needed
its `:has()`, so it is gone. The same batch now restyles 2,774 elements, and the position and
size of every element on the test pages is the same as before.

`npm test` counts those elements at 40 and at 300 results and fails if the number grows with
the page. It also checks that the page observer runs twice for a batch (the results, then the
buttons put on them) and stops.

Tried and dropped: measuring all items before changing any in `collapseEmptyItems`. It saved
little or nothing.

## After

| Page | Settings | At 20 | At 100 | At 200 | At 300 | At 400 | At 500 | At 600 | Longest pause | Passes | Observer runs | Any other change |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| search, signed out | no content.js | 33 | 19 | 19 | 23 | 25 | 30 | 38 | | | | |
| search, signed out | off | 53 | 68 | 96 | 130 | 169 | 191 | 238 | 152 | 2 | 2 | 80 |
| search, signed out | usual | 53 | 70 | 112 | 162 | 186 | 238 | 328 | 240 | 2 | 2 | 84 |
| search, signed out | all | 42 | 66 | 104 | 151 | 203 | 238 | 287 | 155 | 2 | 2 | 130 |
| search, signed in | no content.js | 26 | 18 | 19 | 23 | 25 | 29 | 33 | | | | |
| search, signed in | off | 45 | 54 | 80 | 116 | 146 | 165 | 212 | 131 | 2 | 2 | 75 |
| search, signed in | usual | 48 | 67 | 109 | 159 | 182 | 301 | 291 | 230 | 2 | 2 | 86 |
| search, signed in | all | 41 | 62 | 105 | 147 | 196 | 236 | 285 | 152 | 2 | 2 | 128 |
| home | no content.js | 29 | 17 | 18 | 19 | 18 | 19 | 19 | | | | |
| home | off | 43 | 44 | 66 | 92 | 115 | 176 | 159 | 102 | 2 | 2 | 68 |
| home | usual | 42 | 40 | 61 | 85 | 109 | 136 | 161 | 90 | 2 | 2 | 74 |
| home | all | 24 | 44 | 81 | 121 | 159 | 200 | 239 | 122 | 2 | 2 | 120 |

## What is left

A batch at 600 is still over 50 ms, slowed down. On the search page about half of the rest is
content.js going through every card again on each pass (its links, channel, ages), though nothing
in the older cards changed; the other half is laying out the grid. On the home page, and for "any
other change", it is nearly all going through the cards. The next step would be to remember what
was read from a card until YouTube changes that card.
