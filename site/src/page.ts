/** The home page and the 404 page. */
import { demo } from "./demo";
import { icon } from "./icons";
import { CONNECTIONS, EXTENSIONS_PAGE, HARNESSES, INSTALL_COMMANDS, PIN_PROFILE } from "./install";
import { LEGAL, LEGAL_KEYS, legalPath } from "./legal";
import { type Assets, code, contours, document, kofiButton, questionData, questions } from "./shell";
import {
    escapeHtml,
    FORM,
    html,
    KOFI,
    type Lang,
    ORIGIN,
    plain,
    REPO,
    ROOT,
    raw,
    type Slot,
    VERSION,
} from "./site";

const TABS: { slot: Slot; icon: "doc" | "app" | "mail" | "bank"; moored: boolean }[] = [
    { slot: "demo.tab1", icon: "doc", moored: true },
    { slot: "demo.tab2", icon: "app", moored: true },
    { slot: "demo.tab3", icon: "mail", moored: false },
    { slot: "demo.tab4", icon: "bank", moored: false },
];

/** A real screen of the side panel. Sizes are CSS pixels at 1x. */
function panel(lang: Lang, assets: Assets, name: string, alt: Slot, eager = false): string {
    return `<img class="panel" src="${assets(`img/${name}.webp`)}" width="360" height="620" alt="${plain(lang, alt)}"${eager ? ' fetchpriority="high"' : ' loading="lazy"'} decoding="async">`;
}

function hero(lang: Lang, assets: Assets): string {
    const tabs = TABS.map(
        (tab) => `<li><button class="vessel" type="button" disabled aria-pressed="${tab.moored}">
<span class="hull">${icon(tab.icon)}<span class="name">${html(lang, tab.slot)}</span></span></button></li>`,
    ).join("\n");
    return `<section class="leg hero">
<div class="water">
${contours()}
<div class="pitch" id="main" tabindex="-1">
<h1>${html(lang, "hero.title")}</h1>
<p>${html(lang, "hero.text")}</p>
<p class="actions"><a class="button" href="#install">${html(lang, "hero.primary")}</a>
<a class="link" href="${REPO}">${html(lang, "github")}</a></p>
<p class="small">${html(lang, "hero.free")}</p>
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
${panel(lang, assets, `panel-chat-${lang}`, "shot.chat", true)}
</div>
</section>`;
}

/** Google's own page about the sign-ins it stops. */
const GOOGLE_SIGN_IN: Record<Lang, string> = {
    id: "https://support.google.com/accounts/answer/7675428?hl=id",
    en: "https://support.google.com/accounts/answer/7675428?hl=en",
};

