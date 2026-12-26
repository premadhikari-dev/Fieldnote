# Fieldnote

**Fieldnote** is a portable, offline-first SEO content studio. It turns a public website or a manually entered business profile into content ideas and platform-specific drafts, then lets you edit and copy them without a backend or automatic publishing.

It runs as one HTML file and keeps saved sites, drafts, AI connections and usage history in the browser.

- **Multi-platform drafting**: Google Business Profile, Blogger, Medium, Substack, LinkedIn, Community post, Directory listing, Flipboard, Diigo, Tumblr and SlideShare.
- **Saved AI connections**: store multiple API keys and models, with free and paid labels, automatic provider detection and automatic quota fallback to the next saved model.
- **Proper articles**: choose automatic, informational guide, listicle, how-to, comparison or question-and-answer structures for Blogger and Medium. Only Google Business Profile has a character limit.
- **Focused editor**: planning fields stay in the side brief while the ready content opens in a larger window.
- **Offline writing**: generate pattern-based drafts without a provider, or connect Google Gemini, OpenAI, Groq, OpenRouter, DeepSeek, NVIDIA (through a small local relay) or a custom Chat Completions endpoint.
- **Portable build**: one share HTML file and one owner HTML file with no server, database or account system.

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

Manual profiles and offline drafts work without a provider. Website analysis sends public URLs to external readers. Online generation sends business context to the active provider and, if that model fails mid-request, to the next saved provider automatically. Free and paid model labels are guidance from provider list data or model families. Remembered keys are stored unencrypted in the browser, so use this option only on a trusted device. Export important drafts before clearing browser storage. Fieldnote does not publish posts automatically.
