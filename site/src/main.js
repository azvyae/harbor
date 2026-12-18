// The site's movement, with GSAP. Extras only: every page is complete without this file, and nothing moves under
// reduced motion.
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const all = (root, selector) => [...root.querySelectorAll(selector)];

// ---------- the basin: press a tab to moor it in the "Agent" group or to cast it off ----------

function basin(chart) {
    const vessels = all(chart, ".vessel");
    const empty = chart.querySelector(".empty");
    const isMoored = (vessel) => vessel.getAttribute("aria-pressed") === "true";
    for (const vessel of vessels) {
        vessel.disabled = false;
        vessel.addEventListener("click", () => {
            vessel.setAttribute("aria-pressed", String(!isMoored(vessel)));
            empty.textContent = vessels.some(isMoored) ? "" : empty.dataset.text;
        });
    }
    document.querySelector(".hint").hidden = false;
    if (still) return;
    // Arrival: the moored tabs sail in from open water, then the float line closes behind them.
    gsap.from(
        vessels.filter(isMoored).map((vessel) => vessel.firstElementChild),
        {
            x: () => -chart.clientWidth / 2,
            duration: 1.3,
            ease: "power3.out",
            stagger: 0.18,
            delay: 0.15,
            clearProps: "transform",
        },
    );
    gsap.from(".boom", { opacity: 0, scaleX: 0.94, transformOrigin: "100% 50%", duration: 0.7, delay: 0.9 });
}

// ---------- the demo scenes ----------

/** Where a pointer goes so that its tip is on `target`. */
const aim = (stage, target, across = 0.5, down = 0.55) => {
    const [a, b] = [stage.getBoundingClientRect(), target.getBoundingClientRect()];
    return { x: b.left - a.left + b.width * across, y: b.top - a.top + b.height * down };
};

const go = (tl, stage, hand, target, at, across, down) =>
    tl.to(
        hand,
        {
            x: () => aim(stage, target, across, down).x,
            y: () => aim(stage, target, across, down).y,
            duration: 0.75,
            ease: "power3.inOut",
        },
        at,
    );

const click = (tl, hand) => tl.to(hand, { scale: 0.8, duration: 0.09, yoyo: true, repeat: 1 });

/** Writes letter by letter, and can also run backwards. */
const type = (tl, box, text, duration, at) => {
    const cursor = { n: 0 };
    tl.fromTo(
        cursor,
        { n: 0 },
        {
            n: text.length,
            duration,
            ease: "none",
            snap: { n: 1 },
            onUpdate: () => {
                box.textContent = text.slice(0, cursor.n);
            },
        },
        at,
    );
};

/** The order is typed in the terminal and sent. */
const send = (tl, part) => {
    const write = part("write");
    type(tl, write, write.dataset.text, 1.5, 0.5);
    tl.fromTo(part("send"), { scale: 1 }, { scale: 0.8, duration: 0.1, yoyo: true, repeat: 1 }, ">0.2")
        .set(write, { textContent: "" })
        .from(part("mine"), { opacity: 0, y: 34, duration: 0.45, ease: "power3.out" }, "<");
};

/** A tab joins the "Agent" group: the label opens and the line runs under the tab. */
const join = (tl, stage, at) =>
    tl
        .from(
            stage.querySelector("[data-label]"),
            { width: 0, paddingInline: 0, opacity: 0, duration: 0.5, ease: "power3.out" },
            at,
        )
        .from(stage.querySelector(".group"), { "--joined": 0, duration: 0.5, ease: "power2.out" }, "<");

/** A new tab opens in the group, and its page comes up. */
const arrive = (tl, tab, page, at) =>
    tl
        .from(
            tab,
            { width: 0, minWidth: 0, paddingInline: 0, opacity: 0, duration: 0.5, ease: "power3.out" },
            at,
        )
        .from(page, { opacity: 0, y: 14, duration: 0.45, ease: "power2.out" }, "<0.15");

/** The agent's call to one of Harbor's commands shows in the terminal. */
const call = (tl, part, n, at) => tl.from(part("calls").children[n], { opacity: 0, duration: 0.2 }, at);

const answer = (tl, part, at) =>
    tl.from(part("theirs").children, { opacity: 0, y: 6, duration: 0.25, stagger: 0.045 }, at);

