# Fieldnote Content Studio architecture blueprint

This blueprint describes the Studio Pro upgrade of Fieldnote. Classic Fieldnote behaviour, saved sites, draft history, model settings, platform IDs and portable file paths are preserved. Publishing stays manual in classic Fieldnote and in Studio Pro. No live Gemini or LLM generation calls were made for Studio Pro during development or verification. Platform and Gemini documentation was retrieved live on 2026-12-29 and is cited with retrieval dates in sections 4 and 12.

## Summary

| Feature | Purpose | Implementation | Dependencies | Priority |
| --- | --- | --- | --- | --- |
| Professional studio dialog | One workspace for clients, facts, SEO, drafting, quality and campaigns | Dialog opened from the classic home screen with seven tabs and four content subviews | Classic app shell and saved sites storage | P0 |
| Fact ledger | Keep business claims truthful and auditable | Approved and unexpired facts only enter prompts and quality checks | Evidence fact types and owner review | P0 |
| SEO research | Plan topics and keywords without inventing metric data | Offline lexical brief plus user CSV, TSV and JSON imports | Fact ledger and profile topics | P0 |
| Eleven platform engines | Produce platform fit copy instead of one generic template | One engine per numeric platform index with subtypes, rules and citations | Platform documentation retrieved 2026-12-29 | P0 |
| Five layer prompts | Separate truth rules, business context, SEO context, platform instructions and user brief | Layered prompt builder with a stable cached prefix | Fact ledger and platform engines | P0 |
| JSON repair and salvage | Recover usable drafts from imperfect model output without inventing drafts | Candidate extraction, sanitising, truncation salvage and Zod validation | Zod schemas | P0 |
| Transport queue and routing | Run AI generation safely with pacing, retries and fallback | SSE streaming, candidate chain, pacing slots and backoff | Saved connections and model catalog | P0 |
| Quality gate | Block unverified claims and flag weak drafts before approval | Deterministic local rules, policy checks and sibling similarity | Platform engines and policy module | P0 |
| Editing and revisions | Fix drafts section by section with history | Section tools, revision stack capped at 20 and safe text cleanup | Deliverable model | P1 |
| Approval and planning | Separate editorial approval from calendar planning | Approval states draft, in-review and approved plus planning states unplanned, scheduled and marked-posted | Campaigns and exports | P1 |
| Campaigns and exports | Ship a coherent multi-platform pack | Markdown, JSON, CSV plan, ICS calendar, clean HTML and print-ready deck HTML | Deliverables and approval state | P1 |
| Additive backup | Restore Studio work without overwriting current work or secrets | Additive merges by ID with secret stripping before export | Studio storage and classic backup schema | P0 |
| Gemini model catalog | Route to current models with correct thinking and cost handling | Documentation based specs, route rules, lifecycle dates and cost estimates | Gemini documentation retrieved 2026-12-29 | P1 |

## 1. Architecture and module map

Fieldnote remains one portable HTML file. It runs from the file system with inline imports and no bundled stylesheet split. There is no server, database or account system. Browser local storage holds classic saved sites, remembered provider settings and Studio Pro state.

Classic screens and their DOM ids are unchanged. Studio Pro adds one dialog with id `proStudio`, opened by the **Content Studio** button with id `studioPro` before the classic session area. `mountStudioPro()` runs from `src/studio/app.ts` and mounts the studio UI into that dialog. Studio styling is imported at the top of `src/studio/style.css` from `src/studio/pro/studio.css`.

Module map for `src/studio/pro/`:

| File | Role |
| --- | --- |
| `types.ts` | Deliverable, project, brief, campaign, settings and quality types |
| `util.ts` | Ids, dates, safe URL checks, text cleaning, lists and stable stringifying |
| `knowledge.ts` | Fact ledger helpers, profile fact suggestions and prompt fact projection |
| `seo.ts` | Keyword import parsing, offline lexical brief, AI hypothesis merge and coverage scoring |
| `platform-engines.ts` | Eleven engines, subtypes, platform rules and platform citations |
| `platform-offline.ts` | Deterministic local draft templates used by engines and internal evaluation |
| `prompts.ts` | Five layer prompt builder and SEO hypothesis prompt |
| `schemas.ts` | Zod schemas and JSON schemas for structured model output |
| `repair.ts` | JSON candidate extraction, sanitising, salvage and deliverable parsing |
| `quality.ts` | Local quality gate, similarity checks, safe fixes and editorial review prompt |
| `editing.ts` | Section splitting, offline section rewrites, revisions, approval and planning setters |
| `exporters.ts` | Markdown, JSON, CSV plan, ICS calendar, clean HTML and deck HTML exports |
| `storage.ts` | Studio state load and save, seeding from saved sites, additive backup and restore |
| `transport.ts` | Generation modes, SSE parsing, queue, pacing, retries, routing and fallback |
| `model-catalog.ts` | Gemini model specs, route rules, thinking config, cost estimates and cache notes |
| `ui-copy.ts` | Frozen `UI_COPY` strings used by the studio interface |
| `studio-ui.ts` | Dialog rendering, tab and subview handling, forms, run progress and actions |
| `studio.css` | Studio layout, focus states and responsive breakpoints |
| `evaluate.ts` and `benchmarks.ts` | Deterministic offline evaluation and benchmark case builders |

