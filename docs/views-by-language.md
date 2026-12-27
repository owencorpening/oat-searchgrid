# How YouTube writes view counts, by language

The units and words in `content.js` (`VIEW_LANGUAGES`) come from this page.
Checked 2026-12-25.

**The short version:** the reader got every count on every card right, in all
seven languages. The guess was wrong only for counts written out in words, which
cards don't show today. Those are fixed.

**Sources**

- **YouTube**, signed out, in temporary Chrome profiles, with `hl=` set to each
  language: a search for "vlog" from the last hour, a search for "official music
  video", and the video lists of @aajtak and @veritasium.
- **CLDR 48.0.0**, the Unicode language data, for what wasn't seen.

English was seen on 2026-12-24 and isn't covered here.

## On the card

A bare number, right before the age: `1,7 K` `hace 1 h`. There is no word for
"views". Between the number and the unit there is a no-break space.

| | Spanish | Portuguese | French | German | Hindi | Japanese | Indonesian |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| Page `lang` | es-ES | pt-BR | fr-FR | de-DE | hi-IN | ja-JP | id-ID |
| None | 0 | 0 | not seen | not seen | not seen | not seen | not seen |
| Tens | 14 | 20 | 23 | 25 | 28 | 32 | 35 |
| Thousands | 1,7 K | 1,8 mil | 1,9 k | 2054; 13.795 | 2.1 हज़ार | 2324; 5.2万 | 2,4 rb |
| Hundreds of thousands | 105 K | 723 mil | 186 k | 175.506 | 1.7 लाख | 11万 | 380 rb |
| Millions | 7,2 M | 4,5 mi | 4,5 M | 4,5 Mio. | 32 लाख | 328万 | 3,2 jt |
| Tens of millions | 48 M | 48 mi | 48 M | 48 Mio. | 4.8 क॰ | 1692万 | 48 jt |
| Billions | 3366 M | 3,3 bi | 3,3 Md | 3,3 Mrd. | 3.3 अ॰ | 33億 | 1,8 M |

- **"No views" is "0"** in Spanish and Portuguese, on a video under a minute old.
  In the other five, no video had 0 when the page was read. "0" is read the same
  way in every language.
- **German doesn't shorten below a million.** It writes the whole number, without
  a point up to 9999.
- **"M" is a million in Spanish and French, and a billion in Indonesian.** The
  page's language decides.
- **Hindi has Indian units**: लाख is 100,000 and क॰ is 10 million. A whole number
  with Indian grouping, such as 12,34,567, wasn't seen, because Hindi shortens
  from a thousand up. The reader accepts it.

## Written out

In the `aria-label` of the newer cards, and on Shorts, which Search Grid leaves
alone. Cards don't show these, but they are read in case that changes.

| | Label on a card | Short |
| :--- | :--- | :--- |
| Spanish | 0 visualizaciones; 1,7 mil visualizaciones; 6,4 millones de visualizaciones | 3,6 M de visualizaciones |
| Portuguese | 0 visualização; 1,8 mil visualizações; 1,5 milhão de visualizações; 6,4 milhões de visualizações | 3,6 mi de visualizações |
| French | 2 vues; 1,9 mille vues; 1,5 million de vues; 6,4 millions de vues | 365 k vues |
| German | 2.054 Aufrufe; 6,4 Millionen Aufrufe | 5,4 Mio. Aufrufe |
| Hindi | 10 व्यू; 2.1 हज़ार व्यू; 1.6 करोड़ व्यू | 3.6 लाख व्यू |
| Japanese | 16回視聴; 2,324回視聴; 1080万回視聴 | 4.9万回視聴 |
| Indonesian | 20 x ditonton; 2,4 ribu x ditonton; 6,4 juta x ditonton | 50 rb x ditonton |

**What was wrong:** the Hindi word was a guess (बार देखा गया) and is व्यू. "millones",
"milhão",
"milhões", "mille", "million", "millions", "Millionen", "करोड़", "ribu" and "juta"
weren't known.

## Card layouts

| Where | Card | Read |
| :--- | :--- | :--- |
| Search | `ytd-video-renderer` | Yes |
| Channel's video list | `yt-lockup-view-model` inside `ytd-rich-item-renderer` | Yes |
| Search, a few `yt-lockup-view-model` | None showed a view count | Left alone |
| Shorts | `ytm-shorts-lockup-view-model` | Left alone on purpose |

Not seen: a video as a bare `yt-lockup-view-model` in a search, which the tests
cover from an earlier layout; the home page, which is empty when signed out; and
anything signed in.