const SCENES = {
    order(tl, stage, part) {
        const [hand, tab, page, pay] = [part("agent"), part("tab"), part("page"), part("pay")];
        tl.set(pay, { textContent: pay.dataset.before, backgroundColor: "#1f1140" }, 0);
        send(tl, part);
        call(tl, part, 0, ">0.2");
        join(tl, stage, "<");
        arrive(tl, tab, page, "<0.1");
        call(tl, part, 1, ">0.2");
        tl.fromTo(
            hand,
            { opacity: 0, x: () => stage.clientWidth * 0.7, y: () => stage.clientHeight * 0.8 },
            { opacity: 1, duration: 0.3 },
            "<",
        );
        go(tl, stage, hand, pay, ">", 0.5);
        call(tl, part, 2, ">");
        click(tl, hand);
        tl.set(pay, { textContent: pay.dataset.after })
            .to(pay, { backgroundColor: "#0f7a46", duration: 0.25 }, "<")
            .from(pay, { scale: 0.96, duration: 0.4, ease: "back.out(3)" }, "<");
        answer(tl, part, ">0.1");
    },
    allow(tl, stage, part) {
        const [hand, tab, page, asked, pick] = [
            part("user"),
            part("tab"),
            part("page"),
            part("question"),
            part("session"),
        ];
        // The answer is not picked yet: it looks like the other two.
        tl.set(
            pick,
            { backgroundColor: "rgba(201, 178, 255, 0)", borderColor: "#4b3a76", color: "#e6dbff" },
            0,
        );
        send(tl, part);
        call(tl, part, 0, ">0.2");
        tl.from(asked, { opacity: 0, y: 14, duration: 0.45, ease: "power3.out" }, ">0.3");
        tl.fromTo(
            hand,
            { opacity: 0, x: () => stage.clientWidth * 0.3, y: () => stage.clientHeight * 0.95 },
            { opacity: 1, duration: 0.3 },
            ">0.3",
        );
        go(tl, stage, hand, pick, ">", 0.3, 0.6);
        click(tl, hand);
        tl.to(
            pick,
            { backgroundColor: "#c9b2ff", borderColor: "#c9b2ff", color: "#1f1140", duration: 0.2 },
            "<",
        ).to(hand, { opacity: 0, duration: 0.3 }, ">0.3");
        join(tl, stage, "<");
        arrive(tl, tab, page, "<0.1");
        call(tl, part, 1, ">0.2");
        answer(tl, part, ">0.1");
    },
    open(tl, stage, part) {
        const [hand, tab, page, found] = [part("agent"), part("tab"), part("page"), part("found")];
        const first = tab.previousElementSibling;
        tl.set(first, { backgroundColor: "#fff" }, 0);
        send(tl, part);
        join(tl, stage, ">-0.2");
        call(tl, part, 0, ">0.1");
        tl.set(first, { backgroundColor: "#fff0" }, ">0.2");
        arrive(tl, tab, page, ">");
        tl.fromTo(
            hand,
            { opacity: 0, x: () => stage.clientWidth * 0.6, y: 80 },
            { opacity: 1, duration: 0.3 },
            "<",
        );
        call(tl, part, 1, ">0.1");
        go(tl, stage, hand, found, "<", 0.7, 0.8);
        tl.from(found, { backgroundSize: "0% 100%", duration: 0.7, ease: "power1.inOut" }, ">-0.1");
        answer(tl, part, ">0.1");
    },
    take(tl, stage, part) {
        const [agent, user, tab] = [part("agent"), part("user"), part("tab")];
        const label = stage.querySelector(".group");
        const fields = all(stage, "[data-fill]");
        for (const field of fields) tl.set(field, { textContent: "" }, 0);
        // The tab starts inside the group: next to its neighbour, under the same line.
        tl.set(tab, { "--in": 1, x: -8 }, 0);
        send(tl, part);
        call(tl, part, 0, ">0.2");
        call(tl, part, 1, ">0.3");
        tl.fromTo(
            agent,
            { opacity: 0, x: () => stage.clientWidth * 0.6, y: 90 },
            { opacity: 1, duration: 0.3 },
            "<",
        );
        for (const field of fields) {
            go(tl, stage, agent, field.parentElement, ">", 0.75, 0.75);
            type(tl, field, field.dataset.fill, 0.6, ">");
        }
        go(tl, stage, agent, all(stage, ".field")[2], ">", 0.75, 0.75);
        tl.fromTo(
            user,
            { opacity: 0, x: () => stage.clientWidth * 0.8, y: () => stage.clientHeight * 0.6 },
            { opacity: 1, duration: 0.2 },
            "<",
        );
        go(tl, stage, user, tab, "<0.1", 0.4, 0.5);
        tl.addLabel("drag", ">0.1")
            .to(tab, { x: 26, duration: 0.6, ease: "power2.inOut" }, "drag")
            .to(user, { x: "+=34", duration: 0.6, ease: "power2.inOut" }, "drag")
            .to(tab, { "--in": 0, duration: 0.2 }, "drag+=0.3")
            .to(agent, { opacity: 0, scale: 0.6, duration: 0.25 }, "drag+=0.35")
            .fromTo(label, { scale: 1 }, { scale: 0.97, duration: 0.15, yoyo: true, repeat: 1 }, "drag+=0.35")
            .to(tab, { x: 0, duration: 0.35, ease: "back.out(2)" }, ">")
            .to(user, { opacity: 0, duration: 0.3 }, ">0.2");
        answer(tl, part, "<");
    },
};

