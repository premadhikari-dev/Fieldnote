# Fieldnote verification

Run `npm run verify` from the project root with Node.js 24 and Chrome or Edge.

| Check | Result |
| --- | --- |
| TypeScript | Passed |
| Unit tests | 161 passed across twelve suites |
| Portable HTML | Share and owner builds passed |
| Chrome headless | Desktop and narrow screen workflows passed |

The quick-start checks cover a fictional offline draft, one-click drafting from saved sites, keyboard actions, title length guidance, copying a target link, platform presets and writing from the idea screen. Simulated batches of 1, 3 and 5 ideas check exact response sizes, topic selection, navigation and saved edits. Unit tests reject repeated ideas, mismatched evidence and incomplete batches.

Coverage includes site analysis, selected platforms, automatic promotion cleanup, model list discovery for five providers, NVIDIA key detection, retry after a temporary server error, backup and restore without keys, owner answers and writing sample (saved, reloaded and used as facts and tone), free and paid model labels, provider detection from key formats, multiple saved keys and models, automatic model selection and quota fallback, saved connection switching, per-model budgets, usage tracking, compact idea prompts, fast Gemini thinking settings for ideas and captions, article structures for Blogger and Medium, the Google-only character counter, the side brief and larger content layout, Google writing styles, saved work, edits, reloads and text export. The browser suite uses fictional business data and simulated website and AI responses. It does not verify live model quality, provider quotas, current prices or publishing.

The browser test saves fictional data under the previous filename, then opens Fieldnote.html in a different directory in the same browser context. It compares all Fieldnote storage entries and reopens saved drafts and remembered model settings. This does not inspect a personal browser profile.

## Studio Pro offline verification

The Studio Pro additions add 81 tests in six files to the 80 pre-existing tests in six classic files, for 161 unit tests in total. The new files are `pro-facts-seo-platforms.test.ts` with 14 tests, `pro-models-and-prompts.test.ts` with 15 tests, `pro-online.test.ts` with 6 tests, `pro-repair-quality-editing.test.ts` with 19 tests, `pro-storage-copy.test.ts` with 10 tests and `pro-transport-queue.test.ts` with 17 tests. The classic suites are `backup.test.ts` with 3 tests, `intelligence.test.ts` with 50 tests, `models.test.ts` with 4 tests, `platforms.test.ts` with 2 tests, `providers.test.ts` with 11 tests and `studio.test.ts` with 10 tests.

| Studio Pro check | Result |
| --- | --- |
| Deterministic benchmark suite | All 17 strict checks passed with 0 network calls attempted and 0 live LLM generation calls |
| Studio Pro browser smoke test | Passed with 0 page errors and 0 HTTP requests in offline browser context |
| Quality probe | 88 of 88 cases passed the gate |
| Stress probe | 640 runs with 0 unexpected failures and 8 expected hotel offer blocks |

The benchmark suite is offline and simulated. It uses a throwing fetch guard, a fixed benchmark date of 2027-01-15 and deterministic local engines. On the recorded run all 40 clean cases passed the gate with mean score 98.35 and minimum score 94. All 80 keyword items kept volume, difficulty and CPC unavailable. Hallucination injection was caught in 24 of 24 cases. JSON repair recovered 20 of 20 expected items from malformed or truncated output and fabricated nothing from the unrecoverable cases. The recorded wall time on that run was 910.32 milliseconds, which varies by host and is excluded from quality metrics.

The browser smoke test drives the portable build with simulated clicks only. It seeds a fictional client, confirms the tone sample never becomes a fact, imports keywords where only imported numbers appear and the rest stay Unavailable, generates an eleven-platform batch through the single Generate content action, saves a section revision, marks a project as posted manually, confirms a session key never reaches storage or backups, verifies six downloaded files, and checks for overflow across all seven tabs and four content subviews at desktop and narrow widths.

Platform documentation and Gemini documentation were retrieved live over HTTPS on 2026-12-29 for citations in `docs/ARCHITECTURE-BLUEPRINT.md`. That retrieval only read help and reference pages. No live Gemini or LLM generation calls were made for Studio Pro. The Local Qwen check and Live Gemini article comparison below are earlier manual tests of the classic app and stay labelled as such.

## Local Qwen check

A manual test used Qwen3-4B Q4_K_M on a local llama.cpp server with fictional profiles. Chrome opened the portable share build and generated an idea, Google update and directory listing for an alterations shop. The print studio test used the production task builders, custom provider and validators for a three-idea batch, Google update, directory listing, Diigo, community post, Flipboard and Blogger. The writing comparison reused a fixed idea so changes in the plan would not change the assignment.

The first model runs exposed incomplete batches, repetitive copy, missing preparation instructions and invented staff actions. The editor now calls out several of these risks. A successful response still needs human fact-checking and editing. The live run is separate from `npm run verify`. It did not use a hosted provider, real client data or a publishing account.

## Live Gemini article comparison

A separate manual run in Brave used the saved Gemini 3.1 Flash-Lite connection in the portable build. Six Blogger exports used a fictional print studio, a fixed proofing question and the same editable brief. The original gave 412 words without standalone headings. The last gave 846 words with five headings, a complete search description and a more concrete opening. A failed intermediate request attempted saved backups. Later runs used the active model only.

Replaying the last export through the final review checks flagged an extra identity document, an unsupported reference to a contract and unclear written approval. The final warning changes were tested by replay, without another live provider call. The copy needs editorial review. This trial does not establish a typical success rate or verify Medium or other providers.

The automated suite separately checks the Gemini request shape, selective article revisions, preserving the first draft, disabling fallback, navigating to a flagged phrase and keeping search descriptions complete.