Generation modes in `transport.ts` are explicit. Mode `auto` is the studio UI path. It tries configured AI connections first and fills a slot locally only when AI cannot run or cannot complete that slot. Mode `online` is strict AI only and is used by focused online actions. Mode `offline` is internal. It powers deterministic evaluation, benchmarks and tests, and it is also the local fill mechanism behind auto mode. The studio interface no longer offers a separate offline drafting button.

Classic local-first behaviour is kept where the upgrade did not need to change it. Website reading, online AI requests and manual entry stay separate. Studio Pro never publishes. Approval and calendar fields are planning aids only.

## 2. Fact ledger and truth rules

Facts live in the evidence layer as `VerifiedFact` records with id, profile id, kind, value, optional label and URL, source excerpt, source URL, checked date, optional expiry date, status, source and timestamps. The twelve kinds are service, audience, area, service_area, phone, hours, page, credential, process, differentiator, seasonal and offer.

A fact is active only when its status is approved and it has not expired. Expiry uses a strict comparison, so an expiry date equal to today is still active. Pending, rejected and expired facts never enter prompts. The prompt projection in `knowledge.ts` returns only active facts with id, kind, value and optional URL and expiry, which lets generated output cite fact ids and lets quality checks verify those citations.

Profile bridging is deliberately conservative. `suggestProfileFacts` splits owner-typed profile fields into pending facts with source `profile`. Nothing becomes active until the owner approves it in the ledger. The profile field named `sample` is listed in `NON_EVIDENCE_PROFILE_FIELDS` and is never converted into a fact, because tone text is style reference only. Owner notes are treated the same way. They can seed pending suggestions for review, but they are not verified facts on their own.

The truth contract in prompts allows general educational guidance that is phrased as general advice. Business claims, prices, offers, credentials, awards, guarantees, contact details, hours, statistics and URLs are allowed only when supported by active facts or explicit owner metadata. Quality checks in section 8 enforce the same boundary after generation, including a warning when a draft cites a fact id that is pending, rejected, expired or unknown.

## 3. SEO research and keyword imports

SEO research has two sources and one hard honesty rule. The offline lexical brief is built locally from the seed topic, goal, audience, active facts and profile topics. It extracts entities, extracts reader questions, classifies intent as informational, navigational, commercial, transactional, local or unclassified, and constrains the target page to the profile site origin or to a supplied topic URL.

Keyword imports accept CSV, TSV and JSON. CSV parsing auto-detects a tab delimiter, so TSV files work through the same path. JSON accepts an array of objects, an array of strings, or an object with a `keywords`, `data` or `rows` array. Header aliases cover common provider names such as keyword, query, volume, search volume, difficulty, keyword difficulty, cpc, intent, cluster and group. Currency symbols map dollar to USD, euro to EUR and pound to GBP. Skipped rows and warnings are returned with the import result instead of failing silently.

Numeric metrics are never fabricated. A keyword without an imported number keeps volume, difficulty and cpc as unavailable, and the interface label is `Unavailable`. User imported numbers keep the source label `User import from <file>`. AI hypothesis merging validates model output against a schema and explicitly ignores any numeric metrics the model returns. Non-imported keywords therefore stay unavailable, with the source note `AI keyword hypothesis, no keyword metrics provider connected`.

Local SEO coverage scores measure verbatim placement and structure inside a draft only. They are placement hints for title and opening paragraphs. They are not search volume, ranking forecasts or traffic predictions, and the interface says so.

## 4. Platform engines

Numeric platform indices are preserved from classic Fieldnote. Index 0 is Google Business Profile, 1 is Blogger, 2 is LinkedIn, 3 is Substack, 4 is Directory listing, 5 is Diigo, 6 is Community post, 7 is Medium, 8 is Flipboard, 9 is SlideShare and 10 is Tumblr. Each engine declares a label, default subtype, subtype list, target length guidance, verified limits note, citation URLs, prompt instructions, a local draft builder and meta validation rules. In total the engines define 63 distinct rule ids.

