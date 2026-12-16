/** What every page shares: the head, the menu, the footer and small parts. */
import { GUIDES, guidePath } from "./guides";
import { logo } from "./icons";
import { LEGAL, LEGAL_KEYS, legalPath } from "./legal";
import {
    AZVYA,
    EMAIL,
    escapeHtml,
    html,
    KOFI,
    LANGS,
    type Lang,
    ORIGIN,
    otherLang,
    plain,
    REPO,
    ROOT,
    raw,
    VERSION,
} from "./site";

/** Source name of an asset to the address it is served at. */
export type Assets = (name: string) => string;

export interface Page {
    lang: Lang;
    title: string;
    description: string;
    /** Where the page lives, or nothing for a page that stays out of search. */
    path?: string;
    /** The page in each language, when it exists in both. */
    paired?: Record<Lang, string>;
    /** Name of the share image. */
    og?: string;
    /** Structured data for search engines. */
    data?: readonly object[];
    bodyClass?: string;
    main: string;
}

const LANG_NAME: Record<Lang, string> = { id: "Bahasa Indonesia", en: "English" };
const OG_LOCALE: Record<Lang, string> = { id: "id_ID", en: "en_US" };

/** Depth contours, as a harbour chart draws them: closed, uneven rings around one deep spot. */
export function contours(): string {
    const rings = Array.from({ length: 9 }, (_, ring) => {
        const size = 70 + ring * 62;
        const points = Array.from({ length: 48 }, (_, step) => {
            const a = (step / 48) * Math.PI * 2;
            const r = size * (1 + 0.16 * Math.sin(2 * a + 0.6) + 0.07 * Math.sin(3 * a + ring * 0.25));
            return [520 + r * 1.5 * Math.cos(a), 360 + r * 0.86 * Math.sin(a)];
        });
        const mid = (i: number) => {
            const [a, b] = [points[i % 48], points[(i + 1) % 48]];
            return `${((a[0] + b[0]) / 2).toFixed(0)} ${((a[1] + b[1]) / 2).toFixed(0)}`;
        };
        const curves = points.map((_, i) => {
            const [x, y] = points[(i + 1) % 48];
            return `Q${x.toFixed(0)} ${y.toFixed(0)} ${mid(i + 1)}`;
        });
        return `<path d="M${mid(0)}${curves.join("")}Z"/>`;
    });
    return `<svg class="contours" viewBox="0 0 1040 720" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${rings.join("")}</svg>`;
}

export function code(lang: Lang, text: string): string {
    return `<div class="code"><pre tabindex="0"><code>${escapeHtml(text)}</code></pre><button class="copy" type="button" hidden data-copied="${plain(lang, "copied")}">${html(lang, "copy")}</button></div>`;
}

export const kofiButton = (lang: Lang, size: "short" | "long"): string =>
    `<a class="button kofi" href="${KOFI}" aria-label="${plain(lang, `kofi.${size}`)}">${logo("kofi")}<span>${html(lang, `kofi.${size}`)}</span></a>`;

export const brand = (lang: Lang, assets: Assets): string =>
    `<a class="brand" href="${ROOT[lang]}"><img src="${assets("img/icon-128.png")}" width="36" height="36" alt="">Harbor</a>`;

export const questions = (faq: readonly { q: string; a: string }[]): string =>
    faq
        .map(
            ({ q, a }) =>
                `<details>\n<summary>${escapeHtml(q)}</summary>\n<p>${escapeHtml(a).replace(/`([^`]+)`/g, "<code>$1</code>")}</p>\n</details>`,
        )
        .join("\n");

export const questionData = (faq: readonly { q: string; a: string }[]): object => ({
    "@type": "FAQPage",
    mainEntity: faq.map(({ q, a }) => ({
        "@type": "Question",
        name: q,
        acceptedAnswer: { "@type": "Answer", text: a.replaceAll("`", "") },
    })),
});

function head(assets: Assets, { lang, title, description, path, paired, og, data }: Page): string {
    const [name, about] = [escapeHtml(title), escapeHtml(description)];
    const alternates = paired
        ? `${LANGS.map((l) => `<link rel="alternate" hreflang="${l}" href="${ORIGIN}${paired[l]}">`).join("\n")}
<link rel="alternate" hreflang="x-default" href="${ORIGIN}${paired.id}">
<meta property="og:locale:alternate" content="${OG_LOCALE[otherLang(lang)]}">`
        : "";
    const image = `${ORIGIN}/og/${og}.png`;
    const discovery = path
        ? `<link rel="canonical" href="${ORIGIN}${path}">
${alternates}
<meta property="og:type" content="${path === ROOT[lang] ? "website" : "article"}">
<meta property="og:site_name" content="Harbor">
<meta property="og:title" content="${name}">
<meta property="og:description" content="${about}">
<meta property="og:url" content="${ORIGIN}${path}">
<meta property="og:locale" content="${OG_LOCALE[lang]}">
<meta property="og:image" content="${image}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${name}">
<meta name="twitter:card" content="summary_large_image">`
        : '<meta name="robots" content="noindex">';
    // Data, not script: no browser runs it.
    const structured = data
        ? `<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@graph": data }).replaceAll("<", "\\u003c")}</script>`
        : "";
    return `<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${name}</title>
<meta name="description" content="${about}">
<meta name="theme-color" content="#5a1fc2">
${discovery}
<link rel="icon" type="image/png" sizes="48x48" href="${assets("img/icon-48.png")}">
<link rel="apple-touch-icon" href="${assets("img/icon-128.png")}">
<link rel="preload" href="${assets("fonts/rem.woff2")}" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${assets("styles.css")}">
<script type="module" src="${assets("main.js")}"></script>
${structured}
</head>`;
}

