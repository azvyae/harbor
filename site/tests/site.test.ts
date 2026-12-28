import { beforeAll, describe, expect, test } from "bun:test";
import { render } from "../scripts/build";
import copy from "../src/copy.json";
import { GUIDES, guidePath } from "../src/guides";
import { LEGAL, LEGAL_KEYS, legalPath } from "../src/legal";

const ORIGIN = "https://harbor.azvya.dev";
const HOME = { en: "/en/", id: "/" } as const;
const LANGS = ["id", "en"] as const;
type Lang = (typeof LANGS)[number];

let files: Map<string, string | Uint8Array>;
beforeAll(async () => {
    files = await render();
});

/** The file Cloudflare serves for a path, with html_handling "auto-trailing-slash". */
const fileFor = (path: string) =>
    (path.endsWith("/") ? [`${path}index.html`] : [path, `${path}.html`]).find((option) => files.has(option));
const read = (path: string) => String(files.get(fileFor(path) ?? ""));
const attr = (markup: string, pattern: RegExp) => [...markup.matchAll(pattern)].map((m) => m[1]);

const PAIRED = [HOME, ...LEGAL_KEYS.map((key) => ({ id: legalPath("id", key), en: legalPath("en", key) }))];
const ALL = LANGS.flatMap((lang) => [
    ...PAIRED.map((pair) => pair[lang]),
    ...GUIDES[lang].map((guide) => guidePath(lang, guide.slug)),
]);
const html = () => [...files.keys()].filter((path) => path.endsWith(".html"));

describe("pages", () => {
    test("every page names its language and address, and has one title, description and heading", () => {
        for (const path of ALL) {
            const page = read(path);
            expect(page).toContain(`<html lang="${path.startsWith("/en/") ? "en" : "id"}">`);
            expect(page).toContain(`<link rel="canonical" href="${ORIGIN}${path}">`);
            for (const pattern of [
                /<title>([^<]+)<\/title>/g,
                /<meta name="description" content="([^"]+)"/g,
                /<h1>(.+?)<\/h1>/g,
            ])
                expect([path, attr(page, pattern).length]).toEqual([path, 1]);
        }
    });

    test("titles and descriptions are unique and short enough for a search result", () => {
        for (const [pattern, longest] of [
            [/<title>([^<]+)<\/title>/g, 65],
            [/<meta name="description" content="([^"]+)"/g, 185],
        ] as const) {
            const found = ALL.map((path) => attr(read(path), pattern)[0]);
            expect(new Set(found).size).toBe(ALL.length);
            for (const text of found) expect([text, text.length <= longest]).toEqual([text, true]);
        }
    });

    test("pages in both languages point at each other, guides at no other language", () => {
        for (const pair of PAIRED)
            for (const lang of LANGS) {
                const page = read(pair[lang]);
                for (const other of LANGS)
                    expect(page).toContain(`hreflang="${other}" href="${ORIGIN}${pair[other]}"`);
                expect(page).toContain(`hreflang="x-default" href="${ORIGIN}${pair.id}"`);
            }
        for (const lang of LANGS)
            for (const guide of GUIDES[lang])
                expect(read(guidePath(lang, guide.slug))).not.toContain('rel="alternate"');
    });

    test("each page has a share image of its own, 1200 by 630", () => {
        const images = ALL.map((path) => attr(read(path), /property="og:image" content="([^"]+)"/g)[0]);
        expect(new Set(images).size).toBe(ALL.length);
        for (const image of images) {
            const png = files.get(new URL(image).pathname);
            expect([image, png instanceof Uint8Array]).toEqual([image, true]);
            const view = new DataView((png as Uint8Array).buffer, (png as Uint8Array).byteOffset);
            expect([view.getUint32(16), view.getUint32(20)]).toEqual([1200, 630]);
        }
    });

    test("the home page shows every section, the commands and each demo scene without JavaScript", () => {
        for (const lang of LANGS) {
            const page = read(HOME[lang]);
            for (const id of [
                "demo",
                "remote",
                "how",
                "allow",
                "commands",
                "editors",
                "reach",
                "profiles",
                "harnesses",
                "install",
                "faq",
                "privacy",
                "feedback",
                "guides",
            ])
                expect(page).toContain(`id="${id}"`);
            expect(page).toContain(
                "git clone https://github.com/azvyae/harbor\ncd harbor\n./host/install.sh",
            );
            for (const scene of ["order", "allow", "open", "take"] as const) {
                expect(page).toContain(`value="${scene}"`);
                expect(page).toContain(`data-scene="${scene}"`);
            }
            expect(page).not.toContain(`class="side-panel"`);
        }
    });

    test("no page loads anything from PingPolls by itself", () => {
        for (const path of html()) expect(read(path)).not.toMatch(/<(script|iframe|link)[^>]*pingpolls/);
    });

    test("every page links to Ko-fi, the source and the three legal pages", () => {
        for (const path of html()) {
            const lang: Lang = path.startsWith("/en/") ? "en" : "id";
            const targets = attr(read(path), /href="([^"]+)"/g);
            expect(targets).toContain("https://ko-fi.com/azvyae");
            expect(targets).toContain("https://github.com/azvyae/harbor");
            for (const key of LEGAL_KEYS) expect(targets).toContain(legalPath(lang, key));
        }
    });

    test("every internal link, anchor and asset resolves", () => {
        for (const file of html()) {
            const page = read(file);
            const targets = attr(page, /(?:href|src)="([^"]+)"/g).filter(
                (target) => !/^(https?|mailto):/.test(target),
            );
            for (const target of targets) {
                const [path, anchor] = target.split("#");
                const there = path ? fileFor(path) : file;
                expect([file, target, there]).not.toContain(undefined);
                if (anchor)
                    expect([target, read(there ?? "").includes(`id="${anchor}"`)]).toEqual([target, true]);
            }
        }
        const css = [...files.keys()].find((name) => name.endsWith(".css")) ?? "";
        for (const url of attr(read(css), /url\("([^"]+)"\)/g))
            expect([url, files.has(url)]).toEqual([url, true]);
    });

    test("no page needs an inline script or style, which the CSP refuses", () => {
        for (const file of html()) {
            expect(read(file)).not.toMatch(/<script(?![^>]*\bsrc=)(?![^>]*ld\+json)/);
            expect(read(file)).not.toMatch(/<style|\sstyle="|\son[a-z]+="/);
        }
    });

    test("structured data parses, and its questions are the ones on the page", () => {
        for (const path of ALL) {
            const [data] = attr(read(path), /<script type="application\/ld\+json">(.+?)<\/script>/g);
            if (!data) continue;
            const graph = JSON.parse(data)["@graph"] as {
                "@type": string;
                mainEntity?: { name: string }[];
            }[];
            const asked = graph.find((node) => node["@type"] === "FAQPage")?.mainEntity ?? [];
            expect(asked.length).toBeGreaterThan(0);
            expect(asked.map((q) => q.name)).toEqual(attr(read(path), /<summary>([^<]+\?)<\/summary>/g));
        }
    });

    test("404 pages stay out of search", () => {
        expect(read("/404.html")).toContain('content="noindex"');
        expect(read("/en/404.html")).toContain('content="noindex"');
    });
});

