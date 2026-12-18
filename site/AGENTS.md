# harbor-web · AGENTS.md

The public site of Harbor, a protocol and browser extension for Chrome and Firefox that lets an agent in any MCP harness work in the user's real browser (source: `azvyae/harbor`, specification in `docs/PROTOCOL.md`). Static pages only: no server code, no cookies, no analytics. Facts live in `PRODUCT.md`, the look in `DESIGN.md`.

In both languages: the home page, privacy policy, data processing agreement and terms. In one language each: fifteen Indonesian and fifteen English guides.

## Where things are

| Path | Holds |
| --- | --- |
| `src/copy.json` | Every sentence outside the guides and legal pages, per slot, in `id` and `en` |
| `src/guides/`, `src/legal.ts` | The guides and the legal pages as data |
| `src/shell.ts` | What pages share: head, menu, footer, structured data |
| `src/page.ts`, `src/article.ts` | The home and 404 pages; the guide and legal pages |
| `src/demo.ts`, `src/main.js` | The drawn demo: a terminal beside a drawn browser with the "Agent" group, in four scenes named `order`, `allow`, `open`, `take` (a guide picks one by name). Markup of the last frame, and the GSAP timelines that play up to it. `demo.ts` also draws Harbor's question about a new site, used in the hero. `main.js` has the rest of the movement |
| `src/install.ts` | Install commands, MCP snippets and the harnesses named, as Harbor's README gives them. The command names come from `extension/protocol.js` itself |
| `src/site.ts` | Addresses, languages, copy helpers. The version comes from the extension's manifest |
| `src/assets/` | Fonts and the icon, hashed at build time |
| `src/og/` | A share image for every page, drawn with `design/render-og.mjs` from the hero's drawn question. Run it when a heading or a page changes |
| `scripts/build.ts` | `render()` makes the whole site in memory; run as a script it writes `./build` |
| `scripts/dev.ts` | Serves `render()` on :4183 with the real headers |

## Commands

`bun install`, `bun run dev`, `bun run build`, `bun run lint`, `bun run format`, `bun test`, `bun run preview`, `bun run deploy`. Bun is the only runtime and package manager, except Wrangler, which must run under Node (the scripts do).

**Every push or merge to `main` goes live by itself**: Cloudflare Workers Builds (Worker `harbor-web`, root `/site`) runs `bun run build`, then `npx wrangler deploy`. Check it with the `Workers Builds: harbor-web` check on the commit. Other branches don't build. `bun run deploy` from a laptop is only for when Builds is down, and only from an up-to-date `main`: the next push replaces whatever it put live.

## Copy

- Written by the owner's copy agent (agy) from facts, "gw" and "lu" in Indonesian. Don't write marketing copy yourself; send it the slots and facts, and edit its text only to meet these rules. When agy has no quota, the same rules bind whoever writes; the copy of 16 December 2026 was written that way and waits for agy's pass.
- No em or en dashes, no colon reveals, no "bukan X, tapi Y", no stacks of short disconnected lines, no persona openings.
- Never name an AI model or vendor in the site's own sentences. Supported harnesses may be named in a plain list, and in a guide whose search names them, with what is true about them and the source.
- Every claim must be in Harbor's repository. No invented numbers, quotes or users.
- Harbor is on neither the Chrome Web Store nor addons.mozilla.org. When it is, change `install.text`, `install.2.*`, `faq.4.*`, `faq.8.a` and the test that guards this.
- Harbor's own words in the drawn question (`ask.*`) are English in both languages, because that is what the harness shows.
- When Harbor's README, PRIVACY.md or version changes, check `src/install.ts`, `src/legal.ts` and the guides. A changed policy gets a new `LEGAL_DATE` in the same commit.

## Rules

- The CSP allows files from this origin, and PingPolls' script and frame: no inline script, no inline style, no CDN.
- The one thing asked of a visitor is a coffee on Ko-fi (`KOFI` in `src/site.ts`). The code on GitHub is one click away on every page.
- One guide per search intent, picked from what people type (Google's suggestions) with the owner's "Peta SEO" and "SEO & AI Search Guide" artifacts. It answers in the lead, cites its sources and dates what can change. A comparison says what the other one does better.
- The feedback form at the bottom of the home page is a PingPolls form (`FORM` in `src/site.ts`). `main.js` loads it only when the button is pressed, as the privacy policy says. Its questions are edited on PingPolls.
- Lighthouse stays at 100 in every category, on a phone too. Text that arrives may move but not fade, or the contrast check fails.
- The page must be complete without JavaScript and still with reduced motion.
- Indonesian has no prefix, English sits under `/en/`. A page that exists in both languages names the other with hreflang; a guide has no alternate.
- Tests check behaviour, never looks.
- `AGENTS.md` only; never create a `CLAUDE.md`.
- Commit and push only when asked. A push to `main` is a deploy.
