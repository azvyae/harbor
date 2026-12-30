import { expect, test } from "bun:test";
import { INSTRUCTIONS, parseKey, PROTOCOL, RUN_STEPS, replyTimeout, TOOLS, validate } from "../extension/protocol.js";

test("the command set is fixed: 25 tools, evaluate but no javascript, internal names hidden", () => {
  expect(PROTOCOL).toBe(1);
  const names = TOOLS.map((t) => t.name);
  expect(names.length).toBe(25);
  expect(names).toContain("upload_file");
  expect(names).toContain("request_sites");
  expect(names).toContain("allow_site");
  expect(names).toContain("reload_extension");
  expect(names).toContain("evaluate");
  expect(names).not.toContain("javascript");
  expect(names).not.toContain("_grant");
  expect(names).not.toContain("_request");
  for (const t of TOOLS) {
    expect(t.inputSchema.type).toBe("object");
    expect(t.description.length).toBeGreaterThan(10);
  }
  for (const s of RUN_STEPS) expect(names).toContain(s);
  expect(INSTRUCTIONS).toContain("tabs_list");
});

test("good calls pass", () => {
  const good: [string, object][] = [
    ["tabs_list", {}],
    ["profile", {}],
    ["profile", { name: "Work" }],
    ["tab_open", { url: "https://example.com" }],
    ["tab_close", { tabId: 4 }],
    ["navigate", { url: "back", tabId: 1 }],
    ["read_page", { filter: "all", maxChars: 5000 }],
    ["get_text", {}],
    ["find", { query: "Sign in" }],
    ["click", { ref: "r3" }],
    ["click", { x: 10, y: 20.5, button: "right", clickCount: 2 }],
    ["hover", { ref: "f2r7" }],
    ["drag", { fromRef: "r1", toX: 5, toY: 6 }],
    ["type", { text: "hello", ref: "r5", clear: true, submit: true }],
    ["press_key", { key: "Ctrl+Shift+K" }],
    ["select", { ref: "r2", label: "Indonesia" }],
    ["scroll", { direction: "down", amount: 300 }],
    ["scroll", { x: 1, y: 2 }],
    ["screenshot", { tabId: 3 }],
    ["wait", { ms: 0 }],
    ["wait_for", { gone: "Loading", timeoutMs: 15000 }],
    ["dialog", { accept: true, text: "yes" }],
    ["run", { tabId: 1, steps: [{ do: "click", ref: "r3" }, { do: "type", text: "x" }, { do: "press_key", key: "Enter" }, { do: "wait", ms: 100 }] }],
    ["upload_file", { ref: "r4", files: ["/home/ana/a.png", "/home/ana/b.mp4"] }],
    ["_grant", { site: "example.com", decision: "always" }],
    ["_request", { sites: ["https://example.com/a"] }],
    ["request_sites", { sites: ["a.com", "https://b.com/x"], reason: "compare prices" }],
    ["allow_site", { site: "a.com", decision: "session" }],
    ["allow_site", { sites: ["a.com", "b.com"], decision: "reject" }],
  ];
  for (const [name, args] of good) expect([name, validate(name, args)]).toEqual([name, null]);
});

