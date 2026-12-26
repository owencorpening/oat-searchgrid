# Submitting Search Grid to Edge Add-ons: checklist

For [#20](https://github.com/owencorpening/oat-searchgrid/issues/20). In the
order Partner Center asks, from Microsoft's
[Publish a Microsoft Edge extension](https://learn.microsoft.com/en-us/microsoft-edge/extensions/publish/publish-extension)
and [developer policies](https://learn.microsoft.com/en-us/legal/microsoft-edge/extensions/developer-policies),
read 2026-12-25. Nobody signed in, so a label may differ slightly.

**The Chrome zip goes up as it is.** Microsoft asks for changes only if the
manifest has an `update_url` or the name or description says "Chrome". Ours has
neither, and it uses one extension API, `storage`, which
[Edge supports](https://learn.microsoft.com/en-us/microsoft-edge/extensions/developer-guide/api-support).
`npm run test:edge` checks this on the real package.

**Not tried in Edge.** Edge isn't installed on the machine this was prepared on.
Edge and Chrome share an engine, so the grid should work the same, but the tests
ran only in Chrome. That's the first box under "Before you sign in".

## Before you sign in

- [ ] **Owen: release first.** Run `bin/release <version>`, with a version above
  1.4.0, because Hide watched videos is on `main` but not in 1.4.0, and the
  listing describes it. It leaves `dist/search-grid-<version>.zip`. Use that one
  file for both stores.
- [ ] **Owen: try it in Edge**, about five minutes. Unpack the zip, open
  `edge://extensions`, turn on **Developer mode**, choose **Load unpacked** and
  pick the folder. Then check:
  - a YouTube search shows as a grid, with the age row above it
  - **Year** in the age row hides old videos, and **Show** next to "N hidden" brings
    them back
  - in the popup, a new card width and **Save** change the page without a reload
  - **Hide channel** on a video, then **Undo**
  - the home page with an age limit
- [ ] **Privacy page changed** and live ([what to change](privacy-answers.md#privacy-policy-url)).
- [ ] **Owen: screenshots**, optional ([sizes](listing.md#images)). A listing
  without any is allowed.

## In Partner Center

Every step here is Owen's, because it needs your account.

1. [ ] **Account.** Sign in at
   [Partner Center](https://partner.microsoft.com/dashboard/microsoftedge/public/login?ref=dd).
   Not registered? [Register](https://learn.microsoft.com/en-us/microsoft-edge/extensions/publish/create-dev-account)
   first: no fee, and you can sign in with GitHub. Choose an **individual**
   account; a company account can take weeks to verify. If you did this for
   Sectionmark, it's the same account.
2. [ ] **Create new extension**, then drop in `dist/search-grid-<version>.zip`.
   Check the name and version, then **Continue**.
3. [ ] **Availability.** Public, all markets: both are the defaults.
   **Save & Continue**.
4. [ ] **Properties.** Category and support contact from
   [listing.md](listing.md#category). Leave **Mature content** unticked.
   **Save & Continue**.
5. [ ] **Privacy.** Paste from [privacy-answers.md](privacy-answers.md): single
   purpose, `storage`, no remote code, data usage, three certifications, policy
   URL. **Save & Continue**.
6. [ ] **Store listings.** On the English row, **Edit details**. Paste the
   [description](listing.md#description), upload the
   [logo and two tiles](listing.md#images), add the
   [search terms](listing.md#search-terms), then **Save draft**. The name and
   short description are already there. Skip **Generate with AI**.
7. [ ] The row says **Complete**. Click **Publish**. This opens the notes page
   and doesn't submit yet.
8. [ ] Paste the notes below into **Notes for certification** and click
   **Publish** again. This one submits it.
9. [ ] Wait up to seven business days. The status changes to **In the Store**.

### Notes for certification

```
No account or sign-in is needed, on YouTube or anywhere else.

To test:
1. Open https://www.youtube.com/results?search_query=guitar+lesson
2. The results show as a grid instead of a list, with a row above them: Any, Hour, Day, Week, Month, Year.
3. Click Year. Videos older than a year disappear and the row says how many are hidden. Click Show, next to that, to see them again.
4. Click the Search Grid button in the toolbar, change the card width and press Save. The page changes without a reload.
5. Each video has a Hide button and a Hide channel button. Hide channel offers Undo. Unhide all videos, in the popup, brings hidden videos back.

All filters are off until the user turns them on. If YouTube shows its cookie notice first, answer it to reach the results. The filters by age work when YouTube is in English, Spanish, Portuguese, French, German, Hindi, Japanese or Indonesian.

The extension runs only on www.youtube.com and makes no network requests. It is not made or endorsed by Google or YouTube.
```

## After it's live

- [ ] Add the Edge link to the README and the product page, and close #20.
- Each release after that is one more upload of the same zip: open Search Grid in
  Partner Center, replace the package, and paste the description if it changed.
