// Draws the share image of every page into src/og, from the site's own styles, font and the hero's drawn question.
// With `bun run dev` running: node design/render-og.mjs <folder whose node_modules has @playwright/test>
// It needs ffmpeg, which reduces each picture to 128 colours.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const { chromium } = createRequire(resolve(process.argv[2], "package.json"))("@playwright/test");
const SITE = "http://localhost:4183";
const out = join(import.meta.dirname, "..", "src", "og");
const temp = mkdtempSync(join(tmpdir(), "harbor-og-"));

const CSS = `
body { width: 1200px; height: 630px; overflow: hidden; }
.hero { grid-template-columns: 1fr 356px; height: 630px; min-height: 0; }
.hero .water { display: grid; align-content: space-between; padding: 54px 56px 52px 64px; }
.brand { font-size: 38px; gap: 16px; }
.brand img { width: 60px; height: 60px; border-radius: 15px; }
h1 { font-size: 66px; max-width: none; }
.water p { color: var(--foam-soft); font-size: 25px; font-weight: 600; }
.hero .quay { padding: 92px 28px 0 46px; overflow: hidden; }
.quay .question { width: 300px; font-size: 18px; }
.quay .choices span { font-size: 17px; }`;

const browser = await chromium.launch();
const context = await browser.newContext({
    bypassCSP: true,
    reducedMotion: "reduce",
    viewport: { height: 630, width: 1200 },
});
const page = await context.newPage();
for (const lang of ["id", "en"]) {
    const root = lang === "id" ? "/" : "/en/";
    await page.goto(SITE + root);
    const [art, card] = await page.evaluate(() =>
        [".contours", ".hero .question"].map((selector) => document.querySelector(selector).outerHTML),
    );
    const xml = await (await fetch(`${SITE}${root}sitemap.xml`)).text();
    for (const [, path] of xml.matchAll(/<loc>https:\/\/[^/]+([^<]*)<\/loc>/g)) {
        await page.goto(SITE + path);
        const name = new URL(await page.getAttribute('meta[property="og:image"]', "content")).pathname
            .split("/")
            .pop();
        await page.evaluate(
            ([art, card]) => {
                const take = (selector) => document.querySelector(selector).outerHTML;
                document.body.className = "";
                document.body.innerHTML = `<section class="leg hero"><div class="water">${art}${take(".brand")}${take("h1")}<p>harbor.azvya.dev</p></div><div class="quay">${card}</div></section>`;
            },
            [art, card],
        );
        await page.addStyleTag({ content: CSS });
        await page.evaluate(() => document.fonts.ready);
        await page.waitForFunction(() => [...document.images].every((image) => image.complete));
        const raw = join(temp, name);
        await page.screenshot({ path: raw });
        const palette = "split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse=dither=none";
        execFileSync("ffmpeg", ["-v", "error", "-y", "-i", raw, "-vf", palette, join(out, name)]);
    }
}
await browser.close();
rmSync(temp, { recursive: true });