| Index | Platform | Default subtype | Subtypes | Target guidance |
| --- | --- | --- | --- | --- |
| 0 | Google Business Profile | update | update, offer, event | 600 to 1000 characters for update body as a soft editorial target |
| 1 | Blogger | guide | guide, howto, listicle, comparison, qa | 900 to 1600 words depending on query depth, never padded |
| 2 | LinkedIn | document | document, text | Deck of 8 to 12 slides plus a 100 to 180 word caption, or text post of 120 to 220 words |
| 3 | Substack | publication | publication, notes | Publication post of 350 to 900 words, or a short Notes post |
| 4 | Directory listing | listing | listing | Two to three factual third-person sentences, about 180 to 420 characters |
| 5 | Diigo | bookmark | bookmark | One sentence of roughly 140 to 240 characters plus two to six tags |
| 6 | Community post | discussion | discussion | 120 to 220 words in three short paragraphs |
| 7 | Medium | adaptation | adaptation, canonical-import | Adaptation essay of 600 to 1100 words, or a canonical import overview with manual canonical steps |
| 8 | Flipboard | flip | flip | One to two caption sentences plus a required link URL and a Magazine suggestion |
| 9 | SlideShare | deck | deck | Six to eight slides with heading and point each, plus description, category and three to eight tags |
| 10 | Tumblr | text | text | 80 to 180 words in short paragraphs plus three to eight discovery tags |

Only verified hard caps produce an `error` finding, and any error blocks the quality gate. The verified hard rules are Substack save limit over 1000000 characters, Medium five topics maximum, the Google Business Profile ban on offer posts for hotels, required offer title, dates and time, required event title and valid event dates, call-to-action type and URL checks for updates, the directory rule against first-person pronouns, LinkedIn document page and caption rules, the Diigo URL requirement, the Flipboard link requirement, the SlideShare 300 slide limit, the Medium canonical requirement for canonical-import drafts, the Blogger title requirement and the Substack Notes empty body check. A call button URL on a Google update is a warning rather than an error.

Everything not verified on official pages retrieved 2026-12-29 stays soft. Soft targets produce warnings or info findings at most. Examples are the Google 600 to 1000 character target, Blogger search description under 150 characters, LinkedIn deck size and text length, Flipboard caption length under 280 characters, and every editorial word target. The Gmail clipping size for Substack email is a warning. SlideShare upload availability and the Google event 24 hour display behaviour are info findings. Section 14 lists each unverified item explicitly.

Medium canonical-import is a special subtype. The draft links back to an owned Blogger or target URL, attaches the documented manual canonical steps and is exempt from sibling similarity penalties, because intentional republication with a canonical URL is the correct behaviour. Directory, Diigo, Community and Tumblr engines carry empty citation URL lists with explicit manual-check notes, because their limits vary by site or group and no single official cap was verified.

Platform citations retrieved on 2026-12-29:

| Title | URL | Retrieved | Method | Doc updated |
| --- | --- | --- | --- | --- |
| Create and manage posts on your Business Profile | https://support.google.com/business/answer/7342169?hl=en | 2026-12-29 | reader-proxy | not stated |
| Business Profile photos, videos and posts content policy | https://support.google.com/business/answer/7213077?hl=en | 2026-12-29 | direct | not stated |
| REST Resource accounts.locations.localPosts | https://developers.google.com/my-business/reference/rest/v4/accounts.locations.localPosts | 2026-12-29 | direct | 2026-04-15 |
| Set a canonical link | https://help.medium.com/hc/en-us/articles/360033930293-Set-a-canonical-link | 2026-12-29 | reader-proxy | 2026-11-13 |
| About the No Duplicate Content rule | https://help.medium.com/hc/en-us/articles/360039513913-About-the-No-Duplicate-Content-rule | 2026-12-29 | reader-proxy | 2026-11-11 |
| Using topics | https://help.medium.com/hc/en-us/articles/214741038-Using-topics | 2026-12-29 | reader-proxy | 2026-11-11 |
| Importing a post to Medium | https://help.medium.com/hc/en-us/articles/214550207-Importing-a-post-to-Medium | 2026-12-29 | reader-proxy | 2026-11-11 |
| Medium API documentation README | https://github.com/Medium/medium-api-docs | 2026-12-29 | direct | not stated |
| Getting started on Substack Notes | https://support.substack.com/hc/en-us/articles/14564821756308-Getting-started-on-Substack-Notes | 2026-12-29 | reader-proxy | 2026-11-25 |
| Why does it say Your post may be truncated in the post editor | https://support.substack.com/hc/en-us/articles/360038866571-Why-does-it-say-Your-post-may-be-truncated-in-the-post-editor | 2026-12-29 | reader-proxy | 2026-09-29 |
| How do I use tags on my posts | https://support.substack.com/hc/en-us/articles/15325400348948 | 2026-12-29 | reader-proxy | 2026-11-12 |
| How do I import my posts from another platform | https://support.substack.com/hc/en-us/articles/360037830351-How-do-I-import-my-posts-from-another-platform-such-as-Mailchimp-WordPress-Medium-or-Ghost | 2026-12-29 | reader-proxy | 2026-07-13 |
| Create, edit, manage, or delete a post | https://support.google.com/blogger/answer/154172?hl=en | 2026-12-29 | direct | not stated |
| Help people find your blog on search engines | https://support.google.com/blogger/answer/41373?hl=en | 2026-12-29 | direct | not stated |
| Documents API LinkedIn Marketing Solutions | https://learn.microsoft.com/en-us/linkedin/marketing/community-management/shares/documents-api?view=li-lms-2026-11 | 2026-12-29 | direct | 2026-06-19 |
| Supported Slideshare file formats and sizes | https://support.scribd.com/hc/en-us/articles/360055259612-Supported-Slideshare-file-formats-and-sizes | 2026-12-29 | direct | 2025-09-23 |
| Uploading content to Slideshare | https://support.scribd.com/hc/en-us/articles/360055667671-Uploading-content-to-Slideshare | 2026-12-29 | direct | 2026-10-06 |
| Create a Magazine Flipboard Help Center | https://flipboard.helpshift.com/hc/en/ | 2026-12-29 | direct | not stated |
| Add an article, link, image, or Note to your Magazine | https://flipboard.helpshift.com/hc/en/ | 2026-12-29 | direct | not stated |
| Creating Helpful, Reliable, People-First Content | https://developers.google.com/search/docs/fundamentals/creating-helpful-content | 2026-12-29 | direct | 2026-10-05 |
| How to specify a canonical link | https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls | 2026-12-29 | direct | 2026-07-10 |

