# Fieldnote verification

Run `npm run verify` from the project root with Node.js 24 and Chrome or Edge.

| Check | Result |
| --- | --- |
| TypeScript | Passed |
| Unit tests | 26 passed across four suites |
| Portable HTML | Share and owner builds passed |
| Chrome and Brave | Desktop and narrow screen workflows passed |

Coverage includes site analysis, selected platforms, Google writing styles, usage tracking, saved work, edits, reloads and text export. The browser suite uses fictional business data and simulated website and AI responses. It does not verify live model quality, provider quotas or publishing.


The browser test saves fictional data under the previous filename, then opens Fieldnote.html in a different directory in the same browser context. It compares all Fieldnote storage entries and reopens saved drafts and remembered model settings. This does not inspect a personal browser profile.