test("bad calls get one sentence", () => {
  expect(validate("javascript", { code: "1" })).toContain("no tool");
  expect(validate("click", null)).toContain("must be an object");
  expect(validate("click", [])).toContain("must be an object");
  expect(validate("click", { ref: "r1", code: "x" })).toBe('click doesn\'t take "code".');
  expect(validate("tab_open", {})).toBe('tab_open needs "url".');
  expect(validate("tab_open", { url: "x".repeat(2049) })).toContain("longer than 2048");
  expect(validate("click", { ref: "#submit" })).toContain("must be a ref");
  expect(validate("click", { ref: "r1x" })).toContain("must be a ref");
  expect(validate("click", { x: 5 })).toBe("click needs ref, or both x and y.");
  expect(validate("click", { x: Infinity, y: 1 })).toContain("must be a number");
  expect(validate("click", { x: -10001, y: 1 })).toContain("from -10000 to 100000");
  expect(validate("click", { ref: "r1", clickCount: 4 })).toContain("from 1 to 3");
  expect(validate("click", { ref: "r1", button: "side" })).toContain("one of left, right, middle");
  expect(validate("tab_close", { tabId: 1.5 })).toContain("whole number");
  expect(validate("drag", { fromRef: "r1" })).toBe("drag needs toRef, or both toX and toY.");
  expect(validate("select", { ref: "r1" })).toBe("select needs value or label.");
  expect(validate("upload_file", { ref: "r1", files: [] })).toContain("1 to 20 items");
  expect(validate("upload_file", { ref: "r1", files: ["/a", 5] })).toContain('item 2 of "files"');
  expect(validate("run", { steps: [{ do: "upload_file", ref: "r1", files: ["/a"] }] })).not.toBeNull();
  expect(validate("wait_for", {})).toBe("wait_for needs at least one of text, gone, url.");
  expect(validate("wait", { ms: 10001 })).toContain("from 0 to 10000");
  expect(validate("wait_for", { text: "a", timeoutMs: 15001 })).toContain("from 0 to 15000");
  expect(validate("read_page", { maxChars: 0 })).toContain("from 1 to 100000");
  expect(validate("scroll", { amount: 100001 })).toContain("from 0 to 100000");
  expect(validate("type", { text: "x".repeat(20001) })).toContain("longer than 20000");
  expect(validate("type", { text: 5 })).toContain("must be a string");
  expect(validate("dialog", { accept: "yes" })).toContain("true or false");
  expect(validate("find", { query: "" })).toContain("can't be empty");
  expect(validate("_grant", { site: "a.com", decision: "maybe" })).toContain("one of session, always, reject");
  expect(validate("_ask", { site: "a.com" })).toContain("no tool");
  expect(validate("allow_site", { decision: "always" })).toBe("allow_site needs site or sites, not both.");
  expect(validate("allow_site", { site: "a.com", sites: ["b.com"], decision: "always" })).toBe("allow_site needs site or sites, not both.");
  expect(validate("allow_site", { sites: ["a.com", 3], decision: "always" })).toContain("item 2");
  expect(validate("request_sites", { sites: [] })).toContain("1 to 20 items");
  expect(validate("request_sites", { sites: [" "] })).toContain("item 1");
});

test("press_key keys must parse", () => {
  expect(validate("press_key", { key: "Ctrl+Banana" })).toContain('Unknown key "Banana"');
  expect(validate("press_key", { key: "Hyper+A" })).toContain('"Hyper"');
  expect(validate("press_key", { key: "x".repeat(41) })).toContain("longer than 40");
});

test("run steps are checked one by one", () => {
  expect(validate("run", { steps: [] })).toContain("1 to 100 items");
  expect(validate("run", { steps: Array(100).fill({ do: "press_key", key: "ArrowUp" }) })).toBeNull();
  expect(validate("run", { steps: Array(101).fill({ do: "wait", ms: 1 }) })).toContain("1 to 100 items");
  expect(validate("run", { steps: "click" })).toContain("must be a list");
  expect(validate("run", { steps: [{ do: "wait", ms: 1 }, 5] })).toContain("Step 2 of run must be an object");
  expect(validate("run", { steps: [{ do: "tab_open", url: "https://a.com" }] })).toContain('needs "do" set to one of');
  expect(validate("run", { steps: [{ do: "run", steps: [] }] })).toContain('needs "do"');
  expect(validate("run", { steps: [{ do: "screenshot" }] })).toContain('needs "do"');
  expect(validate("run", { steps: [{ click: "r1" }] })).toContain('needs "do"');
  expect(validate("run", { steps: [{ do: "click", ref: "r1", tabId: 2 }] })).toContain("can't have its own tabId");
  expect(validate("run", { steps: [{ do: "click", ref: "r1" }, { do: "click", ref: "bad" }] })).toContain("Step 2 of run (click)");
  expect(validate("run", { steps: [{ do: "press_key", key: "Nope" }] })).toContain("Unknown key");
  expect(validate("run", { steps: [{ do: "click", ref: "r1" }], extra: 1 })).toContain('doesn\'t take "extra"');
});