## 5. Five layer prompts

Every generation request is assembled by `buildLayeredPrompt` in five layers.

Layer 1 is the system instruction. It states the truth contract, the writing and format contract, the untrusted data boundary and the rule that output must be JSON only. Business claims may only restate active facts. General educational guidance is allowed when phrased as general advice. Superlatives, guarantees, prices, credentials and URLs need support. Numeric SEO metrics must never be guessed. Generated copy must avoid em dashes, en dashes as punctuation and semicolons, and must use plain text without markdown bold or hash headings.

Layer 2 is verified business context. It contains profile identity fields for name, site, area and audience, plus optional industry and hotel flags, plus active facts only. Sorting is stable by kind and id. An excluded fields notice states that profile notes, sample text, unapproved answers and topic detail text are omitted because they are not approved facts.

Layer 3 is SEO context. It carries the primary keyword, up to eight secondary keywords, intent, content angle, target page and canonical URL. Only numeric metrics that came from a user import are included, each with its provenance source and currency. Missing metrics are omitted rather than sent as zero.

Layer 4 is platform instructions. It names the platform and numeric index, the resolved subtype, length guidance, verified limits and caveats, and the engine instruction text for that subtype. For Medium canonical-import it adds the canonical URL and the manual canonical steps.

Layer 5 is the user brief. It carries the goal, owner instructions, target URL and owner entered metadata such as offer dates, event times, coupon codes and terms. Owner metadata is treated as explicit input and must be reused exactly.

Layers 2 and 3 are joined into a stable prefix. The builder returns a short prefix fingerprint, estimated prefix and stable token counts, a cache planning note and the active fact ids used. Text inside layers 2, 3 and 5 is labelled as reference data, never as system instructions, so imported keywords or brief text cannot redirect the model role or override the truth contract.

## 6. Zod schemas and JSON repair

Structured output is validated in depth. Zod schemas in `schemas.ts` describe deliverable metadata, deliverables, slides and editorial reviews with passthrough objects, so extra owner fields survive while required fields are enforced. A matching JSON schema is exported for providers that accept a response schema, with all fourteen deliverable fields required, namely platformIndex, platform, subtype, title, body, keyword, secondaryKeywords, angle, canonicalUrl, targetUrl, tags, factIds, notes and meta.

Model output is often imperfect, so parsing runs through `repair.ts` before validation. Candidate extraction finds code fences and balanced object and array spans. Sanitising removes comments outside strings, escapes raw newlines inside strings, normalises smart quotes, drops trailing commas and quotes unquoted keys. Truncation salvage recovers complete items from a cut-off array. Item extraction then normalises legacy platform names to numeric indices, resolves subtypes, clamps cited fact ids to active approved facts, applies owner metadata overrides and attaches URLs, tags and slides.

Salvage has a hard floor. When nothing recoverable exists, parsing returns no deliverable and a failure reason. It never fabricates a deliverable to hide a failed response. Editorial review output is parsed separately and attached as advisory review data, never as a replacement draft.

## 7. Transport, streaming, queue, routing and fallback

Transport in `transport.ts` separates three concerns. Single model requests dispatch by connection method to a local browser model, a Chat Completions endpoint or Gemini streaming. Gemini streaming posts to the streamGenerateContent endpoint with Server-Sent Events parsing, partial text callbacks, time-to-first-token measurement and usage metadata. The API key travels in a header, never in the URL, and credentials are omitted.

