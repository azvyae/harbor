/** The home page and the 404 page. */
import { demo, question } from "./demo";
import { icon } from "./icons";
import {
    COMMANDS,
    CONNECTIONS,
    EXTENSIONS_PAGE,
    FIREFOX_PAGE,
    HARNESSES,
    INSTALL_COMMANDS,
    PIN_PROFILE,
} from "./install";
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

const GESIT = "https://gesit.azvya.dev";

const TABS: { slot: Slot; icon: "doc" | "app" | "mail" | "bank"; moored: boolean }[] = [
    { slot: "demo.tab1", icon: "doc", moored: true },
    { slot: "demo.tab2", icon: "app", moored: true },
    { slot: "demo.tab3", icon: "mail", moored: false },
    { slot: "demo.tab4", icon: "bank", moored: false },
];

/** Two to four short blocks side by side, each a title and a sentence or two. */
const ways = (lang: Lang, prefix: "remote" | "allow" | "commands" | "profiles", count: number) =>
    `<div class="ways">
${Array.from(
    { length: count },
    (_, i) => `<div><h3>${html(lang, `${prefix}.${i + 1}.title` as Slot)}</h3>
<p>${html(lang, `${prefix}.${i + 1}.text` as Slot)}</p></div>`,
).join("\n")}
</div>`;

function hero(lang: Lang, assets: Assets): string {
    const tabs = TABS.map(
        (tab) => `<li><button class="vessel" type="button" disabled aria-pressed="${tab.moored}">
<span class="hull">${icon(tab.icon)}<span class="name">${html(lang, tab.slot)}</span></span></button></li>`,
    ).join("\n");
    const head = `<img src="${assets("img/icon-48.png")}" width="22" height="22" alt="">Harbor`;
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
<figure class="asked">
${question(lang, { head })}
<figcaption>${html(lang, "ask.caption")}</figcaption>
</figure>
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
    return `<section class="leg deep" id="remote">
<div class="water">
<div class="lead"><h2>${html(lang, "remote.title")}</h2>
<p>${html(lang, "remote.text")}</p></div>
${ways(lang, "remote", 4)}
<h3>${html(lang, "remote.try")}</h3>
${code(lang, raw(lang, "remote.prompt"))}
<p class="watch-keys">${html(lang, "remote.watch")}</p>
</div>
<div class="quay"><div class="notice"><h3>${html(lang, "remote.why.title")}</h3>
<p>${html(lang, "remote.why.text")}</p>
<a href="${GOOGLE_SIGN_IN[lang]}">${html(lang, "remote.why.link")}</a></div></div>
</section>`;
}

function how(lang: Lang): string {
    const steps = ([1, 2, 3, 4] as const)
        .map(
            (n) => `<li><h3>${html(lang, `how.${n}.title`)}</h3>
<p>${html(lang, `how.${n}.text`)}</p></li>`,
        )
        .join("\n");
    return `<section class="leg shoal" id="how">
<div class="water">
<div class="lead"><h2>${html(lang, "how.title")}</h2>
<p>${html(lang, "how.text")}</p></div>
<ol class="route">
${steps}
</ol>
</div>
<div class="quay"><p class="notice">${html(lang, "how.note")}</p></div>
</section>`;
}

/** The question Harbor asks before an agent uses a site that is new to the profile. */
function allow(lang: Lang): string {
    return `<section class="leg deep" id="allow">
<div class="water">
<div class="lead"><h2>${html(lang, "allow.title")}</h2>
<p>${html(lang, "allow.text")}</p></div>
${ways(lang, "allow", 3)}
<p class="watch">${html(lang, "allow.blocked")}</p>
</div>
<div class="quay"><p class="notice">${html(lang, "allow.window")}</p></div>
</section>`;
}

function commands(lang: Lang): string {
    const names = COMMANDS.map((name) => `<li><code>${escapeHtml(name)}</code></li>`).join("");
    return `<section class="leg shoal" id="commands">
<div class="water">
<div class="lead"><h2>${html(lang, "commands.title")}</h2>
<p>${html(lang, "commands.text")}</p></div>
${ways(lang, "commands", 4)}
</div>
<div class="quay"><div class="commands"><h3>${html(lang, "commands.list")}</h3>
<ul>${names}</ul></div></div>
</section>`;
}