test("parseKey: named keys, characters and shortcuts", () => {
  const none = { alt: false, ctrl: false, meta: false, shift: false };
  expect(parseKey("Enter")).toEqual({ key: "Enter", code: "Enter", keyCode: 13, text: "\r", ...none });
  expect(parseKey("space")).toEqual({ key: " ", code: "Space", keyCode: 32, text: " ", ...none });
  expect(parseKey("Escape")).toMatchObject({ key: "Escape", keyCode: 27, text: "" });
  expect(parseKey("ArrowLeft")).toMatchObject({ key: "ArrowLeft", code: "ArrowLeft", keyCode: 37 });
  expect(parseKey("F5")).toMatchObject({ key: "F5", code: "F5", keyCode: 116 });
  expect(parseKey("F12")).toMatchObject({ keyCode: 123 });
  expect(parseKey("a")).toEqual({ key: "a", code: "KeyA", keyCode: 65, text: "a", ...none });
  expect(parseKey("Shift+a")).toEqual({ key: "A", code: "KeyA", keyCode: 65, text: "A", ...none, shift: true });
  expect(parseKey("Ctrl+B")).toEqual({ key: "b", code: "KeyB", keyCode: 66, text: "", ...none, ctrl: true });
  expect(parseKey("control+shift+k")).toMatchObject({ key: "K", text: "", ctrl: true, shift: true });
  expect(parseKey("Cmd+Enter")).toMatchObject({ key: "Enter", text: "", meta: true });
  expect(parseKey("Alt+7")).toMatchObject({ key: "7", code: "Digit7", keyCode: 55, text: "", alt: true });
  expect(parseKey("5")).toMatchObject({ code: "Digit5", text: "5" });
  expect(parseKey("/")).toMatchObject({ key: "/", code: "Slash", keyCode: 191, text: "/" });
  expect(parseKey("+")).toMatchObject({ key: "+", text: "+" });
  expect(parseKey("Ctrl++")).toMatchObject({ key: "+", ctrl: true, text: "" });
  expect(parseKey("é")).toMatchObject({ key: "é", text: "é" });
});

test("parseKey throws naming the bad part", () => {
  expect(() => parseKey("")).toThrow("No key");
  expect(() => parseKey("Ctrl+Nope")).toThrow('"Nope"');
  expect(() => parseKey("Super+A")).toThrow('"Super"');
  expect(() => parseKey("Ctrl+")).toThrow('Unknown key "Ctrl+"');
  expect(() => parseKey("ab")).toThrow('"ab"');
  expect(() => parseKey("\u0007")).toThrow();
});

test("evaluate is checked and gets a longer reply time", () => {
  expect(validate("evaluate", { expression: "document.title" })).toBeNull();
  expect(validate("evaluate", { expression: "" })).toContain("can't be empty");
  expect(validate("evaluate", {})).toContain('needs "expression"');
  expect(validate("evaluate", { expression: "1", timeoutMs: 600_001 })).toContain("from 1 to 600000");
  expect(validate("run", { steps: [{ do: "evaluate", expression: "1" }, { do: "press_key", key: "ArrowLeft" }] })).toBeNull();
  expect(replyTimeout("read_page", {})).toBe(90_000);
  expect(replyTimeout("evaluate", { expression: "1" })).toBe(120_000);
  expect(replyTimeout("evaluate", { expression: "1", timeoutMs: 600_000 })).toBe(690_000);
  expect(replyTimeout("run", { steps: [{ do: "wait", ms: 1 }, { do: "evaluate", expression: "1", timeoutMs: 10_000 }] })).toBe(104_000);
  expect(replyTimeout("run", { steps: Array(100).fill({ do: "evaluate", expression: "1", timeoutMs: 600_000 }) })).toBe(1_200_000);
});