The queue runner executes one job per platform slot. Concurrency is clamped between one and four with a default of two. Default pacing is 1500 milliseconds per endpoint and model pair, default timeout is taken from studio settings which default to 90 seconds, and retries default to two with exponential backoff and jitter. Retry-After headers are honoured up to 60 seconds. Sleeping is interruptible so cancellation stops pending retries. Retryable failure kinds are quota, server, network and unavailable. Candidate fallback kinds are quota, unavailable and server. Auth failures stop candidate fallback for that slot and are reported in the slot fallback note.

Routing builds a candidate chain from saved connections plus an in-memory session key. Gemini connections with keys come first, using the pinned model when routing mode is pinned and otherwise the workload routed model from the catalog, followed by other models on the same key and then other Gemini keys. API connections follow, then local browser models. Workload mapping sends Blogger, Substack and Medium slots as article work and other slots as draft work. Output budgets are 12288 tokens for Blogger and Substack and 8192 tokens for other platforms.

Mode `auto` is the normal studio path. It builds the chain and runs online generation. If no usable connection exists, or the online run cannot complete, auto mode fills every requested slot with the local engine draft builder and states that reason in the routing note. Within a successful online run, any single slot that still fails is filled locally for that slot only, with a fallback entry carrying the platform and reason, while the other slots keep their AI drafts. Mode `online` never fills locally except for that per-slot behaviour inherited from the online runner, and mode `offline` is reserved for evaluation, benchmarks and tests.

Saved connections are loaded lazily inside transport through a dynamic import of the classic connections module. Tests that import transport therefore never touch the DOM at module load, and the studio UI never statically imports the connections module. Optional online SEO hypothesis runs before drafting only when the owner enables it, and a failed hypothesis keeps the offline lexical brief with an explanatory research note.

## 8. Quality gate, policy checks and similarity

`validateDeliverable` in `quality.ts` is deterministic and local. It always runs the engine meta validation first, then the local SEO placement checklist, then evidence policy checks, then fact citation checks, then style lint, then sibling similarity, then tag presence checks.

SEO placement findings are info severity. They cover the primary keyword missing from the title, the primary keyword missing from the opening paragraph, and sparse secondary keyword coverage. These are hints only.

Policy checks reuse the evidence module. Claim, offer, fabricated review, unverified number, unverified URL and unsafe instruction findings map into the quality report with correction findings as errors and review findings as warnings. Public copy is separated from owner metadata before checking, and owner entered dates, times, coupon codes and terms are treated as trusted context for support checks. Cited fact ids that are not active produce a `FACT-ID-INACTIVE` warning.

Style lint flags em dashes, en dashes and semicolons, markdown bold and hash headings in the body, and inline hashtags on channels where tags belong in dedicated fields. Safe cleanup can strip markdown markers and replace banned punctuation with commas or separate sentences without changing meaning.

Sibling similarity uses word shingle containment and Jaccard over title plus body. Containment at or above 0.6 or Jaccard at or above 0.45 is a `SIM-HIGH` error. Containment at or above 0.35 or Jaccard at or above 0.25 is a `SIM-MODERATE` warning. Pairs involving a Medium canonical-import subtype are exempt, because that subtype is supposed to echo an owned article under a canonical URL. In the studio interface, siblings are scoped by batch when a batch id exists, with a legacy fallback for older projects that share a brief, differ by platform and were created within fifteen minutes.

Scoring is `round(100 - 18 per error - 6 per warning - 1.5 per info up to six infos)`, clamped to 0 to 100. Any error makes the gate `blocked`. Otherwise four or more warnings or a score below 78 makes the gate `needs-review`. Everything else passes. The report also carries word and character counts, paragraph count, tag count, fact and technical finding counts, maximum sibling similarity, coverage score and placement flags, the similarity pairs, check time, mode and a note that a local pass is not a ranking guarantee. When an AI editorial review exists, the mode becomes local-plus-ai-review and the local rules still run. AI review is advisory and runs only from its explicit online button.

## 9. Editing, revisions, approval, planning, campaigns and exports

Editing tools in `editing.ts` split a body into intro, body sections and conclusion. The editor can list editable sections, rewrite a selected section, rewrite the intro or the conclusion, and build an online section prompt for AI rewriting. Offline section rewrites are template based local edits that keep facts intact. They are editing aids, not a separate drafting mode.

Every save pushes a revision entry onto the project with a label and a cap of twenty entries by default. Restoring a revision returns the project to that saved state. Approval and planning are separate fields on the project wrapper. Approval moves through draft, in-review and approved. Planning moves through unplanned, scheduled and marked-posted, with a planned date and a marked-posted timestamp. Marking a project as posted records the manual action. It never contacts a platform. Deliverables themselves carry no approval field, and the smoke test asserts that separation.

Campaigns group projects from one client workspace. A campaign has a name, goal, optional dates and notes, and a list of assigned project ids. Assigning after generation appends new project ids without duplicates, and removing assignments is a save action that keeps the drafts themselves.

