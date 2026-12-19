# Contributing

Thanks for helping! Issues and pull requests are welcome. Read [docs/PROTOCOL.md](docs/PROTOCOL.md) first.

- **Setup:** install [Bun](https://bun.sh), run `./host/install.sh`, and load `extension/` unpacked in a Chrome-family browser, or as a temporary add-on in Firefox (`bun run firefox`, then `about:debugging` → This Firefox → Load Temporary Add-on → `dist/firefox/manifest.json`).
- **Before a PR:** run `bun test` and `bun run check`, and `bun run e2e` if you touched the extension and have a Chromium. Keep the extension dependency-free plain JavaScript (no bundler), so the store package is the reviewed source.
- **New command:** declare it in `extension/protocol.js` with its schema and its checks in `validate`, and implement it in `extension/background.js`. It must stay inside the "Agent" tab group, stop when "Let agents use this browser" is off, and pass the site gate before and after it acts. Add a test for its validation and its behaviour.
- **Both browsers:** Firefox 140+ must keep working. Chrome-only APIs such as `chrome.debugger` need a Firefox path, or a clear error when there is none.
- **Permissions:** don't add a manifest permission without a store justification in `store/listing.md`. Prefer optional permissions requested at the moment of use.
- **No remote code, no eval:** don't load code fetched at runtime, and don't add another command that runs code an agent wrote. Page scripts ship in the extension and run in its isolated world. The one exception is `evaluate`, which must stay behind the "Let agents run scripts" switch (`allowScripts`, off by default), the site question and the Agent group.
