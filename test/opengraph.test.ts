import { expect, test } from "bun:test";
import { audit, missingTags } from "../extension/tools/opengraph.js";

const page = (over: object = {}) => ({ url: "https://example.com/a?x=1", title: "A page about boats", metas: [] as string[][], lang: "en", canonical: "", icon: "", h1: ["Boats"], types: [], status: 200, robotsHeader: "", raw: { title: "", metas: [] as string[][] }, ...over });
const rows = (a: any, group: string) => a.groups.find((g: any) => g.name === group).rows as string[][];

test("an empty page misses all six tags", () => {
  const a = audit(page(), null);
  expect(a.groups[0].count).toEqual([0, 6]);
  expect(a.groups[0].rows.map((r: string[]) => r[0])).toEqual(["bad", "bad", "bad", "warn", "warn", "warn"]);
  const tags = missingTags(page(), a.share).join("\n");
  expect(tags).toContain('<meta property="og:title" content="A page about boats">');
  expect(tags).toContain('<meta property="og:url" content="https://example.com/a">');
  expect(tags).toContain("summary_large_image");
});

test("a relative or badly sized picture is reported", () => {
  const metas = [["og:image", "/x.png"]];
  expect(rows(audit(page({ metas }), { width: 1200, height: 630 }), "Picture")[0][1]).toBe("Address isn't absolute");
  const good = rows(audit(page({ metas: [["og:image", "https://e.com/x.png"]] }), { width: 1200, height: 630 }), "Picture");
  expect(good.filter(([s]) => s !== "ok").map(([, t]) => t)).toEqual(["og:image:alt"]);
  expect(rows(audit(page({ metas: [["og:image", "https://e.com/x.png"]] }), { width: 100, height: 100 }), "Picture")[0][0]).toBe("bad");
});

test("tags that only JavaScript adds are called out", () => {
  const metas = [["og:title", "T"]];
  expect(rows(audit(page({ metas }), null), "What apps get")[0][1]).toBe("Added by JavaScript");
  expect(rows(audit(page({ metas, raw: { title: "", metas } }), null), "What apps get")[0][0]).toBe("ok");
});

test("quotes in a title can't break the tags", () => {
  const p = page({ title: 'Say "hi" <b>' });
  expect(missingTags(p, audit(p, null).share)[0]).toBe('<meta property="og:title" content="Say &quot;hi&quot; &lt;b>">');
});
