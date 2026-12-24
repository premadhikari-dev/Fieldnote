# Phase 1 verification

**Passed on this Windows computer** with Node 24.22.3, Chrome 159.0.8154.113, Edge 159.0.4402.78 and desktop Excel 16.0. All spreadsheet edits were to temporary files in the test directory. Original HTML and both supplied workbooks retained their original SHA-256 digests.

The standalone test suite has eight tests. Three additional owner regression tests require the private catalog and original HTML.

## Planner and portability

- TypeScript strict checks and all eleven Vitest tests passed. Existing JavaScript UI and site-reader code is regression-tested separately.
- Compared six profiles, five brands, 48 starter briefs, the 129-entry catalog and 576 generated briefs for 2027 against the original HTML. Monthly post objects matched, including dates, keywords, CTAs and seasonal choices. Preserved the rolling June 2027 crossover. Confirmed rollover and used-post protection during renewal.
- Chrome launched the two built HTML files from disk in clean browser contexts with networking disabled. Both worked without web requests. Tested profile, week, day, intent, variation and status filters, search, detail drawer, copy action, filtered CSV, reset, plan switching, manual creation, backup, restore and reload. The copy control reported success. Clipboard contents were not read.
- The shareable release showed eight fictional briefs. A check against 195 private names, domains, phone numbers and titles found zero matches. The owner release contained all original business domains.
- Chrome and Edge passed original-workspace migration, repeat import, the mobile-width history dialog, history title warnings, the read-only June layout, simulated website analysis and recovery tests. The website test returned fixture HTML without contacting public services.

## Excel round trips

| Source and layout | Initial | Recognized statuses | After one entry | After Excel save and another entry |
|---|---:|---|---:|---:|
| Compact reference · August -2026 | 41 | 40 Implemented, 1 unconfirmed | 42 | 43 |
| Keyword reference · GBP | 40 | 22 Implemented, 13 Live including lowercase, 5 unconfirmed | 41 | 42 |
| New compact | 0 | Blank | 1 | 2 |
| New keyword | 0 | Blank | 1 | 2 |

Chrome and Edge checked both layouts, new sheets, title text starting with an equals sign, dates, keyword placement, multiline Unicode text, image hyperlink labels and targets, and row-specific LEN formulas. The first added formulas referenced C43, C48, C2 and C3 respectively. Unaffected package parts were compared after export. The June sheet yielded 17 historical records. Blank or unknown status, missing dates, duplicate links, repeated submissions, stale or absent counts, user cancellation, simulated download failure, malformed files, wrong headings, empty sheets, and replacement-file reconciliation were exercised through UI, adapter and unit checks.

**Excel compatibility finding** — Desktop Excel rejected an unchanged disposable copy of Keyword reference. The recovery log identified the comment records. There are two independent comment threads on For Verification!A1. With user confirmation, the app moves one thread to the unused D1 in the export, updating its note and drawing references. Excel confirmed three conversation threads with one reply. The source is never changed. Declining offers a mapped log only.

Desktop Excel opened the four first exports and four second exports without repair. Sheet counts remained 16 for the compact reference, 4 for the keyword reference and 1 for each fresh log. Native checks covered the test row's date, title as text, formula, length, image destination and optional keyword. Excel-generated calculation chains were retained and extended on the second append.

## Scope

No actual client post was published. Testing used disposable browser profiles and fictional entries. Existing user browser data was never read. No second physical machine, Safari, Firefox, live website request or actual client publication was tested. The tests cover the supplied template variants. Other protected, filtered or differently structured Excel files can require a separate log or may be rejected.
