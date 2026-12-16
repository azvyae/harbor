# harbor-web · AGENTS.md

The public site of Harbor, a Chrome extension (source: `azvyae/harbor`). Static pages only: no server code, no forms, no cookies, no analytics. Facts live in `PRODUCT.md`, the look in `DESIGN.md`.

## Where things are

| Path | Holds |
| --- | --- |
| `src/copy.json` | Every sentence, per slot, in `id` and `en` |
| `src/page.ts` | The markup of the page and the 404 |
| `src/install.ts` | Commands and harness list, as Harbor's README gives them |
| `src/site.ts` | Addresses, languages, copy helpers |
| `src/styles.css`, `src/main.js` | The look, and the extras the page can live without |
| `src/assets/` | Fonts and images, hashed at build time |
| `src/og/` | Share images, redrawn with `design/render-og.mjs` |
| `scripts/build.ts` | Writes `./build`, with sitemaps, `robots.txt` and `_headers` |

## Commands

`bun install`, `bun run build`, `bun run lint`, `bun run format`, `bun test`, `bun run preview`, `bun run deploy`. Bun is the only runtime and package manager, except Wrangler, which must run under Node (the scripts do).

**Every push or merge to `main` goes live by itself**: Cloudflare Workers Builds (Worker `harbor-web`, root `/site`) runs `bun run build`, then `npx wrangler deploy`. Check it with the `Workers Builds: harbor-web` check on the commit. Other branches don't build. `bun run deploy` from a laptop is only for when Builds is down, and only from an up-to-date `main`: the next push replaces whatever it put live.

## Copy

- Written by the owner's copy agent (agy) from facts, "gw" and "lu" in Indonesian. Don't write marketing copy yourself; send it the slots and facts, and edit its text only to meet these rules.
- No em or en dashes, no colon reveals, no "bukan X, tapi Y", no stacks of short disconnected lines, no persona openings.
- Never name an AI model or vendor in the site's own sentences. Supported harnesses may be named in a plain list.
- Every claim must be in Harbor's repository. No invented numbers, quotes or users.
- Harbor is not on the Chrome Web Store. When it is, change `install.text`, `install.2.*` and the test that guards this.
- When Harbor's README, PRIVACY.md or version changes, check `src/install.ts`, `hero.text` and `footer.license`.

## Rules

- The CSP allows only files from this origin: no inline script, no inline style, no CDN.
- The page must be complete without JavaScript and still with reduced motion.
- Indonesian has no prefix, English sits under `/en/`. A new page goes in both, in both sitemaps, with hreflang.
- Tests check behaviour, never looks.
- `AGENTS.md` only; never create a `CLAUDE.md`.
- Commit and push only when asked. A push to `main` is a deploy.
