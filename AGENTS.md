# AGENTS.md - Cross-model continuation record

This file is the shared entry point for Codex, Claude Code and other coding agents working in this repository. Read it before changing anything, then read the specific phase prompt.

## 1. Read order

1. `AGENTS.md` (this file)
2. `PROJECT-STRATEGY.md`, especially section 7 for the multi-platform plan and the roadmap in section 6
3. `docs/PLATFORM-RESEARCH.md` for verified platform findings and research gaps
4. The current prompt:
   - Phase 1 to Phase 3 are shipped scope records in `PHASE-1-PROMPT.md`, `PHASE-2-PROMPT.md` and `PHASE-3-PROMPT.md`.
   - Phase 4 is planned only. Use `PHASE-4-PROMPT.md` when assigned.
5. `README.md`, `docs/USER-GUIDE.md` and `docs/TEST-RESULTS.md` for shipped behavior and the last verification record

## 2. Repository and current status

- Repository: `https://github.com/premadhikari-dev/gbp-post-planner.git`
- Branch: `main`. Remote: `origin`.
- `PROJECT-STRATEGY.md` and `PHASE-1-PROMPT.md` are local planning files ignored by Git in this workspace because they mention private reference workbook paths. If they are absent in a clone, use `PHASE-4-PROMPT.md`, `docs/PLATFORM-RESEARCH.md`, `README.md` and the tracked docs as the scope. Never move private paths or client names into tracked files.
- Last shipped code commit: `4553fd5` (`Phase 3: photo library, crop controls, policy review, and export`). The planning update for Phase 4 is a later documentation-only change. Check `git log --oneline -5` and `git status --short` first.
- Runtime: Node.js 24, npm, TypeScript 5.9, Vite 7, Vitest 4, Playwright Core with local Chrome or Edge.
- Build output: one portable HTML file per edition, `dist/share/GMB Planner.html` and `dist/owner/GMB Planner - Owner.html`. The share build must remain free of private client data.
- Shipped state:
  - Phase 1: portable planner, GMB calendar, Start a plan website flow, manual profiles, saved plans, fictional starter and demo catalogs, local Excel history import and verified append, backup and restore, filtered CSV.
  - Phase 2: verified facts with source and expiry, deterministic caption drafts, checks and revisions, approved-caption Excel prefill, optional AI writer with schema and evidence validation plus fallback.
  - Phase 3: local photo library, matching and shot lists, browser crop and composition controls, policy review, strict mode, JPG and PNG export with file checks, approval and Change photo, optional concept image mode, approved original photo prefill in Excel and `post.json`.
- Current next scope: Phase 4 weekly multi-platform content planner, planned but not implemented. Do not describe Phase 4 or later phases as shipped.

## 3. Hard constraints

These apply to every phase unless the user explicitly changes them.

- Core work stays offline. Only explicit user-triggered website lookup, the optional caption AI writer and optional concept image generation may use the network in the shipped app. Phase 4 adds no network action. No API keys or provider credentials in source, HTML, storage or backups.
- One portable HTML file per edition. No backend, account system, database, SQLite, IndexedDB, local server or remote sync.
- No Canva work, editable designs or design templates. No Google Business Profile API or automatic publishing. No platform accounts, platform APIs or auto-posting. Copy and paste stays manual.
- Never store copies of loaded Excel history or published rows in browser storage, JSON or a database. Working-plan data such as facts, captions, photos, visuals and weekly packets may live in browser storage and plan backups. Read the loaded workbook only in memory.
- Excel workbooks are the history record for GMB posts. Preserve both primary layouts, the legacy read-only mapping, formulas, links and unrelated parts. The source workbook is never modified. Do not change Excel history layouts for weekly multi-platform posts.
- Keep existing storage keys (`gbp-local-v3-` plus the initial plan ID), plan IDs, brief IDs and existing user data working. New data is optional and older backups must still restore.
- Preserve filtered CSV export, `caption.txt` and `post.json` behavior. `post.json` keeps its exact keys and only gains `image` when an approved exported original image exists. Weekly packet exports use separate file names and schemas.
- Strict mode is on by default for photos. Synthetic concept images are labeled, excluded from strict export and never used for `post.json` or Excel prefill. Phase 4 adds no image selection.
- Share build and tests use fictional data. Never distribute private client names, domains, phone numbers, titles, workbooks or credentials. `private/` is ignored and ignored build outputs and test results must stay out of Git.
- Visible UI copy is free of em dashes and semicolons. Titles and title-like fields are complete sentences without dashes, colons or semicolons. Minimum text size is 10px. Keep existing visual language, focus states and accessible labels.
- Use conventional edits for targeted changes. Do not rewrite unrelated code or docs. Keep changes consistent with surrounding module structure and tests.

