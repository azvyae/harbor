// Writes the whole site into ./build: pages, hashed assets, sitemaps, robots and headers.
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, extname, join } from "node:path";
import { guidePage, legalPage } from "../src/article";
import { GUIDES, guidePath } from "../src/guides";
import { LEGAL, LEGAL_KEYS, legalPath } from "../src/legal";
import { homePage, notFoundPage } from "../src/page";
import { LANGS, type Lang, ORIGIN, REPO, ROOT, raw } from "../src/site";

const ROOT_DIR = join(import.meta.dir, "..");
const SRC = join(ROOT_DIR, "src");

const fingerprint = (data: string | Uint8Array) =>
    new Bun.CryptoHasher("sha256").update(data).digest("hex").slice(0, 8);

const CSP = [
    "default-src 'none'",
    "script-src 'self' https://pingpolls.com",
    "frame-src https://pingpolls.com",
    "style-src 'self'",
    "font-src 'self'",
    "img-src 'self'",
    // The pages fetch nothing. Browser tools such as Lighthouse read robots.txt under this rule.
    "connect-src 'self'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
].join("; ");

const HEADERS = `/*
  Strict-Transport-Security: max-age=31536000; includeSubDomains
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Content-Security-Policy: ${CSP}
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), geolocation=(), microphone=(self "https://pingpolls.com"), payment=()

/assets/*
  Cache-Control: public, max-age=31536000, immutable
`;

const ROBOTS = `User-agent: *
Content-Signal: search=yes, ai-input=yes, ai-train=yes
Allow: /

Sitemap: ${ORIGIN}/sitemap.xml
Sitemap: ${ORIGIN}/en/sitemap.xml
`;

/** A summary in Markdown for language models, as llmstxt.org describes it. */
const LLMS = `# Harbor

> ${raw("en", "meta.description")}

${raw("en", "hero.text")} ${raw("en", "allow.text")} ${raw("en", "commands.text")}

${raw("en", "install.needs")} ${raw("en", "install.text")}

- [Home](${ORIGIN}/en/): what it does, how it works and how to install it
- [Source code and README](${REPO}): MIT license
- [Beranda](${ORIGIN}/): the same page in Indonesian

## Guides

${GUIDES.en.map((guide) => `- [${guide.h1}](${ORIGIN}${guidePath("en", guide.slug)}): ${guide.description}`).join("\n")}

## Guides in Indonesian

${GUIDES.id.map((guide) => `- [${guide.h1}](${ORIGIN}${guidePath("id", guide.slug)}): ${guide.description}`).join("\n")}

## Policies

${LEGAL_KEYS.map((key) => `- [${LEGAL.en[key].label}](${ORIGIN}${legalPath("en", key)}): ${LEGAL.en[key].description}`).join("\n")}
`;

/** Every page of one language. Pages that exist in both languages name each other. */
function sitemap(lang: Lang): string {
    const entry = (path: string, paired?: Record<Lang, string>) => {
        const alternates = paired
            ? [...LANGS.map((l) => [l, paired[l]]), ["x-default", paired.id]]
                  .map(
                      ([code, at]) =>
                          `\n    <xhtml:link rel="alternate" hreflang="${code}" href="${ORIGIN}${at}"/>`,
                  )
                  .join("")
            : "";
        return `  <url>\n    <loc>${ORIGIN}${path}</loc>${alternates}\n  </url>`;
    };
    const entries = [
        entry(ROOT[lang], ROOT),
        ...GUIDES[lang].map((guide) => entry(guidePath(lang, guide.slug))),
        ...LEGAL_KEYS.map((key) =>
            entry(legalPath(lang, key), { id: legalPath("id", key), en: legalPath("en", key) }),
        ),
    ];
    return `<?xml version="1.0" encoding="UTF-8"?>
<?xml-stylesheet type="text/css" href="/sitemap.css"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${entries.join("\n")}
</urlset>
`;
}

/** The whole site, as the path of each file and what is in it. */
export async function render(): Promise<Map<string, string | Uint8Array>> {
    const files = new Map<string, string | Uint8Array>();
    const served = new Map<string, string>();
    const publish = (name: string, data: string | Uint8Array) => {
        const ext = extname(name);
        const path = `/assets/${name.slice(0, -ext.length)}.${fingerprint(data)}${ext}`;
        files.set(path, data);
        served.set(name, path);
    };
    const assets = (name: string) => {
        const path = served.get(name);
        if (!path) throw new Error(`No asset named ${name} in src/assets`);
        return path;
    };

    for (const entry of readdirSync(join(SRC, "assets"), { recursive: true, withFileTypes: true })) {
        if (!entry.isFile() || extname(entry.name) === ".txt") continue;
        const file = join(entry.parentPath, entry.name);
        publish(file.slice(join(SRC, "assets").length + 1), readFileSync(file));
    }
    const css = readFileSync(join(SRC, "styles.css"), "utf8");
    publish(
        "styles.css",
        css.replace(/url\("assets\/([^"]+)"\)/g, (_, name) => `url("${assets(name)}")`),
    );
    const bundle = await Bun.build({
        entrypoints: [join(SRC, "main.js")],
        minify: true,
        target: "browser",
    });
    publish("main.js", await bundle.outputs[0].text());

    for (const lang of LANGS) {
        files.set(`${ROOT[lang]}index.html`, homePage(lang, assets));
        files.set(`${ROOT[lang]}404.html`, notFoundPage(lang, assets));
        files.set(`${ROOT[lang]}sitemap.xml`, sitemap(lang));
        for (const guide of GUIDES[lang])
            files.set(`${guidePath(lang, guide.slug)}.html`, guidePage(lang, guide, assets));
        for (const key of LEGAL_KEYS) files.set(`${legalPath(lang, key)}.html`, legalPage(lang, key, assets));
    }
    for (const name of readdirSync(join(SRC, "og")))
        files.set(`/og/${name}`, readFileSync(join(SRC, "og", name)));
    files.set("/sitemap.css", readFileSync(join(SRC, "sitemap.css")));
    files.set("/robots.txt", ROBOTS);
    files.set("/llms.txt", LLMS);
    files.set("/_headers", HEADERS);
    return files;
}

if (import.meta.main) {
    const start = performance.now();
    const out = join(ROOT_DIR, "build");
    rmSync(out, { force: true, recursive: true });
    for (const [path, data] of await render()) {
        const file = join(out, path);
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, data);
    }
    console.log(`Built ./build in ${Math.round(performance.now() - start)} ms`);
}
