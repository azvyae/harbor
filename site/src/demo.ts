/**
 * The demo: a terminal where the order is given, and a drawn browser window with the "Agent" group. The markup is
 * the last frame of each scene, so it reads without JavaScript; `main.js` plays the way there with GSAP.
 */
import { icon } from "./icons";
import { html, type Lang, plain, type Slot } from "./site";

export const SCENES = ["order", "allow", "open", "take"] as const;
export type Scene = (typeof SCENES)[number];

/** The site the "allow" scene and the hero ask about: Indonesia's business licensing portal. */
const SITE = "oss.go.id";

const pointer = (who: "agent" | "user") =>
    `<span class="hand ${who}" data-${who}><svg viewBox="0 0 24 24" width="24" height="24"><path d="M4 2v17l4.6-4.2L11.5 22l3-1.3-2.9-7H18z"/></svg>${who === "agent" ? "<b>Agent</b>" : ""}</span>`;

const tab = (lang: Lang, name: Slot, sign: "app" | "doc" | "mail", state: string, data = "") =>
    `<span class="tab ${state}"${data}>${icon(sign)}<span>${html(lang, name)}</span></span>`;

const group = (tabs: string) =>
    `<span class="group"><span class="label" data-label>Agent</span>${tabs}</span>`;

/**
 * Harbor's question before an agent uses a new site, as a harness shows it. Its words are Harbor's own, which are
 * English in both languages. `picked` marks the answer chosen in the demo; `head` is what stands above it.
 */
export function question(lang: Lang, { picked = false, head = "Harbor" } = {}): string {
    const choice = (slot: Slot, data = "") => `<span${data}>${html(lang, slot)}</span>`;
    return `<div class="question${picked ? " picked" : ""}" data-question>
<p class="ask-head">${head}</p>
<p>${html(lang, "ask.question").replace("{site}", `<b>${SITE}</b>`)}</p>
<p class="choices">${choice("ask.session", " data-session")}${choice("ask.always")}${choice("ask.reject")}</p>
</div>`;
}

const strips: Record<Scene, (lang: Lang) => string> = {
    order: (l) =>
        tab(l, "scene.inbox", "mail", "") + group(tab(l, "scene.cloud", "app", "on in", " data-tab")),
    allow: (l) => tab(l, "scene.inbox", "mail", "") + group(tab(l, "scene.oss", "app", "on in", " data-tab")),
    open: (l) =>
        group(tab(l, "scene.app", "app", "in") + tab(l, "scene.docs", "doc", "on in", " data-tab")) +
        tab(l, "scene.inbox", "mail", ""),
    take: (l) => group(tab(l, "scene.docs", "doc", "in")) + tab(l, "scene.form", "app", "on", " data-tab"),
};

const pages: Record<Scene, (lang: Lang) => string> = {
    order: (l) => `<div class="sheet api" data-page>
<p class="crumb">${html(l, "scene.library")}</p>
<p class="h">${html(l, "scene.api")}</p>
<p>${html(l, "scene.apitext")}</p>
<p class="pay" data-pay data-before="${plain(l, "scene.enable")}" data-after="${plain(l, "scene.enabled")}">${html(l, "scene.enabled")}</p>
<i class="bar"></i><i class="bar"></i><i class="bar short"></i>
</div>`,
    allow: (l) => `<div class="sheet" data-page>
<p class="crumb">${SITE}</p>
<p class="h">${html(l, "scene.oss1")}</p>
<p class="field"><span>${html(l, "scene.oss2")}</span><b></b></p>
<p class="field"><span>${html(l, "scene.oss3")}</span><b></b></p>
<i class="bar"></i><i class="bar short"></i>
</div>`,
    open: (l) => `<div class="sheet log" data-before-page>
<p class="h">${html(l, "scene.log")}</p>
<p class="mono">POST /webhook 401</p>
<p class="mono">signature mismatch</p>
</div>
<div class="sheet docs" data-page>
<p class="h">${html(l, "scene.docs1")}</p>
<i class="bar"></i><i class="bar short"></i>
<p class="found" data-found>${html(l, "scene.docs2")}</p>
<i class="bar"></i><i class="bar"></i><i class="bar short"></i>
</div>`,
    take: (l) => `<div class="sheet form">
<p class="h">${html(l, "scene.form")}</p>
<p class="field"><span>${html(l, "scene.name")}</span><b data-fill="Sari Wulandari">Sari Wulandari</b></p>
<p class="field"><span>${html(l, "scene.email")}</span><b data-fill="sari@example.com">sari@example.com</b></p>
<p class="field"><span>${html(l, "scene.phone")}</span><b></b></p>
</div>`,
};

/** The commands the agent calls in each scene, in order. */
const CALLS: Record<Scene, readonly string[]> = {
    order: ["tab_open", "find", "click"],
    allow: ["tab_open", "read_page"],
    open: ["tab_open", "find"],
    take: ["read_page", "run"],
};

/** Words in spans, so a sentence can arrive word by word. */
const spoken = (text: string) =>
    (text.match(/(?:<code>.*?<\/code>|[^ <])+/g) ?? []).map((word) => `<span>${word}</span>`).join(" ");

/** The harness is a window of its own: the order comes from outside the browser. */
const terminal = (lang: Lang, name: Scene) => `<div class="term">
<p class="term-bar"><i></i><i></i><i></i><span>${html(lang, "scene.terminal")}</span></p>
<div class="talk">
<p class="typed" data-mine>${html(lang, `${name}.q`)}</p>
<p class="calls" data-calls>${CALLS[name].map((call) => `<span>${call}</span>`).join("")}</p>
${name === "allow" ? question(lang, { picked: true }) : ""}
<p class="theirs" data-theirs>${spoken(html(lang, `${name}.a`))}</p>
</div>
<p class="typed" data-send><span data-write data-text="${plain(lang, `${name}.q`)}"></span><i></i></p>
</div>`;

/** One scene. `role="img"` makes the drawing one picture to a screen reader; the caption says what happens in it. */
export function scene(lang: Lang, name: Scene): string {
    const hands: Record<Scene, string> = {
        order: pointer("agent"),
        allow: pointer("user"),
        open: pointer("agent"),
        take: pointer("agent") + pointer("user"),
    };
    return `<figure class="scene" data-scene="${name}">
<div class="browser" role="img" aria-label="${plain(lang, `${name}.caption`)}">
${terminal(lang, name)}
<div class="window"><div class="strip">${strips[name](lang)}</div><div class="web" data-web>${pages[name](lang)}</div></div>
${hands[name]}
</div>
<figcaption><b>${html(lang, "demo.note")}</b> ${html(lang, `${name}.caption`)}
<button class="pause" type="button" hidden data-play="${plain(lang, "demo.play")}">${html(lang, "demo.pause")}</button></figcaption>
</figure>`;
}

/** All scenes, one at a time. Radio buttons choose, so it needs no JavaScript. */
export function demo(lang: Lang): string {
    const choices = SCENES.map(
        (name, i) =>
            `<label><input type="radio" name="scene" value="${name}"${i === 0 ? " checked" : ""}><span>${html(lang, `${name}.name`)}</span></label>`,
    ).join("\n");
    return `<section class="demo" id="demo">
<div class="lead"><h2>${html(lang, "demo.title")}</h2>
<p>${html(lang, "demo.text")}</p></div>
<fieldset class="scenes">
<legend>${html(lang, "demo.pick")}</legend>
${choices}
</fieldset>
${SCENES.map((name) => scene(lang, name)).join("\n")}
</section>`;
}
