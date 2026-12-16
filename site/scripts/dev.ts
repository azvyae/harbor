// Serves the site from memory on :4183, drawn anew for each page, with the headers and compression the real host uses.
import { extname } from "node:path";
import { gzipSync } from "bun";
import { render } from "./build";

const TYPES: Record<string, string> = {
    ".css": "text/css",
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript",
    ".png": "image/png",
    ".txt": "text/plain",
    ".webp": "image/webp",
    ".woff2": "font/woff2",
    ".xml": "application/xml",
};
let files = await render();

const server = Bun.serve({
    port: 4183,
    async fetch(request) {
        const { pathname } = new URL(request.url);
        if (!pathname.startsWith("/assets/")) files = await render();
        const path = [pathname, `${pathname}.html`, `${pathname}index.html`].find((at) => files.has(at));
        const lost = pathname.startsWith("/en/") ? "/en/404.html" : "/404.html";
        const data = files.get(path ?? lost) ?? "";
        const type = TYPES[extname(path ?? lost)] ?? "text/plain";
        const headers = new Headers({ "Content-Type": type });
        for (const [, name, value] of String(files.get("/_headers")).matchAll(/^ {2}([\w-]+): (.+)$/gm))
            if (name !== "Cache-Control" && name !== "Strict-Transport-Security") headers.set(name, value);
        if (pathname.startsWith("/assets/"))
            headers.set("Cache-Control", "public, max-age=31536000, immutable");
        const status = path ? 200 : 404;
        if (!/text|xml/.test(type)) return new Response(data, { headers, status });
        headers.set("Content-Encoding", "gzip");
        return new Response(gzipSync(Buffer.from(data)), { headers, status });
    },
});
console.log(`http://localhost:${server.port}`);
