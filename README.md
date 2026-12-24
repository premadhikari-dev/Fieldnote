# GBP Post Planner

Plan four weeks of Google Business Profile posts, track ideas by location, and keep a searchable Excel history of what actually went live. The planner runs from a single HTML file in your browser. No installation, database or Google account is required for planning.

**[Download the standalone planner](https://github.com/premadhikari-dev/gbp-post-planner/releases/latest/download/GMB-Planner.html)** · [Quick start](docs/USER-GUIDE.md) · [Release notes](https://github.com/premadhikari-dev/gbp-post-planner/releases) · [Test results](docs/TEST-RESULTS.md)

![Monthly planner showing the fictional example location, progress, schedule and Excel history controls](docs/planner.png)

## Start in three steps

1. Download **GMB-Planner.html** from the latest release and open it in Chrome or Edge. The included business is fictional. Choose **Add profile** to enter your own services and location.
2. Choose **Generate new month** for four Monday and Thursday pairs per location. Each brief includes a title, keywords, writing angle, target page, visual idea and suggested action. Filter the calendar or export the visible rows as CSV.
3. Open **Excel history** and select a workbook or create a new one. After publishing, enter the actual date and final copy. Choose **Save Excel copy**, verify the download and reopen the newest copy next time.

**Used** tracks work in the calendar. **Published** records a confirmed post in Excel. Renewing unused ideas preserves the briefs you marked used. The app flags matching titles and checks for duplicate publication records.

## Files and privacy

| Data | Where it lives | How to move it |
| --- | --- | --- |
| Profiles, plans and used marks | Browser storage for the local file | Back up plans to JSON and restore in the same edition |
| Post history | An in-memory copy of the selected workbook | Save an updated XLSX and transfer it separately |
| Image references | Filenames and links in the workbook | Keep any local images with your own files |

The **Compact** layout uses nine columns. **Keyword** adds a keyword field for ten columns. Both include a caption length formula. The importer previews the sheet mapping before use and recognizes a legacy read-only layout. See the [user guide](docs/USER-GUIDE.md) for recovery, unsupported workbooks and duplicate comments.

Core planning, search and Excel operations work offline. **Analyze a site** is optional and can send public URLs to Jina Reader and Microlink. Verify suggested details before use. The app creates briefs and tracks completed work. It does not publish to Google, generate AI captions or create Canva designs.

## Build from source

Use Node.js 24 and npm. From the repository root run

```sh
npm ci
npm run release
```

The release command checks TypeScript, runs the unit tests and writes **dist/share/GMB Planner.html**. Open that file directly. For development, run `npm run dev`. To test the portable file with a local Chromium browser, run `npm run browser` and `npm run excel`. Set `BROWSER_PATH` if Chrome or Edge is installed outside the detected Windows locations.

### Code map

| Area | Responsibility |
|---|---|
| `src/core/planner` | Typed dates, stable shuffle, scheduling, rollover and renewal. The calendar passes in a profile lookup and library builder. |
| `src/core/history` | Per-location lookup, publication status, duplicate conflicts and reconciliation |
| `src/adapters/excel` | Browser XML parsing, ZIP packaging with fflate, native template creation, comment compatibility and checked append |
| `src/adapters/browser` | Original working-plan behavior under edition-specific storage keys, backup validation and file downloads |
| `src/features` | Calendar, post drawer, offline or online profile setup and Excel history UI |
| `src/adapters/website`, `src/adapters/csv` | Existing optional public website reader and filtered export |

TypeScript strict mode covers the new modules and extracted scheduling engine. Retained JavaScript DOM and analyzer modules use `allowJs` during the incremental migration. Excel files never enter working-plan storage. There is no database or application server. The in-memory workbook adapter handles the two supplied primary layouts and a legacy read-only mapping. It preserves package parts outside the selected sheet, its relationships, a native calculation chain if present, and a specifically confirmed duplicate-comment adjustment. Unsupported layouts or protected sheets can require separate-log export. Limits are 32 MB compressed and 90 MB expanded.

## Optional owner checks

A clean clone includes a fictional catalog and tests for both generated workbook layouts. The original planner, private catalogs, workbooks, test downloads and client-specific planning documents stay outside Git. The owner-only compatibility suite runs when its local inputs are present.

- `npm run owner` builds from `private/catalog.json` using the schema illustrated in [the demo catalog](resources/demo/catalog.json). Never distribute the owner build.
- `npm run release:owner` builds both editions. The historical regression suite also needs the original winter planner HTML at the repository root.
- For the original reference tests, `private/tests.json` maps `compact` and `keyword` to the two local workbook paths and `first` and `second` to the matching test location IDs. These tests assume the specific reference datasets described in [the test report](docs/TEST-RESULTS.md).
- With those fixtures installed, run `npm run browser`, `npm run recovery` and `npm run excel`. For native Windows checks, run `tests/native-excel.ps1`, then `node tests/browser/excel-resave.mjs`, then `tests/native-excel.ps1 -SecondPass`. These checks use disposable files in `test-results/`.

When reporting an issue, include the browser version, steps to reproduce and a fictional example. Keep customer data, exported workbooks and backups out of issues and commits.
