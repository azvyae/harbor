import { beforeAll, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "../scripts/build";
import copy from "../src/copy.json";

const out = mkdtempSync(join(tmpdir(), "harbor-web-"));
const read = (path: string) => readFileSync(join(out, path), "utf8");
const attr = (markup: string, pattern: RegExp) => [...markup.matchAll(pattern)].map((m) => m[1]);

const PAGES = { en: "en/index.html", id: "index.html" };
const URLS = { en: "https://harbor.azvya.dev/en/", id: "https://harbor.azvya.dev/" };

beforeAll(() => {
    build(out);
    process.on("exit", () => rmSync(out, { force: true, recursive: true }));
});

/** The file Cloudflare serves for a path, with html_handling "auto-trailing-slash". */
function fileFor(path: string): string | undefined {
    const options = path.endsWith("/") ? [`${path}index.html`] : [path, `${path}.html`];
    return options.find((option) => existsSync(join(out, option)));
}

describe("pages", () => {
    for (const lang of ["id", "en"] as const) {
        const page = () => read(PAGES[lang]);

        test(`${lang}: says its language, its own address and both alternates`, () => {
            expect(page()).toContain(`<html lang="${lang}">`);
            expect(page()).toContain(`<link rel="canonical" href="${URLS[lang]}">`);
            expect(page()).toContain(`hreflang="id" href="${URLS.id}"`);
            expect(page()).toContain(`hreflang="en" href="${URLS.en}"`);
            expect(page()).toContain(`hreflang="x-default" href="${URLS.id}"`);
        });

        test(`${lang}: has a title, a description and a 1200x630 share image`, () => {
            expect(attr(page(), /<title>([^<]+)<\/title>/g)).toHaveLength(1);
            expect(attr(page(), /<meta name="description" content="([^"]+)"/g)).toHaveLength(1);
            const [image] = attr(page(), /property="og:image" content="([^"]+)"/g);
            const png = readFileSync(join(out, new URL(image).pathname));
            expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
        });

        test(`${lang}: shows every section and the install commands without JavaScript`, () => {
            for (const id of ["how", "reach", "install", "privacy"]) expect(page()).toContain(`id="${id}"`);
            expect(page()).toContain(
                "git clone https://github.com/azvyae/harbor\ncd harbor\n./host/install.sh",
            );
        });
    }

    test("every internal link and asset resolves to a built file or an anchor on the page", () => {
        for (const file of [...Object.values(PAGES), "404.html", "en/404.html"]) {
            const page = read(file);
            const targets = attr(page, /(?:href|src)="([^"]+)"/g).filter(
                (target) => !/^(https?|mailto):/.test(target),
            );
            expect(targets.length).toBeGreaterThan(0);
            for (const target of targets) {
                if (target.startsWith("#")) expect(page).toContain(`id="${target.slice(1)}"`);
                else expect([file, target, fileFor(target)]).not.toContain(undefined);
            }
        }
        const css = readdirSync(join(out, "assets")).find((name) => name.endsWith(".css"));
        for (const url of attr(read(`assets/${css}`), /url\("([^"]+)"\)/g))
            expect([url, fileFor(url)]).not.toContain(undefined);
    });

    test("no page needs an inline script or style, which the CSP refuses", () => {
        for (const file of [...Object.values(PAGES), "404.html", "en/404.html"]) {
            expect(read(file)).not.toMatch(/<script(?![^>]*\bsrc=)/);
            expect(read(file)).not.toMatch(/<style|\sstyle="|\son[a-z]+="/);
        }
    });

    test("404 pages stay out of search", () => {
        expect(read("404.html")).toContain('content="noindex"');
        expect(read("en/404.html")).toContain('content="noindex"');
    });
});

describe("crawlers", () => {
    test("robots allows everything, AI training included, and names both sitemaps", () => {
        const robots = read("robots.txt");
        expect(robots).toContain("Allow: /");
        expect(robots).not.toContain("Disallow");
        expect(robots).toContain("Content-Signal: search=yes, ai-input=yes, ai-train=yes");
        expect(robots).toContain("Sitemap: https://harbor.azvya.dev/sitemap.xml");
        expect(robots).toContain("Sitemap: https://harbor.azvya.dev/en/sitemap.xml");
    });

    test("each sitemap lists its own language, with both alternates", () => {
        for (const [file, own] of [
            ["sitemap.xml", URLS.id],
            ["en/sitemap.xml", URLS.en],
        ]) {
            const xml = read(file);
            expect(attr(xml, /<loc>([^<]+)<\/loc>/g)).toEqual([own]);
            expect(attr(xml, /hreflang="([^"]+)"/g)).toEqual(["id", "en", "x-default"]);
        }
    });
});

test("headers refuse framing, sniffing and anything from another origin", () => {
    const headers = read("_headers");
    expect(headers).toContain("Strict-Transport-Security: max-age=31536000; includeSubDomains");
    expect(headers).toContain("X-Content-Type-Options: nosniff");
    expect(headers).toContain("X-Frame-Options: DENY");
    expect(headers).toContain("Referrer-Policy: strict-origin-when-cross-origin");
    expect(headers).toMatch(/Content-Security-Policy: (?!.*(unsafe|https?:))/);
    expect(headers).toMatch(/\/assets\/\*\n {2}Cache-Control: .*immutable/);
});

describe("copy", () => {
    const lines = Object.entries(copy).flatMap(([slot, text]) =>
        Object.entries(text).map(([lang, line]) => [`${slot}.${lang}`, line]),
    );

    test("every slot is filled in both languages", () => {
        for (const text of Object.values(copy)) {
            expect(text.id.trim()).not.toBe("");
            expect(text.en.trim()).not.toBe("");
        }
    });

    test("no em or en dash and no colon reveal", () => {
        for (const line of lines) {
            expect(line).not.toContainEqual(expect.stringMatching(/[–—]/));
            expect(line).not.toContainEqual(expect.stringMatching(/:\s/));
        }
    });

    test("never claims the Chrome Web Store has it", () => {
        for (const line of lines.filter(([, text]) => text.includes("Web Store")))
            expect(line[1]).toMatch(/belum ada|isn't on/);
    });
});