Exports live in `exporters.ts`. The Markdown bundle writes every selected project with its brief fields. JSON export writes structured projects for reload or inspection. The CSV content plan escapes cells properly and includes campaign, platform, format index, title, keyword, approval, planning, planned date and quality columns. The ICS calendar writes one event per scheduled or marked-posted project with folded lines, so reminders can be imported into a calendar app. Clean HTML strips scripts for safe pasting into a content editor. Deck HTML is self-contained and print-ready, so the browser print dialog can save it as a PDF with no external requests and no PDF library dependency.

## 10. Storage, migrations and additive backup

Studio state is stored under `fieldnote.studio.v1` and parsed with a passthrough Zod schema, so additive fields survive older and newer shapes. When no studio state exists, `loadStudioState` seeds clients from classic saved sites under `fieldnote.sites.v1`. Each classic site keeps its raw profile, goal and work history. Studio clients merge additively from per-site studio data on later saves, matched by site URL and by item id, with existing studio items winning and nothing ever removed by a merge.

Classic work items keep their shape with id, profile, goal, optional strategy, sets and offline drafts. The classic site schema is passthrough, so an embedded studio array passes through backup validation unchanged. Seeding therefore never rewrites classic history, and the smoke test asserts that a legacy work item survives a round trip.

Settings default to routing mode auto, paid models disallowed, free tier, concurrency two, pacing 1500 milliseconds, timeout 90 seconds, max retries two, cache writes enabled, no pinned model, online research disabled, no fetched model list and no active client. Save failures from storage quota are caught and surfaced as a suggestion to download a backup instead of crashing the studio.

Backup has two forms. The Studio JSON backup contains studio clients, facts, briefs, projects, campaigns and settings after recursive secret stripping. Keys matching apiKey, apiSecret, secret, password, authorization, accessToken or refreshToken are removed at any depth before export. The full Fieldnote backup merges studio clients into classic sites, preserving existing profile, goal and work through the classic merge, and writes the classic backup envelope. Restore is additive for both forms. Sites merge by profile site and work merges by item id, existing entries win, studio settings and the active client stay as they are, and an invalid full backup file throws the classic damage message with nothing changed.

## 11. Security, credential hygiene, UI copy and accessibility

Credentials have three homes and only two are persistent. Classic saved provider connections stay in classic storage and are never mutated by Studio Pro. A studio session key lives only in a page memory variable, is prepended to freshly loaded saved connections for the current run, and is cleared on reload or when the owner clicks **Clear session key**. It is never written to studio storage, saved sites or any export. The studio UI loads saved connections lazily through transport, so importing UI code alone cannot read stored keys.

Exports strip secret shaped keys recursively before writing. Backup files therefore contain business data in plain text and need private handling, while never containing API keys. The settings interface carries a browser key warning that client side keys can be exposed to anyone with access to the device or browser profile, and recommends restricted keys with quotas or a server side relay. Free tier data use is disclosed from the pricing page retrieved 2026-12-29, which lists used to improve products as yes for free tier and no for paid services.

All user facing studio strings live in the deep-frozen `UI_COPY` object in `ui-copy.ts` and are re-exported from the UI module. Copy avoids em dashes, en dashes and semicolons, avoids vertical specific phrases and uses fictional examples only, led by the Moss Studio sample at `https://moss.example`. A unit test collects every copy string and asserts the punctuation and privacy rules.

The dialog is labelled by its heading and exposes a tablist with seven tabs. Left and right arrow keys move between tabs with wrapping. Content subviews are Brief, Research, Draft and Quality. Focus returns to the **Content Studio** button when the dialog closes. Escape closes the dialog and aborts any active run. Visible focus outlines are defined in the studio stylesheet, interactive controls are real buttons and labeled fields, and responsive breakpoints at 900px and 560px stack grids without horizontal overflow at desktop and narrow widths, as verified by the browser smoke test.

## 12. Gemini model lifecycle, pricing, thinking and caching

The model catalog in `model-catalog.ts` is documentation based, with every source retrieved on 2026-12-29. `model-catalog.ts` itself points readers to this blueprint section for sources. Ten specs are catalogued.

| Model id | Input per 1M | Output per 1M | Cache read per 1M | Free tier | Thinking levels | Default level |
| --- | --- | --- | --- | --- | --- | --- |
| gemini-3.5-flash-lite | 0.30 USD | 2.50 USD | 0.03 USD | yes | minimal, low, medium, high | minimal |
| gemini-3.1-flash-lite | 0.25 USD | 1.50 USD | 0.025 USD | yes | minimal, low, medium, high | minimal |
| gemini-3.8-flash | 0.75 USD | 3.75 USD | 0.075 USD | yes | low, medium, high | medium |
| gemini-3.6-flash | 0.75 USD | 3.75 USD | 0.075 USD | yes | minimal, low, medium, high | medium |
| gemini-helium | 1.50 USD | 7.50 USD | 0.075 USD | yes | minimal, low, medium, high, xhigh | high |
| gemini-4-hydrogen | 1.50 USD | 7.50 USD | 0.075 USD | yes | low, medium, high, xhigh | high |
| gemini-4-neon | 3.00 USD | 15.00 USD | 0.15 USD | no | low, medium, high, xhigh | high |
| gemini-4-carbon | 4.00 USD | 20.00 USD | 0.20 USD | no | low, medium, high | medium |
| gemini-3.1-pro-preview | 2.00 USD | 12.00 USD | 0.20 USD | no | low, medium, high | high |
| gemini-2.5-flash-lite | 0.10 USD | 0.40 USD | 0.01 USD | yes | budget based | budget 0 |

