import { CONNECTIONS, EXTENSIONS_PAGE, HARNESSES, INSTALL_COMMANDS } from "./install";
import {
    EMAIL,
    escapeHtml,
    html,
    LANGS,
    type Lang,
    ORIGIN,
    otherLang,
    plain,
    REPO,
    ROOT,
    type Slot,
} from "./site";

/** Source name of an asset to the address it is served at. */
export type Assets = (name: string) => string;

const LANG_NAME: Record<Lang, string> = { id: "Indonesia", en: "English" };
const OG_LOCALE: Record<Lang, string> = { id: "id_ID", en: "en_US" };

/** Depth contours, as a harbour chart draws them: closed, uneven rings around one deep spot. */
function contours(): string {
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

const ICONS = {
    doc: '<path d="M6 3h8l4 4v14H6z"/><path d="M9 12h6M9 16h6"/>',
    app: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 7 8 6 8-6"/>',
    bank: '<path d="M4 10 12 4l8 6zM6 10v8M10 10v8M14 10v8M18 10v8M4 20h16"/>',
};
const icon = (name: keyof typeof ICONS) =>
    `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;

const TABS: { slot: Slot; icon: keyof typeof ICONS; moored: boolean }[] = [
    { slot: "demo.tab1", icon: "doc", moored: true },
    { slot: "demo.tab2", icon: "app", moored: true },
    { slot: "demo.tab3", icon: "mail", moored: false },
    { slot: "demo.tab4", icon: "bank", moored: false },
];

/** A real screen of the side panel. Sizes are CSS pixels at 1x. */
function panel(lang: Lang, assets: Assets, name: string, alt: Slot, height: number, eager = false) {
    const width = name === "panel-settings" ? 317 : 360;
    return `<img class="panel" src="${assets(`img/${name}.webp`)}" width="${width}" height="${height}" alt="${plain(lang, alt)}"${eager ? ' fetchpriority="high"' : ' loading="lazy"'} decoding="async">`;
}

function code(lang: Lang, text: string): string {
    return `<div class="code"><pre tabindex="0"><code>${escapeHtml(text)}</code></pre><button class="copy" type="button" hidden data-copied="${plain(lang, "copied")}">${html(lang, "copy")}</button></div>`;
}

interface HeadOptions {
    title: string;
    description: string;
    path: string;
    indexed: boolean;
}

function head(lang: Lang, assets: Assets, { title, description, path, indexed }: HeadOptions): string {
    const url = ORIGIN + path;
    const image = `${ORIGIN}${ROOT[lang]}og.png`;
    const alternates = LANGS.map(
        (l) => `<link rel="alternate" hreflang="${l}" href="${ORIGIN}${ROOT[l]}">`,
    ).join("\n");
    const discovery = indexed
        ? `<link rel="canonical" href="${url}">
${alternates}
<link rel="alternate" hreflang="x-default" href="${ORIGIN}${ROOT.id}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Harbor">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${description}">
<meta property="og:url" content="${url}">
<meta property="og:locale" content="${OG_LOCALE[lang]}">
<meta property="og:locale:alternate" content="${OG_LOCALE[otherLang(lang)]}">
<meta property="og:image" content="${image}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${title}">
<meta name="twitter:description" content="${description}">
<meta name="twitter:image" content="${image}">`
        : '<meta name="robots" content="noindex">';
    return `<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${description}">
<meta name="theme-color" content="#5a1fc2">
${discovery}
<link rel="icon" type="image/png" sizes="48x48" href="${assets("img/icon-48.png")}">
<link rel="apple-touch-icon" href="${assets("img/icon-128.png")}">
<link rel="preload" href="${assets("fonts/rem.woff2")}" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${assets("styles.css")}">
<script src="${assets("main.js")}" defer></script>
</head>`;
}

const brand = (lang: Lang, assets: Assets) =>
    `<a class="brand" href="${ROOT[lang]}"><img src="${assets("img/icon-128.png")}" width="36" height="36" alt="">Harbor</a>`;

function hero(lang: Lang, assets: Assets): string {
    const other = otherLang(lang);
    const tabs = TABS.map(
        (tab) => `<li><button class="vessel" type="button" disabled aria-pressed="${tab.moored}">
<span class="hull">${icon(tab.icon)}<span class="name">${html(lang, tab.slot)}</span></span></button></li>`,
    ).join("\n");
    return `<section class="leg hero">
<div class="water">
${contours()}
<header class="top">
${brand(lang, assets)}
<nav>
<a href="#how">${html(lang, "nav.how")}</a>
<a href="#reach">${html(lang, "nav.reach")}</a>
<a href="#install">${html(lang, "nav.install")}</a>
<a href="#privacy">${html(lang, "nav.privacy")}</a>
</nav>
</header>
<div class="pitch" id="main" tabindex="-1">
<h1>${html(lang, "hero.title")}</h1>
<div class="offer">
<p>${html(lang, "hero.text")}</p>
<p class="actions"><a class="button" href="#install">${html(lang, "hero.primary")}</a>
<a class="link" href="${REPO}">${html(lang, "hero.source")}</a></p>
</div>
</div>
<div class="basin">
<p class="hint" hidden>${html(lang, "demo.hint")}</p>
<div class="chart">
<p class="zone zone-out">${html(lang, "demo.out")}</p>
<p class="zone zone-in">${html(lang, "demo.in")}</p>
<div class="boom" aria-hidden="true"></div>
<ul class="berths">
${tabs}
</ul>
<p class="empty" aria-live="polite" data-text="${plain(lang, "demo.empty")}"></p>
</div>
</div>
</div>
<div class="quay">
<p class="lang"><span aria-current="true">${LANG_NAME[lang]}</span>
<a href="${ROOT[other]}" hreflang="${other}" lang="${other}">${LANG_NAME[other]}</a></p>
${panel(lang, assets, `panel-chat-${lang}`, "shot.chat", 620, true)}
</div>
</section>`;
}

function how(lang: Lang, assets: Assets): string {
    const steps = ([1, 2, 3, 4] as const)
        .map(
            (n) => `<li><h3>${html(lang, `how.${n}.title`)}</h3>
<p>${html(lang, `how.${n}.text`)}</p></li>`,
        )
        .join("\n");
    const yes = html(lang, "harness.yes");
    const rows = HARNESSES.map(
        (h) => `<tr><th scope="row"><a href="${h.url}">${h.name}</a></th><td>${yes}</td><td>${yes}</td></tr>`,
    ).join("\n");
    return `<section class="leg shoal" id="how">
<div class="water">
<div class="lead"><h2>${html(lang, "how.title")}</h2>
<p>${html(lang, "how.text")}</p></div>
<ol class="route">
${steps}
</ol>
<div class="harness">
<h3 class="big">${html(lang, "harness.title")}</h3>
<p>${html(lang, "harness.text")}</p>
<table>
<thead><tr><th scope="col">${html(lang, "harness.col.name")}</th><th scope="col">${html(lang, "harness.col.chat")}</th><th scope="col">${html(lang, "harness.col.tools")}</th></tr></thead>
<tbody>
${rows}
<tr><th scope="row">${html(lang, "harness.other")}</th><td>${html(lang, "harness.viaherdr")}</td><td>${yes}</td></tr>
</tbody>
</table>
<p class="small">${html(lang, "harness.note")}</p>
</div>
</div>
<div class="quay">${panel(lang, assets, "panel-new", "shot.new", 620)}</div>
</section>`;
}

function reach(lang: Lang, assets: Assets): string {
    const list = (group: "can" | "cannot") =>
        ([1, 2, 3, 4] as const).map((n) => `<li>${html(lang, `${group}.${n}`)}</li>`).join("\n");
    return `<section class="leg deep" id="reach">
<div class="water">
<div class="lead"><h2>${html(lang, "reach.title")}</h2>
<p>${html(lang, "reach.text")}</p></div>
<div class="split">
<div class="outside"><h3>${html(lang, "cannot.title")}</h3>
<ul>
${list("cannot")}
</ul></div>
<div class="inside"><h3>${html(lang, "can.title")}</h3>
<ul>
${list("can")}
</ul></div>
</div>
<p class="watch">${html(lang, "reach.watch")}</p>
</div>
<div class="quay">${panel(lang, assets, "panel-settings", "shot.settings", 378)}</div>
</section>`;
}

function install(lang: Lang): string {
    const extra: Record<number, string> = {
        1: code(lang, INSTALL_COMMANDS),
        2: code(lang, EXTENSIONS_PAGE),
    };
    const steps = ([1, 2, 3, 4] as const)
        .map(
            (n) => `<li><h3>${html(lang, `install.${n}.title`)}</h3>
<p>${html(lang, `install.${n}.text`)}</p>
${extra[n] ?? ""}</li>`,
        )
        .join("\n");
    const connections = CONNECTIONS.map(
        (c, i) => `<details name="connect"${i === 0 ? " open" : ""}>
<summary><span>${c.name}</span><span class="where">${escapeHtml(c.where)}</span></summary>
${code(lang, c.code)}
</details>`,
    ).join("\n");
    return `<section class="leg shallow" id="install">
<div class="water">
<div class="lead"><h2>${html(lang, "install.title")}</h2>
<p>${html(lang, "install.text")}</p></div>
<ol class="steps">
${steps}
</ol>
<div class="connect">
<h3 class="big">${html(lang, "connect.title")}</h3>
<p>${html(lang, "connect.text")}</p>
${connections}
</div>
</div>
<div class="quay"><p class="notice">${html(lang, "install.needs")}</p></div>
</section>`;
}

function privacy(lang: Lang): string {
    return `<section class="land" id="privacy">
<h2>${html(lang, "privacy.title")}</h2>
<div>
<p class="statement">${html(lang, "privacy.text")}</p>
<p class="papers"><a href="${REPO}/blob/main/PRIVACY.md">${html(lang, "privacy.link")}</a>
<a href="${REPO}/security/advisories/new">${html(lang, "security.text")}</a></p>
</div>
</section>`;
}

function footer(lang: Lang, assets: Assets): string {
    const other = otherLang(lang);
    return `<footer>
${brand(lang, assets)}
<p>${html(lang, "footer.by")}<br>${html(lang, "footer.license")}</p>
<ul>
<li><a href="${REPO}">${html(lang, "footer.source")}</a></li>
<li><a href="${REPO}/issues">${html(lang, "footer.issues")}</a></li>
<li><a href="mailto:${EMAIL}">${html(lang, "footer.contact")}</a></li>
<li><a href="${ROOT[other]}" hreflang="${other}" lang="${other}">${LANG_NAME[other]}</a></li>
</ul>
</footer>`;
}

const squash = (markup: string) => markup.replace(/\n+/g, "\n");

export function homePage(lang: Lang, assets: Assets): string {
    return squash(`<!doctype html>
<html lang="${lang}">
${head(lang, assets, { title: plain(lang, "meta.title"), description: plain(lang, "meta.description"), path: ROOT[lang], indexed: true })}
<body>
<a class="skip" href="#main">${html(lang, "skip")}</a>
<main>
${hero(lang, assets)}
${how(lang, assets)}
${reach(lang, assets)}
${install(lang)}
${privacy(lang)}
</main>
${footer(lang, assets)}
</body>
</html>
`);
}

export function notFoundPage(lang: Lang, assets: Assets): string {
    return squash(`<!doctype html>
<html lang="${lang}">
${head(lang, assets, { title: `${plain(lang, "notfound.title")} · Harbor`, description: plain(lang, "notfound.text"), path: ROOT[lang], indexed: false })}
<body class="lost">
<main>
${contours()}
${brand(lang, assets)}
<h1>${html(lang, "notfound.title")}</h1>
<p>${html(lang, "notfound.text")}</p>
<p><a class="button" href="${ROOT[lang]}">${html(lang, "notfound.link")}</a></p>
</main>
</body>
</html>
`);
}
