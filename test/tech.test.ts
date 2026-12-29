import { expect, test } from "bun:test";
import { detect, parsePattern, questions, slim, versionOf } from "../extension/tools/tech-match.js";

const LIST = {
  Nginx: { cats: [22], website: "https://nginx.org", icon: "x.svg", headers: { Server: "nginx(?:/([\\d.]+))?\\;version:\\1" } },
  WordPress: { cats: [1], website: "https://wordpress.org", implies: ["PHP", "MySQL\\;confidence:50"], meta: { generator: "^WordPress(?: ([\\d.]+))?\\;version:\\1" }, scriptSrc: ["/wp-(?:content|includes)/"] },
  PHP: { cats: [27], website: "https://php.net", headers: { "X-Powered-By": "^php/?([\\d.]+)?\\;version:\\1" } },
  MySQL: { cats: [34], website: "https://mysql.com" },
  Theme: { cats: [80], website: "https://t.example", requires: ["Shop"], html: ["my-theme"] },
  Shop: { cats: [6], website: "https://s.example", js: { "Shop.version": "\\;version:\\1", Shop: "" } },
  React: { cats: [12], website: "https://react.dev", dom: { "#root": { attributes: { "data-v": "([\\d.]+)\\;version:\\1" } } }, js: { "React.version": "^([\\d.]+)\\;version:\\1" } },
  Solid: { cats: [12], website: "https://solidjs.com", dom: ["[data-hk]"], excludes: ["React"] },
  Broken: { cats: [12], website: "https://b.example", html: ["(?<bad"] },
  Analytics: { cats: [10], website: "https://a.example", cookies: { "_ga_*": "" } },
};
const names = (page: object) => detect(LIST, page).map((f: any) => f.name).sort();

test("patterns and versions", () => {
  expect(parsePattern("a\\;confidence:50\\;version:\\1")).toMatchObject({ confidence: 50, version: "\\1" });
  expect(parsePattern("(?<bad")).toBeNull();
  expect(versionOf("\\1", ["", "1.2.3"])).toBe("1.2.3");
  expect(versionOf("\\1?2:1", ["", "x"])).toBe("2");
  expect(versionOf("\\1?2:1", ["", undefined])).toBe("1");
  expect(versionOf("\\1", ["", "<script>"])).toBe("");
});

test("finds by header, meta, script address, cookie, variable and element", () => {
  expect(detect(LIST, { headers: { server: "nginx/1.27.0" } })).toEqual([{ name: "Nginx", version: "1.27.0", confidence: 100, implied: false, website: "https://nginx.org", cats: [22] }]);
  const wp = detect(LIST, { meta: { generator: ["WordPress 6.8"] } });
  expect(wp.find((f: any) => f.name === "WordPress")).toMatchObject({ version: "6.8" });
  expect(wp.find((f: any) => f.name === "PHP")).toMatchObject({ implied: true, confidence: 100 });
  expect(wp.find((f: any) => f.name === "MySQL")).toMatchObject({ implied: true, confidence: 50 });
  expect(names({ cookies: { _ga_AB12: "x" } })).toEqual(["Analytics"]);
  expect(names({ js: { "React.version": "19.2.0" } })).toEqual(["React"]);
  expect(detect(LIST, { dom: { "#root": [{ attributes: { "data-v": "18.1" } }] } })[0]).toMatchObject({ name: "React", version: "18.1" });
});

test("requires and excludes", () => {
  expect(names({ html: "<div class=my-theme>" })).toEqual([]);
  expect(names({ html: "<div class=my-theme>", js: { Shop: "" } })).toEqual(["Shop", "Theme"]);
  expect(names({ dom: { "[data-hk]": [{ attributes: {} }] }, js: { "React.version": "19" } })).toEqual(["Solid"]);
});

test("asks the page only for what the rules need, and stores a slim list", () => {
  const q = questions(LIST);
  expect(q.selectors["#root"].attributes).toEqual(["data-v"]);
  expect(q.chains).toContain("React.version");
  expect((slim(LIST) as any).Nginx).not.toHaveProperty("icon");
});