/** The bar that floats at the top, in the middle. */
function menu(lang: Lang, assets: Assets, there: string, home: boolean): string {
    const other = otherLang(lang);
    const at = home ? "" : ROOT[lang];
    const links = (["demo", "how", "reach", "install", "guides"] as const)
        .map((id) => `<a href="${id === "guides" ? "" : at}#${id}">${html(lang, `nav.${id}`)}</a>`)
        .join("\n");
    return `<header class="top">
${brand(lang, assets)}
<nav class="links" aria-label="${plain(lang, "nav.menu")}">
${links}
</nav>
<div class="side">
<a class="repo" href="${REPO}" aria-label="GitHub">${logo("github")}</a>
<a class="lang" href="${there}" hreflang="${other}" lang="${other}" title="${plain(lang, "nav.lang")}">${other.toUpperCase()}</a>
${kofiButton(lang, "short")}
<details class="menu">
<summary>${html(lang, "nav.menu")}</summary>
<nav aria-label="${plain(lang, "nav.menu")}">
${links}
</nav>
</details>
</div>
</header>`;
}

const column = (title: string, links: readonly (readonly [string, string])[]) =>
    `<div>
<h2>${title}</h2>
<ul>
${links.map(([name, url]) => `<li><a href="${url}">${name}</a></li>`).join("\n")}
</ul>
</div>`;

function footer(lang: Lang, assets: Assets, there: string, home: boolean): string {
    const other = otherLang(lang);
    const at = home ? "" : ROOT[lang];
    const heart = `<svg class="heart" viewBox="0 0 24 24" width="16" height="16" role="img" aria-label="${plain(lang, "footer.love.word")}"><path d="M12 21C5 15.5 2 12 2 8a5 5 0 0 1 10-1.5A5 5 0 0 1 22 8c0 4-3 7.5-10 13z"/></svg>`;
    return `<footer>
<div class="columns">
<div class="about">
${brand(lang, assets)}
<p>${html(lang, "footer.about")}</p>
${kofiButton(lang, "long")}
</div>
${column("Harbor", [
    ...(["demo", "how", "reach", "install"] as const).map(
        (id) => [html(lang, `nav.${id}`), `${at}#${id}`] as const,
    ),
    [html(lang, "faq.title"), `${at}#faq`],
])}
${column(html(lang, "footer.oss"), [
    [html(lang, "footer.source"), REPO],
    [html(lang, "footer.issues"), `${REPO}/issues`],
    [html(lang, "footer.security"), `${REPO}/security/advisories/new`],
    [html(lang, "footer.license"), `${REPO}/blob/main/LICENSE`],
])}
${column(
    html(lang, "footer.legal"),
    LEGAL_KEYS.map((key) => [escapeHtml(LEGAL[lang][key].label), legalPath(lang, key)] as const),
)}
${column(html(lang, "footer.contact"), [
    [html(lang, "footer.feedback"), `${at}#feedback`],
    [EMAIL, `mailto:${EMAIL}?subject=Harbor`],
    ["azvya.dev", AZVYA[lang]],
    ["Ko-fi", KOFI],
])}
</div>
<nav class="more" id="guides" aria-labelledby="more">
<h2 id="more">${html(lang, "guides.title")}</h2>
<ul>
${GUIDES[lang].map((guide) => `<li><a href="${guidePath(lang, guide.slug)}">${escapeHtml(guide.label)}</a></li>`).join("\n")}
</ul>
</nav>
<p class="fine">${html(lang, "harness.note")}</p>
<div class="last">
<p>${escapeHtml(raw(lang, "footer.love")).replace("{love}", heart)} <a href="${AZVYA[lang]}">Azvya</a></p>
<p>© 2026 Azvya Erstevan · v${VERSION}</p>
<p><a href="${there}" hreflang="${other}" lang="${other}">${LANG_NAME[other]}</a></p>
</div>
</footer>`;
}

export function document(assets: Assets, page: Page): string {
    const { lang, paired, path, bodyClass, main } = page;
    const there = (paired ?? ROOT)[otherLang(lang)];
    const home = path === ROOT[lang];
    return `<!doctype html>
<html lang="${lang}">
${head(assets, page)}
<body${bodyClass ? ` class="${bodyClass}"` : ""}>
<a class="skip" href="#main">${html(lang, "skip")}</a>
${menu(lang, assets, there, home)}
<main>
${main}
</main>
${footer(lang, assets, there, home)}
</body>
</html>
`.replace(/\n{2,}/g, "\n");
}
