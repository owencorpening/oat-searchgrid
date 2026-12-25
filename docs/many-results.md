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

## At first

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

## First: the style rules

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

### After the style rules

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

## Second: reading every card again

content.js went through every card on each pass (its links, channel, age, length and views),
though nothing in the older cards had changed. Now it remembers what it read from a card until
YouTube changes that card: a link, a text, a class, or an element added or taken away anywhere
in it. A card taken off the page and put back is read again, and so are all cards when the page
changes language. What is remembered is what the card says, never whether it is hidden, so a
changed setting still reaches every card. The answers belong to the card element, so they go
when it goes. The watched bar is not remembered: its width is a style, and styles aren't watched.

`npm test` counts the cards read for a new batch: the new ones and none of the old ones. It also
changes a card in place for each filter and checks that the card is judged by what it says now.

Both tables were measured one after the other. Other programs were running, so compare rows, not
single numbers.

### Before remembering

| Page | Settings | At 20 | At 100 | At 200 | At 300 | At 400 | At 500 | At 600 | Longest pause | Passes | Observer runs | Any other change |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| search, signed out | no content.js | 32 | 19 | 23 | 24 | 28 | 33 | 35 | | | | |
| search, signed out | off | 67 | 59 | 83 | 121 | 150 | 183 | 224 | 145 | 2 | 2 | 78 |
| search, signed out | usual | 61 | 82 | 133 | 178 | 219 | 288 | 378 | 272 | 2 | 2 | 105 |
| search, signed out | all | 61 | 90 | 140 | 207 | 271 | 335 | 378 | 206 | 2 | 2 | 169 |
| search, signed in | no content.js | 44 | 26 | 28 | 30 | 36 | 37 | 44 | | | | |
| search, signed in | off | 72 | 68 | 127 | 160 | 209 | 208 | 303 | 192 | 2 | 2 | 99 |
| search, signed in | usual | 54 | 80 | 133 | 178 | 195 | 312 | 318 | 239 | 2 | 2 | 95 |
| search, signed in | all | 41 | 63 | 106 | 150 | 201 | 241 | 285 | 151 | 2 | 2 | 132 |
| home | no content.js | 29 | 19 | 19 | 19 | 19 | 21 | 20 | | | | |
| home | off | 48 | 46 | 66 | 93 | 116 | 173 | 163 | 104 | 2 | 2 | 72 |
| home | usual | 41 | 43 | 63 | 88 | 113 | 140 | 161 | 89 | 2 | 2 | 75 |
| home | all | 23 | 47 | 82 | 126 | 164 | 207 | 248 | 126 | 2 | 2 | 122 |

### After remembering

| Page | Settings | At 20 | At 100 | At 200 | At 300 | At 400 | At 500 | At 600 | Longest pause | Passes | Observer runs | Any other change |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| search, signed out | no content.js | 33 | 18 | 19 | 24 | 26 | 29 | 34 | | | | |
| search, signed out | off | 55 | 41 | 58 | 78 | 95 | 118 | 137 | 98 | 2 | 2 | 38 |
| search, signed out | usual | 64 | 66 | 94 | 138 | 156 | 259 | 238 | 215 | 2 | 2 | 52 |
| search, signed out | all | 61 | 52 | 65 | 93 | 111 | 127 | 162 | 98 | 2 | 3 | 60 |
| search, signed in | no content.js | 29 | 19 | 20 | 24 | 26 | 29 | 34 | | | | |
| search, signed in | off | 46 | 41 | 57 | 79 | 99 | 120 | 135 | 97 | 2 | 2 | 39 |
| search, signed in | usual | 50 | 61 | 87 | 125 | 148 | 203 | 223 | 174 | 2 | 2 | 50 |
| search, signed in | all | 40 | 42 | 62 | 84 | 108 | 125 | 153 | 91 | 2 | 3 | 57 |
| home | no content.js | 34 | 19 | 21 | 21 | 22 | 21 | 22 | | | | |
| home | off | 54 | 35 | 45 | 54 | 64 | 73 | 81 | 52 | 2 | 2 | 29 |
| home | usual | 45 | 29 | 36 | 49 | 58 | 69 | 81 | 50 | 2 | 2 | 31 |
| home | all | 21 | 20 | 32 | 47 | 66 | 73 | 94 | 51 | 2 | 3 | 45 |

At 600 results a batch takes 23 to 61 percent less time than in the table under "After the style
rules", which has the lowest numbers for the old code. Any other change on the page takes about
half as long or less. The home page gains most. With "all", the observer runs once more, because
it sees the class put on the cards of hidden channels; that starts no extra pass.

## What is left

At 600 results a batch still takes 81 to 238 ms, slowed down, so it is still over 50 ms. Reading
cards is now a small part of it.

- On the search page the biggest part is `collapseEmptyItems`, which measures the height of every
  item on each pass, and so has the page laid out. With Hide Shorts on, asking Chrome for the
  style of every cell comes next (`applyKinds`).
- On the home page it is finding the cards, and checking for each one whether it is a single
  video (`NOT_ONE_VIDEO`, which has a `:has()`).

The next step would be to measure only the items that are new or have changed. It needs care: an
item can become empty, or stop being empty, without a change inside it, for example when a setting
or a window width changes.
