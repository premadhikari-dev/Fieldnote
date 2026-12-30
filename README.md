# Fieldnote

> [!WARNING]
> **This project has been discontinued.** Active development has stopped, so do not expect new features, bug fixes or support for now. If I find a workable solution, I will continue working on it here.
>
> The code stays available as it is. You can still build and run it, and everything stored in your browser stays there. Website reading and online AI writing depend on outside services, so they may stop working if those services change. Manual entry and offline drafts do not need a network connection.

## What it does for now

**Fieldnote** is a portable, offline-first SEO content studio. It turns a public website or a manually entered business profile into content ideas and platform-specific drafts, then lets you edit and copy them without a backend or automatic publishing.

It runs as one HTML file and keeps saved sites, drafts, AI connections and usage history in the browser. In its current state it includes:

- **Fast start**: open a fictional draft in one click without a network connection. With AI, request 1, 3 or 5 ideas at once, jump to a title and select a Local SEO, Off-page SEO or Articles preset before writing.
- **Multi-platform drafting**: Google Business Profile, Blogger, Medium, Substack, LinkedIn, Community post, Directory listing, Flipboard, Diigo, Tumblr and SlideShare.
- **Saved AI connections**: store multiple API keys and models, with free and paid labels, automatic provider detection and automatic quota fallback to the next saved model.
- **Proper articles**: choose automatic, informational guide, listicle, how-to, comparison or question-and-answer structures for Blogger and Medium. Only Google Business Profile has a character limit.
- **Article review**. Gemini can write structured articles with separate examples and reader checks. An optional revision pass targets only flagged articles and keeps the original if validation fails.
- **Focused editor**: planning fields stay in the side brief while the ready content opens in a larger window.
- **Offline writing**: generate pattern-based drafts without a provider, or connect Google Gemini, OpenAI, Groq, OpenRouter, DeepSeek, NVIDIA (through a small local relay) or a custom Chat Completions endpoint.
- **Portable build**: one share HTML file and one owner HTML file with no server, database or account system.
- **Content Studio (Studio Pro)**: a local-first studio dialog for client fact ledgers, SEO research with honest unavailable metrics, AI-first drafting for 11 platforms with local fill if AI cannot run, quality gates, campaigns and exports. Publishing stays manual.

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
| [src/studio/pro](src/studio/pro) | Studio Pro fact ledger, SEO research, platform engines, transport, quality and studio UI |
| [src/evidence](src/evidence) | Fact checks and Google caption validation |
| [src/adapters](src/adapters) | Website requests, provider configuration and file downloads |
| [tests](tests) | Unit tests, browser workflow and fictional sample data |
| [tools/build.mjs](tools/build.mjs) | Portable HTML packaging |
| [docs](docs) | User guide and test coverage |
| [docs/ARCHITECTURE-BLUEPRINT.md](docs/ARCHITECTURE-BLUEPRINT.md) | Studio Pro architecture blueprint |

## Verify changes

Run `npm run verify` for type checking, unit tests, both portable builds and the browser workflow. Set `BROWSER_PATH` to your Chromium executable if Chrome or Edge is not detected. Generated files stay out of Git.

## Data and privacy

Manual profiles and offline drafts work without a provider. Website analysis sends public URLs to external readers. Online generation sends business context to the active provider and, if that model fails mid-request, to the next saved provider automatically. Free and paid model labels are guidance from provider list data or model families. Remembered keys are stored unencrypted in the browser, so use this option only on a trusted device. Export important drafts before clearing browser storage. Fieldnote does not publish posts automatically.
