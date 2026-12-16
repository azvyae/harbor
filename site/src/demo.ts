/**
 * The demo: a drawn Chrome window with Harbor's panel in it. The markup is the last frame of each scene, so it reads
 * without JavaScript; `main.js` plays the way there with GSAP.
 */
import { icon } from "./icons";
import { html, type Lang, plain, type Slot } from "./site";

export const SCENES = ["order", "ask", "open", "take"] as const;
export type Scene = (typeof SCENES)[number];

const pointer = (who: "agent" | "user") =>
    `<span class="hand ${who}" data-${who}><svg viewBox="0 0 24 24" width="24" height="24"><path d="M4 2v17l4.6-4.2L11.5 22l3-1.3-2.9-7H18z"/></svg>${who === "agent" ? "<b>Agent</b>" : ""}</span>`;

const tab = (lang: Lang, name: Slot, sign: "app" | "doc" | "mail", state: string, data = "") =>
    `<span class="tab ${state}"${data}>${icon(sign)}<span>${html(lang, name)}</span></span>`;

const group = (tabs: string) =>
    `<span class="group"><span class="label" data-label>Agent</span>${tabs}</span>`;

const strips: Record<Scene, (lang: Lang) => string> = {
    order: (l) =>
        tab(l, "scene.inbox", "mail", "") + group(tab(l, "scene.cloud", "app", "on in", " data-tab")),
    ask: (l) => group(tab(l, "scene.shop", "app", "on in", " data-tab")) + tab(l, "scene.inbox", "mail", ""),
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
    ask: (l) => `<div class="sheet shop">
<p class="cookie" data-cookie>${html(l, "scene.cookie")}<b>OK</b></p>
<p class="h">${html(l, "scene.cart")}</p>
<p class="line"><span>${html(l, "scene.item1")}</span><span>Rp85.000</span></p>
<p class="line"><span>${html(l, "scene.item2")}</span><span>Rp35.000</span></p>
<p class="pay" data-pay data-before="${plain(l, "scene.pay")} Rp120.000" data-after="${plain(l, "scene.paid")}">${html(l, "scene.paid")}</p>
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

const about: Record<Exclude<Scene, "order">, Slot> = {
    ask: "scene.shop",
    open: "scene.app",
    take: "scene.form",
};

/** Words in spans, so a sentence can arrive word by word. */
const spoken = (text: string) =>
    (text.match(/(?:<code>.*?<\/code>|[^ <])+/g) ?? []).map((word) => `<span>${word}</span>`).join(" ");

const sidePanel = (lang: Lang, name: Exclude<Scene, "order">) => `<div class="view">
<div class="web" data-web>${pages[name](lang)}</div>
<div class="side-panel">
<p class="panel-bar"><b>${html(lang, about[name])}</b>${icon("down")}<span></span>${icon("plus")}${icon("sliders")}</p>
<div class="talk">
<p class="mine" data-mine>${html(lang, `${name}.q`)}</p>
<p class="theirs" data-theirs>${spoken(html(lang, `${name}.a`))}</p>
</div>
<div class="write">
<p data-write data-text="${plain(lang, `${name}.q`)}"></p>
<p class="tools">${icon("clip")}${icon("app")}<span>${html(lang, about[name])}</span><b data-send>${icon("up")}</b></p>
</div>
</div>
</div>`;

/** The terminal is a window of its own: the order comes from outside Chrome. */
const terminal = (lang: Lang) => `<div class="term">
<p class="term-bar"><i></i><i></i><i></i><span>${html(lang, "scene.terminal")}</span></p>
<div class="talk">
<p class="typed" data-mine>${html(lang, "order.q")}</p>
<p class="calls" data-calls><span>tab_open</span><span>find</span><span>click</span></p>
<p class="theirs" data-theirs>${spoken(html(lang, "order.a"))}</p>
</div>
<p class="typed" data-send><span data-write data-text="${plain(lang, "order.q")}"></span><i></i></p>
</div>`;

/** One scene. `role="img"` makes the drawing one picture to a screen reader; the caption says what happens in it. */
export function scene(lang: Lang, name: Scene): string {
    const hands = {
        order: pointer("agent"),
        ask: pointer("agent"),
        open: pointer("agent"),
        take: pointer("agent") + pointer("user"),
    };
    const strip = `<div class="strip">${strips[name](lang)}</div>`;
    const drawing =
        name === "order"
            ? `${terminal(lang)}
<div class="window">${strip}<div class="web" data-web>${pages.order(lang)}</div></div>`
            : strip + sidePanel(lang, name);
    return `<figure class="scene" data-scene="${name}">
<div class="browser" role="img" aria-label="${plain(lang, `${name}.caption`)}">
${drawing}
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
