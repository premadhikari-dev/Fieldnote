# CLAUDE.md

Read [AGENTS.md](./AGENTS.md) first. It is the authoritative cross-model continuation record for this repository.

Quick state as of the last planning update:

- Phase 1, Phase 2 and Phase 3 are shipped. Last shipped code commit is `4553fd5`.
- Phase 4, the weekly multi-platform content planner for Blogger, Medium, Substack, SlideShare, Flipboard and bookmarking sites, is planned only. Implement it only when assigned using [PHASE-4-PROMPT.md](./PHASE-4-PROMPT.md).
- Read [PROJECT-STRATEGY.md](./PROJECT-STRATEGY.md) section 7 and [docs/PLATFORM-RESEARCH.md](./docs/PLATFORM-RESEARCH.md) before changing Phase 4 scope.
- Hard rules: offline core, one portable HTML per edition, no backend, database, IndexedDB or server, no auto-posting or platform accounts, no copies of loaded Excel history or published rows in browser storage, fictional data only in the share build and Git, private client data stays out of the repository.
- Visible UI copy has no em dashes or semicolons. Titles are complete sentences without dashes, colons or semicolons. Text stays at least 10px.
- Run `npm run check`, `npm test`, `npm run build`, `npm run browser`, `npm run phase2`, `npm run phase3`, `npm run recovery` and `npm run excel`. After Phase 4 add `npm run phase4`. Report owner reference checks skipped when private fixtures are absent.
