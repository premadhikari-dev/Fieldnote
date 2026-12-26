# GBP Post Planner

Plan four weeks of Google Business Profile posts, track ideas by location, and keep a searchable Excel history of what actually went live. Start from a business website address or add a profile manually, approve the facts behind your content, draft captions that stay tied to those facts, review and export local photos, and keep your own final wording in Excel. The planner runs from a single HTML file in your browser. No installation, database or Google account is required for planning.

**[Download the standalone planner](https://github.com/premadhikari-dev/gbp-post-planner/releases/latest/download/GMB-Planner.html)** · [Quick start](docs/USER-GUIDE.md) · [Release notes](https://github.com/premadhikari-dev/gbp-post-planner/releases) · [Test results](docs/TEST-RESULTS.md)

![Start a plan view with a business website address field, saved plans and offline tools](docs/start.png)

Planning documents: [product strategy](PROJECT-STRATEGY.md) · [platform research](docs/PLATFORM-RESEARCH.md) · [Phase 1 prompt](PHASE-1-PROMPT.md) · [Phase 2 prompt](PHASE-2-PROMPT.md) · [Phase 3 prompt](PHASE-3-PROMPT.md) · [Phase 4 prompt](PHASE-4-PROMPT.md). Phase 1, Phase 2 and Phase 3 are shipped. Phase 4, weekly multi-platform posts for Blogger, Medium, Substack, SlideShare, Flipboard and bookmarking sites, is planned and is not in the current download. Cross-model continuation notes are in [AGENTS.md](AGENTS.md).

## Start in five steps

1. Download **GMB-Planner.html** from the latest release and open it in Chrome or Edge. The **Start a plan** view opens first. Enter a public business website address and choose **Analyze & start planning** to review the business name, city, phone, services and trust signals the planner finds, then generate a monthly plan. You can also choose **Add a profile manually** or open the included example plan.
2. The new plan opens on **Posting sheet**. Open **Verified facts** on the posting sheet or **Facts** on a saved plan card. Approve, correct or reject the suggested facts, and add any fact the planner could not find. Captions use approved, unexpired facts only.
3. Choose **Write caption** on any row. The editor shows the internal brief beside an editable title and caption. Use **Regenerate**, **Try another opening**, **Try another angle** or **Shorten**. Review the checks and sources, then approve the caption to lock it. Approved captions can be copied or exported as `caption.txt` or `post.json`. Use **Reopen draft** to make changes.
4. Choose **Add photo** or **Change photo** on a row, in the **Full context + visual** drawer, or from a saved plan card. Upload a JPG or PNG you own or have permission to use. Check the square preview, crop, aspect, format and optional headline, area label, shape, frame or small logo. Confirm rights and visual review, resolve policy notes, export the final file so its size and dimensions are checked, then approve the image. A post without a photo shows a shot list built from its visual brief. Optional concept generation stays off by default and its output is labeled synthetic. Approving or exporting a photo never marks a post Used or Published.
5. Open **Excel history** and select a workbook or create a new one. **Record published post** prefills the approved caption and title when available, plus the approved exported image filename when an approved original image exists. After publishing, confirm the actual date and final wording, choose **Add to history**, then **Save Excel copy**. Drafts never enter Excel, only posts you confirm were published.

![Posting sheet with the plan bar, progress, filters, compact guide and spreadsheet](docs/planner.png)

![Verified facts workspace with pending source-backed facts and approve, edit, reject and delete actions](docs/facts.png)

![Caption editor with the internal brief beside an editable caption draft, checks, sources and approval controls](docs/captions.png)

![Photo review with square crop preview, photo library, visual review flags and policy checks](docs/photo.png)

**Used** tracks work in the posting sheet. **Published** records a confirmed post in Excel. Renewing unused ideas preserves the briefs you marked used. The app flags matching titles and checks for duplicate publication records.

The optional **AI writer** inside the caption editor is off by default. It runs only when you enter a provider endpoint, model and key and choose **Generate with AI**. It sends the brief, approved facts and a few recent opening lines, never the workbook file or unapproved facts. The key stays in the tab and is never included in backups or the HTML.

The optional **concept image** panel inside photo review is also off by default. When you enter an image provider endpoint, model and key and confirm generation, it sends the post visual brief plus approved service names and service areas. It never sends the workbook, uploaded photos, unapproved facts or the API key to the page. Concept output is labeled synthetic, cannot pass strict mode and is never used for `post.json` or Excel history prefill.

## Files and privacy

| Data | Where it lives | How to move it |
| --- | --- | --- |
| Profiles, plans, used marks, verified facts, caption drafts, revisions, photo library and visual plans | Browser storage for the local file | Back up plans to JSON and restore in the same edition. Large photo originals and logos are stored as data in this browser, so storage can fill. Keep your own copies of original files |
| Post history | An in-memory copy of the selected workbook | Save an updated XLSX and transfer it separately |
| Image references | Filenames and links in the workbook | Approved exported image filenames can prefill history. Keep the actual image files and any local images with your own files |
| AI writer and image provider keys | Memory for the open tab only | Enter again after reloading |

The **Compact** layout uses nine columns. **Keyword** adds a keyword field for ten columns. Both include a caption length formula. The importer previews the sheet mapping before use and recognizes a legacy read-only layout. See the [user guide](docs/USER-GUIDE.md) for recovery, unsupported workbooks and duplicate comments.

Core planning, verified facts, template captions, checks, photo review and export, search and Excel operations work offline. The website lookup on the **Start a plan** view is optional and online. It can send public URLs to Jina Reader and Microlink. The optional AI writer sends data only after you configure a provider and confirm the request. The optional concept image action does the same for the visual brief and approved service names and areas only. Verify suggested details before use. The app creates briefs, caption drafts and photo exports, and tracks completed work. It does not publish to Google or create Canva designs.

## Build from source

Use Node.js 24 and npm. From the repository root run

```sh
npm ci
npm run release
```

The release command checks TypeScript, runs the unit tests and writes **dist/share/GMB Planner.html**. Open that file directly. For development, run `npm run dev`. To test the portable file with a local Chromium browser, run `npm run browser`, `npm run phase2`, `npm run phase3`, `npm run recovery` and `npm run excel`. Set `BROWSER_PATH` if Chrome or Edge is installed outside the detected Windows locations.

### Code map

| Area | Responsibility |
|---|---|
| `src/core/planner` | Typed dates, stable shuffle, scheduling, rollover and renewal. The calendar passes in a profile lookup and library builder. |
| `src/core/facts` | Verified fact types, candidate extraction from site review or profile data, expiry and merge rules |
| `src/core/captions` | Deterministic caption writer, evidence and CTA policy checks, variation checks and structured AI response validation |
| `src/core/photos` | Photo matching, shot lists, crop math, aspect sizes, export names, approved image helpers, photo policy checks and concept prompt rules |
| `src/core/history` | Per-location lookup, publication status, duplicate conflicts and reconciliation |
| `src/adapters/excel` | Browser XML parsing, ZIP packaging with fflate, native template creation, comment compatibility and checked append |
| `src/adapters/ai` | Optional user-configured OpenAI-compatible caption and concept image requests with response validation |
| `src/adapters/browser` | Original working-plan behavior under edition-specific storage keys, backup validation, image decode and export checks and file downloads |
| `src/features` | Calendar, post drawer, start view, caption, facts and photo review modals, offline or online profile setup and Excel history UI |
| `src/adapters/website`, `src/adapters/csv` | Existing optional public website reader and filtered export |

TypeScript strict mode covers the new modules and extracted scheduling engine. Retained JavaScript DOM and analyzer modules use `allowJs` during the incremental migration. Excel files never enter working-plan storage. There is no database or application server. The in-memory workbook adapter handles the two supplied primary layouts and a legacy read-only mapping. It preserves package parts outside the selected sheet, its relationships, a native calculation chain if present, and a specifically confirmed duplicate-comment adjustment. Unsupported layouts or protected sheets can require separate-log export. Limits are 32 MB compressed and 90 MB expanded.

## Optional owner checks

A clean clone includes a fictional catalog and tests for both generated workbook layouts. The original planner, private catalogs, workbooks, test downloads and client-specific planning documents stay outside Git. The owner-only compatibility suite runs when its local inputs are present.

- `npm run owner` builds from `private/catalog.json` using the schema illustrated in [the demo catalog](resources/demo/catalog.json). Never distribute the owner build.
- `npm run release:owner` builds both editions. The historical regression suite also needs the original winter planner HTML at the repository root.
- For the original reference tests, `private/tests.json` maps `compact` and `keyword` to the two local workbook paths and `first` and `second` to the matching test location IDs. These tests assume the specific reference datasets described in [the test report](docs/TEST-RESULTS.md).
- With those fixtures installed, run `npm run browser`, `npm run recovery` and `npm run excel`. For native Windows checks, run `tests/native-excel.ps1`, then `node tests/browser/excel-resave.mjs`, then `tests/native-excel.ps1 -SecondPass`. These checks use disposable files in `test-results/`.

When reporting an issue, include the browser version, steps to reproduce and a fictional example. Keep customer data, exported workbooks and backups out of issues and commits.
