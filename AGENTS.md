# Fieldnote contributor notes

Read [README.md](README.md) and [the user guide](docs/USER-GUIDE.md) before editing.

- Keep the app industry independent. Use fictional examples in tests and documentation.
- Preserve saved sites, draft history, model settings, platform IDs and portable file paths. Migrate old data when changing formats.
- Keep offline writing usable without a network. Keep website reading and online AI requests separate from manual entry. Publishing stays manual.
- Never commit private files, provider credentials, generated HTML, local recovery copies or test output.
- Keep accessible controls and visible focus states. Avoid em dashes and semicolons in interface copy.
- Run `npm run verify` after changes. Update the user guide when behavior changes and distinguish simulated requests from live tests.
