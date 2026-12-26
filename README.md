# Fieldnote

Fieldnote turns a public website or a manually entered business profile into content ideas and drafts. Review the suggested audience and search intent, choose the platforms you need, then edit and copy the results. Saved sites keep their own history in your browser.

[Read the user guide](docs/USER-GUIDE.md) · [See verification coverage](docs/TEST-RESULTS.md)

## Run locally

Use Node.js 24 and npm. From the repository root, run

```sh
npm ci
npm run dev
```

For a portable copy, run `npm run build` and open **dist/share/Fieldnote.html**. Keep the same file path and browser profile to retain access to saved work. Use the same browser profile you used before the rename.

## Project map

| Location | Purpose |
| --- | --- |
| [index.html](index.html) | App layout and controls |
| [src/studio](src/studio) | Site analysis, editor, platform rules, AI connections, usage and offline writing |
| [src/evidence](src/evidence) | Fact checks and Google caption validation |
| [src/adapters](src/adapters) | Website requests, provider configuration and file downloads |
| [tests](tests) | Unit tests, browser workflow and fictional sample data |
| [tools/build.mjs](tools/build.mjs) | Portable HTML packaging |
| [docs](docs) | User guide and test coverage |

## Verify changes

Run `npm run verify` for type checking, unit tests, both portable builds and the browser workflow. Set `BROWSER_PATH` to your Chromium executable if Chrome or Edge is not detected. Generated files stay out of Git.

## Data and privacy

Manual profiles and offline drafts work without a provider. Website analysis sends public URLs to external readers. Online generation sends business context to the chosen provider. Remembered keys are stored unencrypted in the browser, so use this option only on a trusted device. Export important drafts before clearing browser storage. Fieldnote does not publish posts automatically.