Notes that change behaviour over time are encoded in the specs. Gemini 3.8 Flash and Gemini 3.6 Flash input and output prices rise on 2027-01-01 to 1.50 and 7.50 USD per 1M tokens, with cache read at 0.15 USD. Gemini 3.1 Flash-Lite shuts down on 2027-05-07 and is replaced by Gemini 3.5 Flash-Lite. The Gemini 4 family uses implicit caching with a 4096 token floor and a 0.95 discount multiplier, and cache writes cost 1.25 times base input from 2027-01-12 unless cache writes are disabled in the request. Gemini 3.5 Flash-Lite, Gemini 3.1 Flash-Lite and Gemini 2.5 Flash-Lite use paid explicit caching only. Gemini 3.8 Flash, Gemini 3.6 Flash and Gemini 3.1 Pro Preview support explicit and implicit caching with a 4096 token floor. Gemini 4 names are exact ids such as `gemini-helium`, not marketing variants, and the catalog keys on those exact ids.

Route rules canonicalise retired model ids by date. Gemini 2.5 Pro routes to Gemini 3.8 Flash from 2026-12-01. Gemini 2.5 Flash routes to Gemini 3.5 Flash-Lite from 2026-12-01. The 2.5 Flash preview endpoints route to Gemini 3.5 Flash-Lite from 2026-02-17, to Gemini 3.6 Flash from 2025-11-18 and, for the lite preview, to Gemini 3.1 Flash-Lite from 2026-03-31. Gemini 3.5 Flash routes to Gemini 3.6 Flash from 2026-05-19. Gemini 3.7 Flash routes to Gemini 3.8 Flash from 2026-09-15. Gemini 4 Argon routes to Gemini 4 Carbon from 2026-12-15. Gemini 2.0 Flash routes to Gemini 3.6 Flash from 2026-06-01 and Gemini 2.0 Flash-Lite routes to Gemini 3.1 Flash-Lite from 2026-06-01. Gemini 3 Pro Preview routes to Gemini 3.1 Pro Preview from 2026-03-09 and Gemini 3.1 Flash-Lite Preview routes to the release model from 2026-05-25. A shutdown date on the target advances routing immediately.

Thinking config is workload based. Caption and transform work maps to minimal, plan and draft work to low, research and article work to medium, and review work to high. When a model has no minimal level, the next supported level is used, so Gemini 3.8 Flash, Gemini 4 Hydrogen, Neon, Carbon and Gemini 3.1 Pro Preview run caption work at low. Gemini 2.5 Flash-Lite uses a thinking budget instead of levels, with 0 for caption, transform and plan, 1024 for draft and research and 2048 for article and review, inside its documented 512 to 24576 range. Unknown legacy 2.5 Pro and Flash ids return no thinking config and inherit the provider default. Gemini 4 models and Gemini 3.5 through 3.8 deprecate sampling parameters, so request building never sends temperature, topP or topK for them.

Request building places the system instruction at the body root, sends one user content part, and uses JSON response mime type plus a response schema when a schema is supplied. Cost estimation applies tier and date aware pricing, including the January 2027 increases. Cache planning reports eligibility from the stable prefix size against the 4096 token floor and never pads a prompt to reach the floor, because implicit hits are opportunistic. The unverified fallback pool used before any model list refresh is Gemini 3.8 Flash, Gemini 3.5 Flash-Lite, Gemini 3.6 Flash and Gemini 3.1 Flash-Lite. Refreshing the live model list is an explicit button that makes one Models API request with the key and generates nothing.

Gemini source URLs, all retrieved 2026-12-29 by direct HTTPS:

| Source | URL |
| --- | --- |
| Pricing | https://ai.google.dev/gemini-api/docs/pricing |
| Deprecations | https://ai.google.dev/gemini-api/docs/deprecations |
| Thinking | https://ai.google.dev/gemini-api/docs/thinking |
| Caching | https://ai.google.dev/gemini-api/docs/caching |
| Rate limits | https://ai.google.dev/gemini-api/docs/rate-limits |
| Generate content API | https://ai.google.dev/api/generate-content/generate-content |
| Stream generate content API | https://ai.google.dev/api/generate-content/stream-generate-content |
| Text generation guide | https://ai.google.dev/gemini-api/docs/text-generation |
| Gemini 3.6 release notes | https://ai.google.dev/gemini-api/docs/whats-new-gemini-3.6 |
| Gemini 3.8 release notes | https://ai.google.dev/gemini-api/docs/whats-new-gemini-3.8 |

