# Phase 3 implementation prompt - Photo generation and review

**Status:** implemented in the current app. This prompt is kept as the Phase 3 scope record. Phase 4 has not been written yet.

Use the text below for the next coding session after Phase 2. Phase 3 is a plan. Implementation begins when this prompt is assigned.

---

Implement Phase 3 in this project. Read `PROJECT-STRATEGY.md` sections 5-6 and the Phase 3 roadmap row. Inspect the shipped Phase 1 planner, Start a plan flow, verified facts workspace, caption editor, browser store, backup validation, posting sheet, post drawer and Excel history before changing anything. Preserve all shipped Phase 1 and Phase 2 behavior and stop after Phase 3.

## Outcome

The owner can attach an approved local photo to each post brief, crop it in the browser with a square preview, choose a 1:1, 4:3 or 4:5 aspect and JPG or PNG output, add optional small composition elements, review rights and visual accuracy, export a checked final image, and approve it. When no photo exists, the planner builds a shot list from the visual brief. An optional concept image mode can request a labeled, text-free synthetic sketch from a user-configured provider. Originals stay in browser storage and plan backups. Approved captions and approved exported original image filenames prefill published Excel records. Concepts are labeled synthetic and never enter strict export, `post.json` or Excel prefill. The release stays one portable HTML file per edition.

**Boundaries**

- Preserve all Phase 1 and Phase 2 capabilities: offline planning, Start a plan website flow, saved plans and cards, manual profiles, used tracking, renewal, carryover, Excel history, backup and restore, CSV export, owner/share builds, verified facts, caption drafts, checks, revisions, optional AI with fallback and approved-caption prefill.
- No Canva work, editable designs, Google Business Profile API or publishing, backend, account, database, IndexedDB or local server.
- Never store a copy of loaded Excel history or published rows in browser storage. Working photo metadata, originals and visual plans may live with the plan and profile in browser storage and plan backups.
- Keep core work offline. Only explicit user-triggered site lookup, the optional AI writer and optional concept image generation may use the network. No key is bundled or persisted. Show a confirmation naming the provider and content before a request. Never send a workbook or unapproved facts.
- Preserve existing IDs, plan IDs, dates and accessibility behavior unless required. Do not change filtered CSV export. Keep `post.json` without an `image` key when no approved exported original image exists.
- Keep visible copy free of em dashes and semicolons. Keep text at least 10px and typography consistent with the existing app. Use fictional test data and keep private client data out of the share build.

## A. Photo library, matching and upload

1. **Add a photo model.** Define typed photo assets, visual plans, crops, composition settings, exports, aspect sizes and status values. Store original bytes, MIME, dimensions and size separately from rendered output. Keep photo origin (`original`, `stock`, `synthetic`) and source (`upload`, `concept`) explicit.
2. **Build the local library.** Allow JPG or PNG uploads up to 5 MB. Validate the file by signature, decode dimensions and preserve the original bytes as a data URL. Allow small or under-250px files to enter so policy checks can flag them, while rejecting unsupported or over-limit files with a clear error. Store the library with plan data and include it in backup and restore. Handle browser storage quota gracefully with a session-only warning.
3. **Match photos to briefs.** Rank library photos by tags, name, notes and approved service facts. Show matched photos and let the user choose. Provide a **Change photo** action that opens the library and preserves all originals.
4. **Generate a shot list.** When no photo is selected, build a four-part shot list from the post's visual brief and approved facts. Focus on one real action, a close detail, a local team option and a no-photo alternative. Never use unapproved facts in suggestions and never present a synthetic scene as evidence.

## B. Crop, composition and policy review

1. **Add crop and preview controls.** Show a live square preview of the focal crop with horizontal position, vertical position and zoom sliders. Keep square as the default preview and offer a 1200x900 working canvas as a 4:3 design preference, plus 4:5. Keep target aspect sizes for export in core helpers.
2. **Offer optional composition.** Allow a photo frame, background shape, short headline, area label and a small PNG or JPG logo up to 1 MB. Render these in the preview and export. Warn that added text must match approved facts and remain readable.
3. **Review rights and visual accuracy.** Require the user to confirm rights and a full-frame review. Provide flags for recognizable people, addresses or plates or documents, visible phone numbers or URLs, overlays and heavy edits. Explain each risk with a rule ID, source guidance link, severity, message, suggested fix, last-reviewed date and status of **Needs correction**, **Needs review** or **Ready for editor**.
4. **Implement photo policy checks.** Follow section 5 of the strategy. Check JPG or PNG type, 10 KB to 5 MB size, at least 250x250 dimensions and 720x720 recommended crop resolution. Check rights, visual review, overlays, people, sensitive details, contact details, composition text and logos. Check the final exported file's decoded dimensions, type and size against the target. Never promise Google approval.
5. **Make strict mode explicit.** Strict mode is on by default and excludes stock images, synthetic scenes, heavily altered or composited photos and visible contact details from export. Provide clear review notes when strict mode is off. Label synthetic assets visibly everywhere and explain that they are illustrative only.

