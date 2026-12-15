# Contributing

Thanks for helping! Issues and pull requests are welcome.

- **Setup:** install [Bun](https://bun.sh), run `./host/install.sh`, and load `extension/` unpacked in Chrome.
- **Before a PR:** run `bun test` and `bun run check`. Keep the extension dependency-free plain JavaScript (no bundler), so the store package is the reviewed source.
- **New harness:** add a provider in `extension/providers/` (see `common.js` for the interface) and a test like `test/opencode.test.ts`.
- **New browser tool:** declare it in `host/src/tools.ts` and implement it in `extension/background.js`. It must respect the "Agent" tab group scope and the browser-control switch.
- **Permissions:** don't add a manifest permission without a store justification in `store/listing.md`. Prefer optional permissions requested at the moment of use.
- **No remote code:** don't load or `eval` code fetched at runtime in the extension.