## Eight more languages

Checked 2026-12-27 on the pages listed in
[ages-by-language.md](ages-by-language.md#eight-more-languages). Each card's short
count had to fit the exact count in its label, and the English card of the same
video. About 2,800 counts, no misreading. (Twice YouTube itself gave a different
count for a video in another language.)

| | Korean | Russian | Italian | Turkish | Vietnamese | Arabic | Polish | Dutch |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| None | not seen | not seen | 0 | not seen | 0 | 0 | 0 | not seen |
| Thousands | 1.3천; 6.1만 | 1,6 тыс. | 1,6K | 8,4 B | 8,4 N | 1.6 ألف; 3 آلاف | 1,6 tys. | 6,7K |
| Millions | 144만 | 1,4 млн | 1,6 Mln | 1,4 Mn | 1,4 Tr | 1.4 مليون | 1,4 mln | 4,5 mln. |
| Billions | 12억 | 1 млрд | 1,8 Mld | 1 Mr | 1,4 T | 1.4 مليار | 3,3 mld | 3,3 mld. |
| Label | 조회수 1,347회 | 1 619 просмотров | 1638 visualizzazioni | 8.449 görüntüleme | 8.449 lượt xem | 1,619 مشاهدة | 1638 wyświetleń | 6.755 weergaven |

- **"B" is a thousand in Turkish**, not a billion, and "T" is a billion in Vietnamese.
- Labels also write the unit out ("11 миллионов просмотров", "1,3 tysiąca wyświetleń").
  Those are read too. Billions written out come only from CLDR.
- Not read: labels with no digit, such as Italian "mille visualizzazioni" and
  "Nessuna visualizzazione". The cards say "1K" and "0" for these.
- Shorts weren't looked at in these languages.

## Seven more languages

Checked 2026-12-27 on the pages listed in
[ages-by-language.md](ages-by-language.md#seven-more-languages), Chinese on three
kinds of page. Each short count had to fit the exact count beside it and the English
card of the same video: about 3,000 videos, no misreading.

| | Thai | Chinese, Simplified | Chinese, Taiwan | Chinese, Hong Kong |
| :--- | :--- | :--- | :--- | :--- |
| Thousands | 6.4 พัน; 1.5 หมื่น; 9.9 แสน | 6493; 1.5万 | 6493; 1.5萬 | 6.4K |
| Millions | 1.2 ล้าน | 1105万 | 1105萬 | 1.2M |
| Hundreds of millions, billions | 2.4 พันล้าน | 1.7亿; 14亿 | 6.2億; 33億 | 3.3B |
| Label | การดู 85,574 ครั้ง | 6,493次观看 | 觀看次數：6,493次 | 收看次數：53,854 次 |

| | Ukrainian | Bengali | Filipino | Malay | Romanian |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Thousands | 6,4 тис. | 6.4 হা; 9.9 লা | 6.4K | 6.4K | 6,4 K |
| Millions | 1,2 млн | 1.8 কো | 1.2M | 1.2J | 1,2 mil. |
| Billions | 1,8 млрд | not seen | 3.3B | 3.3B | 1 mld. |
| Label | 85 574 перегляди | 53,854টি ভিউ | 85,574 panonood | 85,574 tontonan | 85.574 de vizionări |

- **"J" is a million in Malay** (juta), and **"mil." is a million in Romanian**, where
  "mil" is a thousand in Spanish and Portuguese.
- **Thai has a word for each power of ten** up to a million: พัน, หมื่น, แสน, ล้าน.
- **Bengali has Indian units**: হা is a thousand, লা 100,000 and কো 10 million.
- Labels put a word between in Romanian and Filipino: "445 de mii de vizionări",
  "174 na libo panonood". Those are read.
- Counts of people watching a live stream aren't read as views.
- No video had 0 views in these languages, and Shorts weren't looked at. Thai หมื่นล้าน (10 billion)
  comes only from CLDR.

## Still only from the standard, or not seen

- Spanish "mil" on a card, "vista(s)", and pages in es-419, es-US, pt-PT and fr-CA.
- Portuguese "M" and "mm", and French "G".
- Billions written out, such as "3,3 milliards de vues". They aren't read.
- The singular "millón" and "Million". They are read, by analogy with French and
  Portuguese.

## Adding a language

Do the same with `hl=` set to it, add a row to `VIEW_LANGUAGES`, put the texts in
`test/fixtures/views-by-language.json`, and update this page and the README.