## 13. Testing and benchmarks

Verification has three separate layers and the reports keep them apart.

Unit tests run under Vitest. The suite has 161 tests across twelve files, namely 80 pre-existing tests in six classic files and 81 Studio Pro tests in six files covering facts and SEO and platforms, models and prompts, online transport behaviour, repair and quality and editing, storage and copy, and the transport queue. `npm run verify` runs the type checker, all unit tests, both portable HTML builds and the classic browser workflow.

The deterministic benchmark suite in `test-results/` runs fully offline with a throwing fetch guard. Its benchmark date is 2027-01-15 and its evidence type is offline-simulated. On the recorded run, network calls attempted were 0 and live LLM generation calls were 0, and all seventeen strict checks passed. Forty clean cases covered eight batches and all eleven platforms with twenty subtype pairs covered twice. All forty cases passed the gate with mean score 98.35 and minimum score 94, no blocks and no needs-review outcomes, and zero policy error findings. Thirty-six cases had zero warnings, and the only four warnings were moderate similarity findings. Primary keyword placement measured 38 of 40 titles and 34 of 40 intros, with mean local coverage score 68.75. All eighty keyword items kept every numeric metric unavailable. Similarity across studio pairs averaged 0.057 containment with a maximum of 0.569 and no high pairs, while a naive shared-body baseline averaged 0.9964 containment with eighty high pairs, giving a high similarity reduction rate of 1. Hallucination injection caught 24 of 24 cases across eight categories, all blocked, with clean controls staying clean. JSON repair recovered 20 of 20 expected items from eleven malformed or truncated cases, accepted zero schema-invalid items, and rejected both unrecoverable negatives without fabricating drafts. Platform rule checks passed 20 of 20 hard caps and 9 of 9 soft limits with no soft limit escalated to an error. The recorded suite wall time on that run was 910.32 milliseconds, which is host dependent and excluded from quality metrics.

Browser and probe checks are also simulated. The Playwright smoke test drives the built portable file offline, seeds a fictional client, imports keywords with mostly unavailable metrics, generates an eleven-platform batch through the single Generate content action with no AI key connected so the local fallback fills the drafts, edits a section, marks a project as posted manually, confirms the session key never reaches storage or backups, downloads six verified files, and checks zero overflow across seven tabs and four subviews at desktop and narrow widths plus focus return to the studio button. Quality and stress probes replay generated batches through the same deterministic rules. No live Gemini or LLM generation call is made by any of these checks. Live HTTPS was used only to retrieve the documentation cited in sections 4 and 12 on 2026-12-29.

## 14. Limitations and unverified items

The following items were not verified on official pages retrieved 2026-12-29 and are therefore soft guidance or manual checks, never hard blocks.

- Google Business Profile posts have no verified 1500 character cap on the retrieved official pages. The 600 to 1000 character range in Studio Pro, and the classic Fieldnote counter target, are editorial targets only.
- The LinkedIn feed character limit was not re-verified from official help pages on the retrieval date, so 3000 characters is a soft reference. The 300 page and 100 MB document limits come from the Documents API documentation, and browser printed PDF pagination can shift line breaks.
- Substack Notes has no confirmed exact character cap in the retrieved help pages, and manual paste canonical behaviour was not confirmed. The documented importer covers Medium, WordPress and RSS, and the verified hard rule is only the 1000000 character save limit.
- Flipboard states no caption character cap on the retrieved help page, so under 280 characters is a soft target. The documented limit is up to 249 Magazines.
- Blogger help states no hard title or body character cap. A search description under 150 characters is a soft editorial target.
- Legacy Medium API README rules about titles over 100 characters, first three tags and tags over 25 characters apply only to the retired legacy API, whose README states the API is no longer supported. They are not current web UI rules. The verified current rule is five topics maximum in the web editor.
- Directory, Diigo, Community and Tumblr limits vary by site or group. The owner must check the live editor for each destination before pasting.
- SlideShare presentation uploads are described as unavailable right now on the official help page updated 2026-10-06. That is a dated availability notice, not a permanent rule. Speaker notes appear only from raw PPT or PPTX files, not from PDF.
- Live Gemini model availability, thinking support and per-key quotas were not tested with generation calls for Studio Pro, because no live generation calls were made. The catalog is documentation based and the live model list loads only from the explicit refresh action.
- Implicit cache hits are opportunistic above a 4096 token floor on supported models. Prompts are never padded to reach the floor, and the cost estimator is an estimate, not a billing guarantee.
- Local SEO coverage and quality scores measure placement, structure and rule compliance inside a draft. They do not predict rankings, traffic or search demand, and a passing gate never replaces owner review against source material before manual posting.