function editors(lang: Lang): string {
    return `<section class="leg shallow" id="editors">
<div class="water">
<div class="lead"><h2>${html(lang, "editors.title")}</h2>
<p>${html(lang, "editors.text")}</p></div>
<div class="prose">
<p>${html(lang, "editors.canvas")}</p>
<p>${html(lang, "editors.desktop").replace("{gesit}", `<a href="${GESIT}">Gesit</a>`)}</p>
</div>
</div>
<div class="quay"><p class="notice">${html(lang, "editors.firefox")}</p></div>
</section>`;
}

function reach(lang: Lang): string {
    const list = (group: "can" | "cannot", count: number) =>
        Array.from({ length: count }, (_, i) => `<li>${html(lang, `${group}.${i + 1}` as Slot)}</li>`).join(
            "\n",
        );
    return `<section class="leg deep" id="reach">
<div class="water">
<div class="lead"><h2>${html(lang, "reach.title")}</h2>
<p>${html(lang, "reach.text")}</p></div>
<div class="split">
<div class="outside"><h3>${html(lang, "cannot.title")}</h3>
<ul>
${list("cannot", 5)}
</ul></div>
<div class="inside"><h3>${html(lang, "can.title")}</h3>
<ul>
${list("can", 4)}
</ul></div>
</div>
</div>
<div class="quay"><p class="notice">${html(lang, "reach.watch")}</p></div>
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
${ways(lang, "profiles", 2)}
${code(lang, PIN_PROFILE)}
</div>
<div class="quay"><div class="harbour" aria-hidden="true">
${berth("profiles.work", ["demo.tab2", "demo.tab1"])}
${berth("profiles.home", ["demo.tab3"])}
</div></div>
</section>`;
}

function harnesses(lang: Lang): string {
    const names = HARNESSES.map((h) => `<li><a href="${h.url}">${h.name}</a></li>`).join("\n");
    return `<section class="leg shallow" id="harnesses">
<div class="water">
<div class="lead"><h2>${html(lang, "harness.title")}</h2>
<p>${html(lang, "harness.text")}</p></div>
<ul class="harness">
${names}
<li>${html(lang, "harness.other")}</li>
</ul>
</div>
<div class="quay"><p class="notice">${html(lang, "harness.note")}</p></div>
</section>`;
}

function install(lang: Lang): string {
    const extra: Record<number, string> = {
        1: code(lang, INSTALL_COMMANDS),
        2: `${code(lang, EXTENSIONS_PAGE)}
<p>${html(lang, "install.2.firefox")}</p>
${code(lang, FIREFOX_PAGE)}`,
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

const faq = (lang: Lang) =>
    ([7, 9, 8, 1, 2, 3, 4, 5, 6] as const).map((n) => ({
        q: raw(lang, `faq.${n}.q`),
        a: raw(lang, `faq.${n}.a`),
    }));

function ashore(lang: Lang): string {
    const papers = LEGAL_KEYS.map(
        (key) => `<li><a href="${legalPath(lang, key)}">${escapeHtml(LEGAL[lang][key].label)}</a></li>`,
    ).join("\n");
    return `<section class="land" id="privacy">
<h2>${html(lang, "privacy.title")}</h2>
<div>
<p class="statement">${html(lang, "privacy.text")}</p>
<ul class="papers">
${papers}
</ul>
</div>
</section>
<section class="land faq" id="faq">
<h2>${html(lang, "faq.title")}</h2>
<div>
${questions(faq(lang))}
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
        applicationSubCategory: "Browser extension",
        operatingSystem: "macOS, Linux",
        browserRequirements: "Chrome 121 or newer, another Chromium browser, or Firefox 140 or newer",
        softwareVersion: VERSION,
        license: "https://opensource.org/license/mit",
        isAccessibleForFree: true,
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
            how(lang),
            allow(lang),
            commands(lang),
            editors(lang),
            reach(lang),
            profiles(lang),
            harnesses(lang),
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
