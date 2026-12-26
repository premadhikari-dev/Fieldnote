# Fieldnote verification

Run `npm run verify` from the project root with Node.js 24 and Chrome or Edge.

| Check | Result |
| --- | --- |
| TypeScript | Passed |
| Unit tests | 48 passed across six suites |
| Portable HTML | Share and owner builds passed |
| Chrome headless | Desktop and narrow screen workflows passed |

Coverage includes site analysis, selected platforms, automatic promotion cleanup, model list discovery for five providers, NVIDIA key detection, retry after a temporary server error, backup and restore without keys, owner answers and writing sample (saved, reloaded and used as facts and tone), free and paid model labels, provider detection from key formats, multiple saved keys and models, automatic model selection and quota fallback, saved connection switching, per-model budgets, usage tracking, compact idea prompts, fast Gemini thinking settings for ideas and captions, article structures for Blogger and Medium, the Google-only character counter, the side brief and larger content layout, Google writing styles, saved work, edits, reloads and text export. The browser suite uses fictional business data and simulated website and AI responses. It does not verify live model quality, provider quotas, current prices or publishing.

The browser test saves fictional data under the previous filename, then opens Fieldnote.html in a different directory in the same browser context. It compares all Fieldnote storage entries and reopens saved drafts and remembered model settings. This does not inspect a personal browser profile.
