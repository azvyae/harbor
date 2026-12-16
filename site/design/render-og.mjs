// Redraws src/og/{id,en}.png from the built page's own parts.
// Run after a build: node design/render-og.mjs <folder whose node_modules has @playwright/test>
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { extname, join, resolve } from "node:path";

const { chromium } = createRequire(resolve(process.argv[2], "package.json"))("@playwright/test");
const root = join(import.meta.dirname, "..");
const TYPES = { ".css": "text/css", ".html": "text/html; charset=utf-8", ".woff2": "font/woff2" };

const CSS = `
html, body { width: 1200px; height: 630px; overflow: hidden; }
.leg { grid-template-columns: 1fr 330px !important; height: 630px; min-height: 0 !important; }
.top nav, .offer, .hint, .lang, .how, .contours + header nav { display: none !important; }
.hero .water { padding: 0 0 34px 56px !important; }
.top { padding-top: 34px !important; }
.brand { font-size: 34px !important; gap: 14px !important; }
.brand img { width: 54px; height: 54px; border-radius: 13px; }
.pitch { padding: 0 40px 0 0 !important; }
.pitch h1 { font-size: 58px !important; }
.quay { padding: 44px 0 0 44px !important; overflow: hidden; }
.quay .panel { width: 360px; max-width: none; border-radius: 18px; }
.chart { --row: 44px !important; }
.zone { font-size: 15px !important; }
.vessel { font-size: 16px !important; }`;

const browser = await chromium.launch();
for (const [lang, path] of [
    ["id", "/"],
    ["en", "/en/"],
]) {
    const page = await browser.newPage({
        reducedMotion: "reduce",
        viewport: { height: 630, width: 1200 },
    });
    await page.route("**/*", (route) => {
        const name = new URL(route.request().url()).pathname;
        const file = join(root, "build", name.endsWith("/") ? `${name}index.html` : name);
        if (!existsSync(file)) return route.fulfill({ body: "", status: 404 });
        route.fulfill({ body: readFileSync(file), contentType: TYPES[extname(file)] });
    });
    await page.goto(`http://harbor.local${path}`);
    await page.addStyleTag({ content: CSS });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(300);
    await page.screenshot({ path: join(root, "src", "og", `${lang}.png`) });
    await page.close();
}
await browser.close();