function play(figure) {
    const stage = figure.querySelector(".browser");
    const part = (name) => stage.querySelector(`[data-${name}]`);
    const button = figure.querySelector(".pause");
    const labels = { stop: button.textContent, play: button.dataset.play };
    let [tl, wanted, seen] = [null, true, false];

    // Pointers go to measured places, so the timeline is made once the scene has a size, and again when that changes.
    const make = () => {
        tl?.revert();
        tl = null;
        if (!stage.clientWidth) return;
        tl = gsap.timeline({ paused: true, repeat: -1, repeatDelay: 4 });
        SCENES[figure.dataset.scene](tl, stage, part);
        tl.time(0.001);
    };
    const update = () => {
        tl?.paused(!(wanted && seen));
        button.textContent = wanted ? labels.stop : labels.play;
    };
    button.hidden = false;
    button.addEventListener("click", () => {
        wanted = !wanted;
        update();
    });
    let width = -1;
    new ResizeObserver(() => {
        if (stage.clientWidth === width) return;
        width = stage.clientWidth;
        make();
        update();
    }).observe(stage);
    // Runs only while it is on screen.
    new IntersectionObserver(
        ([entry]) => {
            seen = entry.isIntersecting;
            update();
        },
        { threshold: 0.35 },
    ).observe(stage);
}

// ---------- the rest of the page ----------

function scroll() {
    gsap.registerPlugin(ScrollTrigger);
    const when = (trigger, start = "top 78%") => ({ trigger, start, once: true });

    for (const drawing of all(document, ".contours"))
        gsap.to(drawing, {
            yPercent: 12,
            ease: "none",
            scrollTrigger: {
                trigger: drawing.parentElement,
                start: "top top",
                end: "bottom top",
                scrub: true,
            },
        });

    // The route draws itself as you read it.
    const route = document.querySelector(".route");
    if (route) {
        gsap.from(route, {
            "--drawn": 0,
            ease: "none",
            scrollTrigger: { trigger: route, start: "top 70%", end: "bottom 60%", scrub: 0.4 },
        });
        for (const stop of route.children)
            gsap.from(stop, {
                x: 36,
                duration: 0.7,
                ease: "power3.out",
                scrollTrigger: when(stop, "top 72%"),
            });
    }

    const inside = document.querySelector(".inside");
    if (inside) {
        gsap.from(inside, {
            xPercent: 12,
            opacity: 0,
            duration: 0.9,
            ease: "power3.out",
            scrollTrigger: when(inside),
        });
        gsap.from(all(inside, "li"), {
            x: 40,
            opacity: 0,
            stagger: 0.09,
            delay: 0.25,
            scrollTrigger: when(inside),
        });
    }
    const harbour = document.querySelector(".harbour");
    if (harbour)
        gsap.from(all(harbour, ".hull"), {
            x: -90,
            opacity: 0,
            duration: 1,
            ease: "power3.out",
            stagger: 0.16,
            scrollTrigger: when(harbour),
        });
}

const chart = document.querySelector(".chart");
if (chart) basin(chart);

if (!still) {
    scroll();
    for (const figure of all(document, ".scene")) play(figure);
}

// The feedback form is PingPolls'. Nothing is asked of them until a visitor presses the button, which is a link to
// the form's own page and stays one for a new tab or without this file.
const opener = document.querySelector("[data-form]");
opener?.addEventListener("click", (event) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    const form = document.createElement("pingpolls-container");
    form.setAttribute("formid", opener.dataset.form);
    form.setAttribute("height", "620");
    form.setAttribute("theme", "light");
    form.setAttribute("title", opener.dataset.title);
    form.tabIndex = -1;
    const script = document.createElement("script");
    script.src = "https://pingpolls.com/pingpolls.js";
    // A copy of their script from before 17 December 2026 sizes the frame with a <style>, which our CSP refuses.
    script.onload = () => {
        const frame = form.shadowRoot?.querySelector("iframe");
        if (frame)
            Object.assign(frame.style, { border: "0", display: "block", height: "100%", width: "100%" });
    };
    script.onerror = () => location.assign(opener.href);
    document.head.append(script);
    const actions = opener.parentElement;
    actions.nextElementSibling.remove();
    actions.replaceWith(form);
    form.focus({ preventScroll: true });
    ScrollTrigger.refresh();
});

// The menu on small screens closes once something in it is chosen, or the page is pressed.
const menu = document.querySelector(".menu");
document.addEventListener("click", (event) => {
    if (menu.open && !event.target.closest(".menu summary")) menu.open = false;
});
document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") menu.open = false;
});

for (const button of all(document, ".copy")) {
    if (!navigator.clipboard) break;
    const label = button.textContent;
    button.hidden = false;
    button.addEventListener("click", async () => {
        await navigator.clipboard.writeText(button.parentElement.querySelector("code").textContent);
        button.textContent = button.dataset.copied;
        setTimeout(() => {
            button.textContent = label;
        }, 2000);
    });
}
