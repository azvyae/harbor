# Harbor website

The website of [Harbor](https://github.com/azvyae/harbor), a protocol and browser extension that lets an agent in any MCP harness work in your real Chrome or Firefox, served at <https://harbor.azvya.dev>. Indonesian sits at `/`, English at `/en/`: a home page, guides and legal pages, built into static files for a Cloudflare Worker.

```sh
bun install
bun run build     # writes ./build
bun run lint      # Biome; bun run format fixes
bun test
bun run preview   # build, then wrangler dev on :4182
bun run deploy    # build, then wrangler deploy
```

Wrangler runs under Node, everything else under Bun. What the product is: [PRODUCT.md](PRODUCT.md). How it looks and why: [DESIGN.md](DESIGN.md). Rules for changing it: [AGENTS.md](AGENTS.md).

The fonts are REM and Overpass Mono, both under the SIL Open Font License (`src/assets/fonts/OFL-*.txt`).