/** The reason to install it: the harness gives the orders, the browser you use every day carries them out. */
function remote(lang: Lang): string {
    const ways = ([1, 2, 3, 4] as const)
        .map(
            (n) => `<div><h3>${html(lang, `remote.${n}.title`)}</h3>
<p>${html(lang, `remote.${n}.text`)}</p></div>`,
        )
        .join("\n");
    return `<section class="leg deep" id="remote">
<div class="water">
<div class="lead"><h2>${html(lang, "remote.title")}</h2>
<p>${html(lang, "remote.text")}</p></div>
<div class="ways">
${ways}
</div>
<h3>${html(lang, "remote.try")}</h3>
${code(lang, raw(lang, "remote.prompt"))}
<p class="watch-keys">${html(lang, "remote.watch")}</p>
</div>
<div class="quay"><div class="notice"><h3>${html(lang, "remote.why.title")}</h3>
<p>${html(lang, "remote.why.text")}</p>
<a href="${GOOGLE_SIGN_IN[lang]}">${html(lang, "remote.why.link")}</a></div></div>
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
</div>
</div>
<div class="quay">${panel(lang, assets, "panel-new", "shot.new")}</div>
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
<div class="quay">${panel(lang, assets, "panel-settings", "shot.settings")}</div>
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

function profiles(lang: Lang): string {
    const berth = (name: Slot, tabs: readonly Slot[]) => `<div class="berth">
<p>${html(lang, name)}</p>
<ul>${tabs.map((slot) => `<li><span class="hull">${html(lang, slot)}</span></li>`).join("")}</ul>
</div>`;
    return `<section class="leg shoal" id="profiles">
<div class="water">
<div class="lead"><h2>${html(lang, "profiles.title")}</h2>
<p>${html(lang, "profiles.text")}</p></div>
<div class="ways">
<div><h3>${html(lang, "profiles.1.title")}</h3>
<p>${html(lang, "profiles.1.text")}</p></div>
<div><h3>${html(lang, "profiles.2.title")}</h3>
<p>${html(lang, "profiles.2.text")}</p></div>
</div>
${code(lang, PIN_PROFILE)}
</div>
<div class="quay"><div class="harbour" aria-hidden="true">
${berth("profiles.work", ["demo.tab2", "demo.tab1"])}
${berth("profiles.home", ["demo.tab3"])}
</div></div>
</section>`;
}

const faq = (lang: Lang) =>
    ([7, 1, 2, 3, 4, 5, 6] as const).map((n) => ({ q: raw(lang, `faq.${n}.q`), a: raw(lang, `faq.${n}.a`) }));

function ashore(lang: Lang): string {
    const papers = LEGAL_KEYS.map(
        (key) => `<li><a href="${legalPath(lang, key)}">${escapeHtml(LEGAL[lang][key].label)}</a></li>`,
    ).join("\n");
    return `<section class="land faq" id="faq">
<h2>${html(lang, "faq.title")}</h2>
<div>
${questions(faq(lang))}
</div>
</section>
<section class="land" id="privacy">
<h2>${html(lang, "privacy.title")}</h2>
<div>
<p class="statement">${html(lang, "privacy.text")}</p>
<ul class="papers">
${papers}
</ul>
</div>
</section>
<section class="land" id="feedback">
<h2>${html(lang, "feedback.title")}</h2>
<div>
<p class="statement">${html(lang, "feedback.text")}</p>
<p class="actions"><a class="button" href="https://pingpolls.com/p/${FORM}" target="_blank" rel="noopener" data-form="${FORM}" data-title="${plain(lang, "feedback.frame")}">${html(lang, "feedback.button")}</a></p>
<p class="small">${html(lang, "feedback.note")}</p>
</div>
</section>
<section class="coffee">
${contours()}
<h2>${html(lang, "coffee.title")}</h2>
<p>${html(lang, "coffee.text")}</p>
<p class="actions">${kofiButton(lang, "long")}
<a class="link" href="${REPO}">${html(lang, "github")}</a></p>
</section>`;
}

export function homePage(lang: Lang, assets: Assets): string {
    const description = raw(lang, "meta.description");
    const app = {
        "@type": "SoftwareApplication",
        name: "Harbor",
        description,
        url: ORIGIN + ROOT[lang],
        applicationCategory: "BrowserApplication",
        operatingSystem: "macOS, Linux",
        softwareVersion: VERSION,
        license: "https://opensource.org/license/mit",
        offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
        author: { "@type": "Person", name: "Azvya Erstevan", url: "https://azvya.dev/" },
        sameAs: [REPO, KOFI],
    };
    return document(assets, {
        lang,
        title: raw(lang, "meta.title"),
        description,
        path: ROOT[lang],
        paired: ROOT,
        og: lang,
        data: [app, questionData(faq(lang))],
        main: [
            hero(lang, assets),
            demo(lang),
            remote(lang),
            how(lang, assets),
            reach(lang, assets),
            profiles(lang),
            install(lang),
            ashore(lang),
        ].join("\n"),
    });
}

export function notFoundPage(lang: Lang, assets: Assets): string {
    return document(assets, {
        lang,
        title: `${raw(lang, "notfound.title")} · Harbor`,
        description: raw(lang, "notfound.text"),
        bodyClass: "lost",
        main: `<section class="coffee" id="main">
${contours()}
<h1>${html(lang, "notfound.title")}</h1>
<p>${html(lang, "notfound.text")}</p>
<p><a class="button" href="${ROOT[lang]}">${html(lang, "notfound.link")}</a></p>
</section>`,
    });
}
