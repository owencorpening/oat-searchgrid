# How YouTube writes ages, by language

The word lists in `content.js` (`AGE_LANGUAGES`) come from this page. Checked
2026-12-24, and British and Indian English on 2026-12-25.

**Sources**

- **YouTube**, signed out, in temporary Chrome profiles, with `hl=` set to each
  language: a search for "news", the video lists of @aajtak and @veritasium, and
  the past streams of @NASA. A few more searches were made in some languages.
- **CLDR 48.0.0**, the Unicode language data:
  [`dateFields.json`](https://github.com/unicode-org/cldr-json/tree/48.0.0/cldr-json/cldr-dates-full/main)
  for each language, "long" and "short" forms.

YouTube shows the short form on the card and puts the long form in the same
element's `aria-label`. Wherever both could be compared, YouTube's words were
CLDR's. The extension reads the card's visible text; the long forms are accepted
too, in case YouTube shows them, as it has in English.

## Words

Short / long. All were seen on YouTube except those marked **C**, which come
only from CLDR.

| | Spanish | Portuguese | French | German | Hindi | Japanese | Indonesian |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| Page `lang` seen | es-ES, es-419, es-US | pt-BR, pt-PT | fr-FR, fr-CA | de-DE | hi-IN | ja-JP | id-ID |
| Pattern | hace N … | há N … | il y a N … | vor N … | N … पहले | N …前 | N … lalu / N … yang lalu |
| Second | s / segundos (es-419) | **C** seg., s / segundos | **C** s / secondes | **C** Sek. / Sekunden | **C** से॰ / सेकंड | **C** 秒 | **C** dtk / detik |
| Minute | min / minutos | min. (pt-PT: min) / minutos | min / minutes | Min. / Minuten | मि॰ / मिनट | 分 | mnt / menit |
| Hour | h / horas | h / horas | h / heures | Std. / Stunden | घं॰ / घंटे | 時間 | jam / jam |
| Day | d (es-419, es-US: días) / días | dias | j / jours | Tag, Tagen | दिन | 日 | **h** / hari |
| Week | sem. / semanas | sem. / semanas | sem. / semaines | Wochen | सप्ताह | 週間 | mgg / minggu |
| Month | **m** / mes, meses | mês, meses | **m.** / mois | Monat, Monaten | माह | か月 | bln / bulan |
| Year | a / año | ano, anos | a / an | Jahr, Jahren | वर्ष | 年 | thn / tahun |
| Finished stream | Emitido hace … (es-419, es-US: Transmitido) | Transmitido há … | Diffusé (fr-CA: Diffusée) il y a … | vor … gestreamt | … पहले स्ट्रीम किया गया | …前 に配信済み | Streaming … lalu |

Singular and plural forms that didn't turn up on the pages, such as "minuto",
"años", "ans" and "Woche", are also from CLDR.

## British and Indian English

Checked 2026-12-25 with `hl=en-GB` and `hl=en-IN`, signed out: searches for
"news" and "documentary", the video lists of @aajtak and @veritasium, and the
past streams of @NASA. The page `lang` is `en-GB` or `en-IN`.

| | One | More | Seen on YouTube |
| :--- | :--- | :--- | :--- |
| Second | 1 sec ago (**C**) | 42 sec ago | en-GB; en-IN **C** |
| Minute | 1 min ago | 10 min ago | both ("1 min ago": en-IN only) |
| Hour | 1 hr ago | 3 hr ago | both |
| Day | 1 day ago | 3 days ago | both |
| Week | 1 wk ago (**C**) | 2 wk ago | both |
| Month | 1 mo ago | 7 mo ago | both |
| Year | 1 yr ago | 3 yr ago | both |

- Except for days, one and many are written the same. "wks", "yrs", "mins",
  "hrs" and "mos" didn't turn up, and CLDR 48.0.0 doesn't have them for these two
  regions. "wks" and "yrs" aren't read.
- Finished streams: "Streamed 11 hr ago", "Streamed 2 days ago", "Streamed 2 wk
  ago", "Streamed 1 mo ago" and "Streamed 2 mo ago" were seen on both. "Streamed 1
  yr ago" follows the same pattern but wasn't seen.
- "wk" and "yr" are read only on `en-GB` and `en-IN` pages. The rest were already
  read on every English page. In US English YouTube writes "2w ago" and "1y ago".

## Eight more languages

Checked 2026-12-27, signed out, with `hl=` set to each and `gl=US`: the texts in the
page data of nineteen pages per language (searches for "news", "documentary",
"stream" and music, recent uploads, and the videos or past streams of @aajtak,
@veritasium, @NASA, @SpaceX, @mitocw and @LinusTechTips). The same pages were
read in English, and where a video was in both, the two ages had to agree:
about 4,000 comparisons, no misreading. Then a search for "news" was opened in
Chrome in each language with Search Grid on it: it read the age and the views of
all 138 video cards.

Short / long. **C** means only from CLDR 48.0.0. Every text seen matched it.

| | Korean | Russian | Italian | Turkish | Vietnamese | Arabic | Polish | Dutch |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| Page `lang` | ko-KR | ru-RU | it-IT | tr-TR | vi-VN | ar | pl-PL | nl-NL |
| Pattern | N… 전 | N … назад | N … fa | N … önce | N … trước | قبل N … | N … temu | N … geleden |
| Second (**C**) | 초 | сек. / секунд | sec. / secondi | sn. / saniye | giây | ثانية, ثوانٍ | sek. / sekund | sec. / seconden |
| Minute | 분 | мин. / минут | min / minuti | dk. / dakika | phút | دقيقة, دقائق | min / minut | min. / minuten |
| Hour | 시간 | ч / часов | h / ore | sa. / saat | giờ | ساعة, ساعات | godz. / godzin | uur |
| Day | 일 | дн. / дней | g, gg / giorni | gün | ngày | يومًا, أيام | dzień, dni | dag, dgn / dagen |
| Week | 주 | нед. / недели | sett. / settimane | hf. / hafta | tuần | أسابيع | tyg. (one: tydz., **C**) / tygodnie | week, weken |
| Month | 개월 | мес. / месяцев | mese, mesi | ay | tháng | شهرًا, أشهر | mies. / miesięcy | maand, maanden |
| Year | 년 | г., л. / год, лет | anno, anni | yıl | năm | سنة, سنوات | rok, lata, lat | jaar |
| Finished stream | 스트리밍 시간: … | Трансляция закончилась … | Trasmesso in streaming … | … yayınlandı | Phát trực tiếp … | تم البث … | Transmisja odbyła się … | Gestreamd: … |

- **Arabic writes one and two as words, with no digit**: قبل يوم واحد is one day and
  قبل يومين is two. For three to ten months, cards say خلال ("within") where the
  label says قبل ("before"): خلال 6 أشهر. That is what CLDR has too. Only months are
  read with خلال. Digits were 0-9 with `gl=` set to US, EG, SA, AE and MA.
- Other plural forms that didn't turn up are from CLDR.
- Premieres in these languages weren't seen, so they aren't read.

## Seven more languages

Checked 2026-12-27, signed out, the same way: nineteen pages each, with `gl=US`, and
Chinese three times (`hl=zh-CN`, `zh-TW` and `zh-HK`). Where a video was also on the
English pages, the two ages and the "Streamed" label had to agree: about 3,100
comparisons, no misreading. Then a search for "news" was opened in Chrome in each,
and the reader was run on its cards: it read the age and the views of all 144 with a
date. The only two without one were live.

Short / long. **C** means only from CLDR 48.0.0. Every text seen matched it, except
where the notes say so.

| | Thai | Chinese, Simplified | Chinese, Taiwan | Chinese, Hong Kong |
| :--- | :--- | :--- | :--- | :--- |
| Page `lang` | th-TH | zh-Hans-CN | zh-Hant-TW | zh-Hant-HK |
| Pattern | N …ที่แล้ว / N …ที่ผ่านมา | N…前 | N …前 | N …前 |
| Second (**C**) | วินาที | 秒 / 秒钟 | 秒 | 秒 |
| Minute | นาที | 分钟 | 分鐘 | 分鐘 |
| Hour | ชม. / ชั่วโมง | 小时 | 小時 | 小時 |
| Day | วัน | 天 | 天 | 日 |
| Week | สัปดาห์ | 周 | 週 | 星期 |
| Month | เดือน | 个月 | 個月 | 個月 |
| Year | ปี | 年 | 年 | 年 |
| Finished stream | สตรีมแล้วเมื่อ … | 直播时间：… | 直播時間：… | …曾經串流 |

| | Ukrainian | Bengali | Filipino | Malay | Romanian |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Page `lang` | uk-UA | bn-BD | fil-PH | ms-MY | ro-RO |
| Pattern | N … тому | N … আগে | N … ang nakalipas | N … lalu | acum N … |
| Second (**C**) | с / секунд | সেকেন্ড | seg. / segundo | saat | sec. / secunde |
| Minute | хв / хвилин | মিনিট | min. / minuto | min / minit | min. / minute |
| Hour | год / годин | ঘণ্টা | oras | jam | h / ore |
| Day | дн. / днів | দিন | araw | hari | zi, zile |
| Week | тиж. / тижні | সপ্তাহ | linggo | mgu / minggu | săpt. / săptămâni |
| Month | міс. / місяців | মাস | buwan | bln / bulan | lună, luni |
| Year | р. / років | বছর | taon | thn / tahun | an, ani |
| Finished stream | Трансляція відбулася … | … এ স্ট্রীম হয়েছে | Nai-stream … | Distrim pada … | Transmis live acum … |

- **Digits are 0-9 in all of them**, Thai and Bengali too, also with `gl=` set to the
  language's own country (and India for Bengali). In Bengali only titles had ০-৯.
- **All Chinese pages are read with one list.** Their words differ, but none means one
  thing in one place and another elsewhere.
- **Filipino really writes "(na)"** on cards: "4 (na) araw ang nakalipas". CLDR has it
  too, for days and weeks.
- Bengali cards write years with আগে, labels with পূর্বে, which is CLDR's only form.
- Romanian writes "de" from 20 up: "acum 21 de ore". That comes from CLDR.
- Premieres weren't seen, so they aren't read.

## Look-alikes

- **"год" is an hour in Ukrainian and a year in Russian**, and "saat" is a second in
  Malay and an hour in Turkish.
- Malay and Indonesian share "lalu" and most units, and Hong Kong and Japanese pages
  share "3 日前" and "4 年前". What they share means the same; a test checks that.

- "m" is a month in Spanish ("hace 3 m") and "m." is a month in French, but the
  English reader takes "3m ago" as minutes. Spanish and French minutes are "min".
- "h" is a day in Indonesian ("3 h lalu", from *hari*) and an hour in Spanish,
  Portuguese and French. Indonesian hours are "jam".
- CLDR also has a "narrow" German form where "m" means minutes. YouTube didn't
  use it, so it isn't read.

This is why the page's language decides, and why a word must match exactly.

## Not confirmed

- **Premieres.** No page showed "Premiered N ago" or its translation, including
  20 recent videos on four music channels opened in English. English still reads
  it, as before. Other languages don't, so a premiere with such a label has no
  age there and stays visible.

## Adding a language

Open YouTube with `hl=` set to it, note the page's `lang` and the text for each
unit, compare with CLDR, add a row to `AGE_LANGUAGES` and to `LANGUAGES` in
`test/grid.test.mjs`, and update this page and the README.
