# How YouTube writes ages, by language

The word lists in `content.js` (`AGE_LANGUAGES`) come from this page. Checked
2026-12-24.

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

## Look-alikes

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
- **British and Indian English.** With `hl=en-GB` or `en-IN`, YouTube writes "2
  wk ago", and en-GB also showed "1 yr ago". The English reader doesn't know "wk"
  or "yr", so those videos are left alone. "min", "hr", "days" and "mo" work.

## Adding a language

Open YouTube with `hl=` set to it, note the page's `lang` and the text for each
unit, compare with CLDR, add a row to `AGE_LANGUAGES` and to `LANGUAGES` in
`test/grid.test.mjs`, and update this page and the README.