## C. Export, approval and Excel handoff

1. **Export standard files.** Render the crop and composition in the browser to JPG or PNG at the chosen aspect size. Download the file and verify the decoded output type, dimensions and size before recording it. Changing the photo, crop, aspect, format, composition or visual flags clears the checked export and reopens approval.
2. **Approve after export.** Require a checked export before approval. Allow approval with review notes only after user confirmation, like captions. Exporting or approving never marks a post Used or Published. Provide **Reopen image** for edits.
3. **Wire every entry point.** Add photo status and actions on post rows, the Full context + visual drawer and saved plan cards. Show approved, draft and missing states clearly without crowding the compact bar. Update the Start a plan view plan cards and counts.
4. **Use approved exports for handoff.** Add `image` to `post.json` only when an approved exported original image exists. Prefill the Excel image filename only from an approved exported original image. Never use drafts, unapproved exports or synthetic concept images for either handoff. Preserve existing caption and Excel flows.
5. **Keep optional concept mode off by default.** Hide concept controls in a closed panel. After a user configures an endpoint, model and key and confirms a notice naming the host and data sent, send only the post visual brief and approved service names and areas. Validate returned inline PNG or JPEG data and size, store it as a labeled synthetic asset, and exclude it from strict export, `post.json` and Excel prefill. The key stays in tab memory only.

## D. Acceptance tests and handoff

- Keep `npm run check`, `npm test`, `npm run build`, `npm run owner`, `npm run browser`, `npm run phase2`, `npm run recovery` and `npm run excel` passing. Add `npm run phase3` and unit coverage for photo helpers and policy rules. Use synthetic image fixtures under `tests`. Report private reference checks skipped because owner files are missing.
- **Upload and originals:** upload a synthetic PNG and confirm bytes, MIME, dimensions, size and data URL stay unchanged in storage. Confirm unsupported and oversized files fail clearly. Confirm small and low-dimension images enter and receive policy findings.
- **Policy:** exercise missing photo, rights, review, stock, synthetic, altered, contact, people, sensitive detail, overlay, composition contact, off-strict review notes and final-file mismatch cases. Confirm rule IDs, source links, severities, fixes, reviewed date and status are shown.
- **Crop and export:** change aspect, crop and zoom, verify preview and export sizes, export both JPG and PNG, decode the downloaded files in the browser, and confirm exports record only after passing file checks. Confirm edits clear export and approval.
- **Change photo:** upload a second photo, switch between both, and confirm both originals remain. Confirm approval and export never change Used or Published.
- **Handoff:** approve an exported original, confirm `post.json` includes `image`, confirm Excel prefill includes the filename with an empty image link, and confirm drafts or concept images add neither. Confirm exact keys with no image remain unchanged.
- **Concept mode:** confirm the panel is off by default and no request occurs. Dismiss a confirmation and confirm no request. Mock a confirmed provider response and confirm the request carries only the brief and approved facts, the key is never persisted, the asset is labeled synthetic, strict mode blocks export, non-strict mode requires review confirmation, and the concept is excluded from `post.json` and Excel prefill.
- **Backup and reload:** back up, clear storage, restore, and confirm photos, visuals, approvals and exports survive while older backups without photos still restore. Confirm invalid photo or visual records are rejected and conflicts are reported.
- **Build and UI:** verify the share build from disk with networking disabled, zero real web requests and no private data. Check desktop and 390px mobile layouts, scan rendered photo copy for em dashes and semicolons, and confirm all font sizes are at least 10px.
- Update `README.md`, `docs/USER-GUIDE.md`, `docs/TEST-RESULTS.md`, the status and roadmap in `PROJECT-STRATEGY.md`, the Phase 2 prompt status and screenshots. State what was verified, what was mocked and what remains untested. Stop after Phase 3.