## 4. Commands and verification

Run from the repository root on Windows PowerShell unless noted.

| Command | Purpose |
|---|---|
| `npm run check` | TypeScript strict check |
| `npm test` | Vitest unit tests. At Phase 3: 56 tests across 5 files |
| `npm run build` | Share build to `dist/share/GMB Planner.html` |
| `npm run owner` | Owner build when `private/catalog.json` exists |
| `npm run browser` | Phase 1 offline browser smoke test |
| `npm run phase2` | Phase 2 facts and captions browser test |
| `npm run phase3` | Phase 3 photo and export browser test |
| `npm run recovery` | Recovery and backup browser test |
| `npm run excel` | Generated workbook Excel checks |
| `npm run release` | Check, unit test and build |
| `npm run format` | Prettier over source, tests and tools |

For Phase 4, add `npm run phase4` and include it in the full verification run. Private reference workbook fixtures configured through `private/tests.json` may be absent in a clone. Report those owner reference checks as skipped and never put private client names, domains or workbook paths in tracked files. Do not fabricate private fixtures.

## 5. Code map

| Area | Path | Notes |
|---|---|---|
| Entry | `src/main.ts` | Mounts planner, history, backup and restore hooks |
| Planner engine | `src/core/planner/` | Typed dates, stable random, scheduling, rollover and renewal |
| Facts | `src/core/facts/` | Fact candidates, approval, expiry and merge rules |
| Captions | `src/core/captions/` | Deterministic writer, evidence and policy checks, variation checks, AI schema |
| Photos | `src/core/photos/` | Matching, shot lists, crop math, export sizes, photo policy, concept prompt rules |
| History | `src/core/history/` | Publication status, matching, duplicate conflicts |
| Types | `src/core/types.ts` | `Profile`, `Blueprint`, `Brief`, `Plan`, `VerifiedFact`, `CaptionDraft`, `PhotoAsset`, `VisualPlan`, `Store`, `HistoryRow` |
| Browser store | `src/adapters/browser/plans.js` | Current key `gbp-local-v3-<initial plan id>`, normalization, save and quota warning |
| Backup | `src/adapters/browser/backup.ts` | `previewBackup` validation, merge and conflict reporting plus restore preview in `src/main.ts` |
| Excel | `src/adapters/excel/` | Browser XML and ZIP handling, template validation, append verification and comments |
| Optional AI | `src/adapters/ai/` | User-configured OpenAI-compatible caption and image requests |
| Website lookup | `src/adapters/website/reader.js` | Existing optional online analyzer |
| Downloads and images | `src/adapters/browser/download.ts`, `image.ts` | Local download helpers and checked image decode and export |
| UI and CSS | `src/features/`, `index.html`, `src/styles/` | Calendar/posting sheet, Start view, facts, captions, photos, history |
| Release build | `tools/build.mjs` | Vite single-file build and private-data check for the share build |
| Tests | `tests/unit/`, `tests/browser/` | Vitest unit suites and Playwright browser scripts |

Planned Phase 4 modules are listed in `PROJECT-STRATEGY.md` section 7.7 and `PHASE-4-PROMPT.md`. Do not create empty folders for later phases.

## 6. Platform research summary for Phase 4

Full sources, page update dates and verification gaps are in `docs/PLATFORM-RESEARCH.md`. Research date: December 26, 2026.

