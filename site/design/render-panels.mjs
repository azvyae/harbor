// Renders real screens of Harbor's side panel as PNG, with a stubbed chrome API and a pretend OpenCode server.
// node design/render-panels.mjs <folder whose node_modules has @playwright/test> <Harbor's extension folder> <output folder>
// The site ships them as WebP in src/assets/img, under the name panel-<name>.webp.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { extname, join, resolve } from "node:path";

const [, , playwright, extension, out] = process.argv;
const { chromium } = createRequire(resolve(playwright, "package.json"))("@playwright/test");
const b = await chromium.launch();
async function shot(name, { w = 360, h = 620, control = true, msgs = null, settings = false }) {
    const ctx = await b.newContext({
        viewport: { width: w, height: h },
        deviceScaleFactor: 2,
        colorScheme: "light",
    });
    const p = await ctx.newPage();
    p.on("pageerror", (e) => console.log(name, "ERR", e.message));
    const types = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html", ".png": "image/png" };
    await p.route("**/*", (r) => {
        const u = new URL(r.request().url());
        if (u.port === "4096") {
            const j = (x) =>
                r.fulfill({
                    status: 200,
                    headers: { "access-control-allow-origin": "*" },
                    contentType: "application/json",
                    body: JSON.stringify(x),
                });
            if (u.pathname === "/project")
                return j([
                    { id: "p1", worktree: "/home/me/toko", name: name.endsWith("en") ? "shop" : "toko" },
                ]);
            if (u.pathname === "/session")
                return j([
                    {
                        id: "s1",
                        title: name.endsWith("en") ? "Checkout page" : "Halaman checkout",
                        directory: "/home/me/toko",
                        time: { updated: 2 },
                    },
                ]);
            if (u.pathname === "/session/status") return j({});
            if (u.pathname.endsWith("/message")) return j(msgs ?? []);
            return j([]);
        }
        try {
            return r.fulfill({
                status: 200,
                contentType: types[extname(u.pathname)],
                body: readFileSync(join(extension, u.pathname)),
            });
        } catch {
            return r.fulfill({ status: 404, body: "" });
        }
    });
    await p.addInitScript(
        ({ control, msgs }) => {
            const ev = { addListener() {} };
            const t = (h, m) => new Date(2026, 11, 16, h, m).getTime();
            const local = {
                provider: "opencode",
                harness: "opencode",
                consent: 2,
                controlEnabled: control,
                allowJs: false,
                blocked: ["mybank.com", "mail.google.com", "github.com/settings"],
                "lastThread:opencode": msgs ? "s1" : null,
                "lastProject:opencode": msgs ? "/home/me/toko" : null,
            };
            const session = {
                browserLink: "connected",
                profile: "Work",
                activity: [
                    { at: t(14, 7), name: "screenshot", summary: "", ok: true },
                    { at: t(14, 7), name: "click", summary: "e14", ok: true },
                    { at: t(14, 6), name: "type", summary: '"SKU-204"', ok: true },
                    { at: t(14, 6), name: "read_page", summary: "", ok: true },
                    { at: t(14, 5), name: "tab_open", summary: "http://localhost:3000", ok: true },
                ],
            };
            const area = (o) => ({
                get: async (k) => {
                    if (k == null) return { ...o };
                    if (typeof k === "string") k = [k];
                    if (Array.isArray(k))
                        return Object.fromEntries(k.filter((x) => o[x] != null).map((x) => [x, o[x]]));
                    return Object.fromEntries(Object.entries(k).map(([a, d]) => [a, o[a] ?? d]));
                },
                set: async (v) => Object.assign(o, v),
                remove: async () => {},
            });
            window.chrome = {
                storage: { local: area(local), session: area(session), onChanged: ev },
                permissions: { contains: async () => true, request: async () => true, onRemoved: ev },
                tabs: {
                    query: async () => [{ id: 1, title: "Checkout", url: "http://localhost:3000/checkout" }],
                    onActivated: ev,
                    onUpdated: ev,
                },
                runtime: {
                    sendMessage: async () => ({}),
                    getManifest: () => ({}),
                    onMessage: ev,
                    id: "x",
                },
                identity: { getRedirectURL: () => "" },
            };
        },
        { control, msgs },
    );
    await p.goto("http://panel.local/sidepanel.html");
    await p.waitForTimeout(700);
    if (settings) {
        await p.click("#settingsBtn");
        await p.waitForTimeout(400);
    }
    await p.screenshot({ path: join(out, `${name}.png`) });
    await ctx.close();
}
const m = (id, role, text) => ({ info: { id, role, modelID: "" }, parts: [{ type: "text", text }] });
const chat = (q, a) => [m("1", "user", q), m("2", "assistant", a)];
await shot("new", {});
await shot("chat-id", {
    msgs: chat(
        "Kenapa tombol bayar di halaman ini nggak bisa diklik?",
        "Tombolnya tertutup banner cookie di layar sempit.\n\n- `#cookie-bar` menutup 72px bagian bawah\n- Tombol bayar ada persis di area itu\n\nPosisi banner sudah dipindah di `checkout.css`. Tombolnya diklik ulang di tab ini dan halaman pembayaran terbuka.",
    ),
});
await shot("chat-en", {
    msgs: chat(
        "Why does the pay button on this page not respond?",
        "The cookie banner covers it on narrow screens.\n\n- `#cookie-bar` takes the bottom 72px\n- The pay button sits right under it\n\nThe banner now sits higher in `checkout.css`. Clicking the button again in this tab opens the payment page.",
    ),
});
await shot("settings", { settings: true });
await b.close();
