// Writes the whole site into ./build: pages, hashed assets, sitemaps, robots and headers.
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, extname, join } from "node:path";
import { homePage, notFoundPage } from "../src/page";
import { LANGS, type Lang, ORIGIN, ROOT } from "../src/site";

const ROOT_DIR = join(import.meta.dir, "..");
const SRC = join(ROOT_DIR, "src");

const fingerprint = (data: string | Uint8Array) =>
    new Bun.CryptoHasher("sha256").update(data).digest("hex").slice(0, 8);

const CSP = [
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self'",
    "font-src 'self'",
    "img-src 'self'",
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

/assets/*
  Cache-Control: public, max-age=31536000, immutable
`;

const ROBOTS = `User-agent: *
Content-Signal: search=yes, ai-input=yes, ai-train=yes
Allow: /

Sitemap: ${ORIGIN}/sitemap.xml
Sitemap: ${ORIGIN}/en/sitemap.xml
`;

function sitemap(lang: Lang): string {
    const alternates = [...LANGS.map((l) => [l, ROOT[l]]), ["x-default", ROOT.id]]
        .map(([code, path]) => `    <xhtml:link rel="alternate" hreflang="${code}" href="${ORIGIN}${path}"/>`)
        .join("\n");
    return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
  <url>
    <loc>${ORIGIN}${ROOT[lang]}</loc>
${alternates}
  </url>
</urlset>
`;
}

export function build(out = join(ROOT_DIR, "build")): void {
    const write = (path: string, data: string | Uint8Array) => {
        const file = join(out, path);
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, data);
    };
    rmSync(out, { force: true, recursive: true });

    const served = new Map<string, string>();
    const publish = (name: string, data: string | Uint8Array) => {
        const ext = extname(name);
        const path = `/assets/${name.slice(0, -ext.length)}.${fingerprint(data)}${ext}`;
        write(path, data);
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
    publish("main.js", readFileSync(join(SRC, "main.js"), "utf8"));

    for (const lang of LANGS) {
        write(`${ROOT[lang]}index.html`, homePage(lang, assets));
        write(`${ROOT[lang]}404.html`, notFoundPage(lang, assets));
        write(`${ROOT[lang]}sitemap.xml`, sitemap(lang));
        cpSync(join(SRC, "og", `${lang}.png`), join(out, ROOT[lang], "og.png"));
    }
    write("robots.txt", ROBOTS);
    write("_headers", HEADERS);
}

if (import.meta.main) {
    const start = performance.now();
    build();
    console.log(`Built ./build in ${Math.round(performance.now() - start)} ms`);
}