- Blogger supports posts, comma-separated labels, scheduling, backup and import through Google Takeout `feed.atom` or legacy XML. No body limit was stated on retrieved help pages, so use soft product targets.
- Medium allows up to five topics per post. Its URL import applies a canonical link and backdates the story. A pasted full copy is a duplicate risk. Use a distinct adaptation or tell the user to import.
- Substack is email-first. Its importer supports several platforms and RSS, with recent-post limits on some sources. Tags are editable. Generate a shorter newsletter letter and link out, not a copy of a blog article.
- SlideShare accepts PPT, PPTX, PPSX, POTX, PDF, DOC and DOCX up to 300 MB. Presentations are limited to 300 slides. Upload help showed presentation uploads unavailable at its October 6, 2026 update. Phase 4 produces metadata and a slide outline only.
- Flipboard uses Magazines and link or Note flips with an optional caption. It is a curation channel, not an article body channel.
- Diigo, Mix and Digg are bookmark or link-sharing channels with short copy and tags. Tumblr is optional short-form. Their exact field limits were not all verified, so use soft counters and re-check before release.
- Pinterest and Reddit are deferred to Phase 5. Pinterest needs the approved photo pipeline. Reddit needs per-community rules confirmation and stays off by default.
- Pocket is excluded because its official farewell page says the service shut down.
- Google helpful content, spam and canonical policies favor one owned canonical article plus channel-native derivatives over identical long-form text posted everywhere.

Environment note: `websearch` was unavailable during the research pass (provider payment error), so research came from direct fetches of public official pages. Re-check platform sources before release. Do not rely on search snippets.

## 7. Phase 4 decisions already made

- Add a **Weekly posts** workspace in the same file and top app bar. Keep the product name, file names, package name and storage key during Phase 4. A full rename is deferred.
- One weekly packet per client and Monday to Sunday week, keyed by `YYYY-MM-DD` week start in date-only math.
- Packet core fields: title, context, primary keyword, secondary keywords, targeted page label and URL, approved fact IDs. One channel variant per enabled channel with its own fields, status, approval and manual Used mark.
- Default active channels per client: Blogger, Medium, Substack, Flipboard and Diigo. Available but inactive: SlideShare, Mix, Digg and Tumblr. Preserve variants when a channel is toggled off and on.
- GMB remains the existing planner. The weekly workspace links to matching GMB week posts and opens the posting sheet. It does not create a second GMB caption flow or write weekly rows to Excel.
- Generation is deterministic and offline, with no AI in Phase 4. Existing caption AI stays unchanged. One owned core topic becomes channel-native drafts. Never invent facts, prices, URLs, dates or offers.
- Checks reuse existing policy and variation helpers where possible, with rule IDs, severity, messages, fixes, source links and last-reviewed dates. Only approved variants can be copied or exported.
- Packet exports are separate Markdown and JSON files from approved variants only. `post.json`, filtered CSV and Excel exports stay unchanged.
- Weekly data extends the existing store and plan backup. No second storage key. Older backups still restore.

## 8. Deferred decisions and open questions

- Exact live field limits for Blogger title and search description, Medium title and subtitle, Substack title and subtitle, Flipboard caption, Diigo, Mix, Digg and Tumblr were not all verified. Use product targets and soft counters until checked.
- SlideShare upload availability may change. Do not hardcode a permanent outage claim. Show the last-reviewed note and re-check before release.
- The product name and release file name still say GMB. Renaming is a later product decision and must preserve storage key and backup compatibility if it happens.
- Weekly AI adaptation, batch generation, printable SlideShare assets, Pinterest, Reddit, per-platform CSV or status logs are planned for later phases. Do not pull them into Phase 4 unless the user explicitly expands scope.
- No live platform posting, login or API test exists. Tests use fictional data and local fixtures. Never claim a live upload was tested.

## 9. Handoff checklist for the next agent

1. Run `git status --short` and `git log --oneline -5`. Note any uncommitted user work before editing.
2. Read `PHASE-4-PROMPT.md` and section 7 of `PROJECT-STRATEGY.md` for the assigned phase.
3. Inspect the relevant existing modules and tests before changing code. Preserve IDs and behavior.
4. Implement only the assigned phase scope. Stop at the phase boundary.
5. Add or update unit and browser tests, including zero-network share-build checks and private-data checks.
6. Run the full command set in section 4. Report skipped private reference checks and any untested live provider behavior.
7. Update `README.md`, `docs/USER-GUIDE.md`, `docs/TEST-RESULTS.md`, `PROJECT-STRATEGY.md`, the phase prompt status and this file. Keep screenshots fictional.
8. Do not commit or push private data, backups, keys, `private/`, `test-results/`, workbooks or credentials. Do not force push.