describe("crawlers", () => {
    test("robots allows everything, AI training included, and names both sitemaps", () => {
        const robots = read("/robots.txt");
        expect(robots).toContain("Allow: /");
        expect(robots).not.toContain("Disallow");
        expect(robots).toContain("Content-Signal: search=yes, ai-input=yes, ai-train=yes");
        expect(robots).toContain(`Sitemap: ${ORIGIN}/sitemap.xml`);
        expect(robots).toContain(`Sitemap: ${ORIGIN}/en/sitemap.xml`);
    });

    test("llms.txt links to every English page", () => {
        for (const path of ALL.filter((path) => path.startsWith("/en/")))
            expect(read("/llms.txt")).toContain(`(${ORIGIN}${path})`);
    });

    test("the sitemaps together list every page once", () => {
        const listed = ["/sitemap.xml", "/en/sitemap.xml"].flatMap((path) =>
            attr(read(path), /<loc>([^<]+)<\/loc>/g),
        );
        expect(listed.sort()).toEqual(ALL.map((path) => ORIGIN + path).sort());
    });

    test("the sitemaps are readable in a browser", () => {
        // Chrome shows bare text when a sitemap has xhtml:link and no stylesheet.
        for (const path of ["/sitemap.xml", "/en/sitemap.xml"])
            expect(read(path)).toContain('<?xml-stylesheet type="text/css" href="/sitemap.css"?>');
        expect(read("/sitemap.css")).toContain("loc");
    });
});

test("headers refuse framing, sniffing and every other origin except the form's", () => {
    const headers = read("/_headers");
    expect(headers).toContain("Strict-Transport-Security: max-age=31536000; includeSubDomains");
    expect(headers).toContain("X-Content-Type-Options: nosniff");
    expect(headers).toContain("X-Frame-Options: DENY");
    expect(headers).toContain("Referrer-Policy: strict-origin-when-cross-origin");
    const [policy] = attr(headers, /Content-Security-Policy: (.+)/g);
    expect(policy).not.toContain("unsafe");
    expect(policy.split("; ").filter((rule) => /https?:|\*/.test(rule))).toEqual([
        "script-src 'self' https://pingpolls.com",
        "frame-src https://pingpolls.com",
    ]);
    expect(headers).toMatch(/\/assets\/\*\n {2}Cache-Control: .*immutable/);
});

describe("copy", () => {
    /** Every sentence in a nested value, code samples and addresses left out. */
    const sentences = (value: unknown, key = ""): string[] => {
        if (["code", "url", "slug", "next", "scene", "sources"].includes(key)) return [];
        if (typeof value === "string") return [value];
        if (value && typeof value === "object")
            return Object.entries(value).flatMap(([name, inner]) => sentences(inner, name));
        return [];
    };
    const lines = [copy, GUIDES, LEGAL].flatMap((part) => sentences(part));

    test("every slot is filled in both languages", () => {
        for (const text of Object.values(copy)) {
            expect(text.id.trim()).not.toBe("");
            expect(text.en.trim()).not.toBe("");
        }
    });

    test("both languages have fifteen guides and the same legal sections", () => {
        expect([GUIDES.id.length, GUIDES.en.length]).toEqual([15, 15]);
        for (const key of LEGAL_KEYS)
            expect(LEGAL.id[key].sections.length).toBe(LEGAL.en[key].sections.length);
    });

    test("no em or en dash and no colon reveal", () => {
        for (const line of lines) {
            expect(line).not.toMatch(/[–—]/);
            expect(line).not.toMatch(/:\s/);
        }
    });

    test("the home page names every command of the protocol, and no javascript tool", async () => {
        const { TOOLS } = await import("../../extension/protocol.js");
        for (const lang of LANGS) {
            const page = read(HOME[lang]);
            for (const { name } of TOOLS as { name: string }[])
                expect(page).toContain(`<code>${name}</code>`);
            expect(page).not.toContain("<code>javascript</code>");
        }
    });

    test("never claims the Chrome Web Store has Harbor", () => {
        for (const line of lines.filter((text) => /Harbor.*Web Store/.test(text)))
            expect(line).toMatch(/belum ada|isn't on|Limited Use/);
    });
});
