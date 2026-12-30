// Reads DASH manifests (.mpd) into plain lists of addresses to fetch. Needs DOMParser, so it runs in a page.

const kids = (node, name) => (node ? [...node.children].filter((c) => c.localName === name) : []);
const kid = (node, name) => kids(node, name)[0];
const num = (node, name, fallback) => (node?.hasAttribute(name) ? Number(node.getAttribute(name)) : fallback);

export function seconds(text) {
  const m = /^P(?:(\d+)Y)?(?:(\d+)M)?(?:([\d.]+)D)?(?:T(?:([\d.]+)H)?(?:([\d.]+)M)?(?:([\d.]+)S)?)?$/.exec(text ?? "");
  return m ? (Number(m[3]) || 0) * 86400 + (Number(m[4]) || 0) * 3600 + (Number(m[5]) || 0) * 60 + (Number(m[6]) || 0) : null;
}

const range = (text) => {
  const m = /^(\d+)-(\d*)$/.exec(text ?? "");
  return m ? `bytes=${m[1]}-${m[2]}` : undefined;
};

function fill(template, values) {
  return template.replace(/\$(\w*)(?:%0(\d+)d)?\$/g, (all, name, width) =>
    name === "" ? "$" : name in values ? String(values[name]).padStart(Number(width) || 0, "0") : all,
  );
}

/** SegmentTemplate, SegmentList and SegmentBase values can sit on the period, the set or the representation. */
function inherited(nodes, name) {
  const found = nodes.map((n) => kid(n, name)).filter(Boolean).reverse(); // nearest first
  if (!found.length) return null;
  return {
    get: (attr) => found.find((n) => n.hasAttribute(attr))?.getAttribute(attr) ?? null,
    child: (tag) => found.map((n) => kid(n, tag)).find(Boolean),
    children: (tag) => found.map((n) => kids(n, tag)).find((list) => list.length) ?? [],
  };
}

function partsOf(chain, base, id, bandwidth, length) {
  const resolve = (path) => new URL(path, base).href;
  const template = inherited(chain, "SegmentTemplate");
  if (template) {
    const scale = Number(template.get("timescale")) || 1;
    const offset = (Number(template.get("presentationTimeOffset")) || 0) / scale;
    const values = { RepresentationID: id, Bandwidth: bandwidth };
    const segments = [];
    const init = template.get("initialization");
    if (init) segments.push({ url: resolve(fill(init, values)) });
    const media = template.get("media");
    let number = Number(template.get("startNumber") ?? 1);
    const timeline = template.child("SegmentTimeline");
    const add = (time) => segments.push({ url: resolve(fill(media, { ...values, Number: number++, Time: time })) });
    if (timeline) {
      let time = 0;
      const rows = kids(timeline, "S");
      rows.forEach((row, i) => {
        time = num(row, "t", time);
        const d = num(row, "d", 0);
        let repeat = num(row, "r", 0);
        if (repeat < 0) {
          const end = num(rows[i + 1], "t", (length + offset) * scale);
          repeat = d ? Math.max(0, Math.ceil((end - time) / d - 0.01) - 1) : 0;
        }
        for (let n = 0; n <= repeat; n++, time += d) add(time);
      });
    } else {
      const d = Number(template.get("duration")) / scale;
      const count = d ? Math.ceil(length / d - 0.01) : 1;
      for (let n = 0; n < count; n++) add(n * d * scale);
    }
    return { segments, offset };
  }
  const list = inherited(chain, "SegmentList");
  const source = list ?? inherited(chain, "SegmentBase");
  const offset = (Number(source?.get("presentationTimeOffset")) || 0) / (Number(source?.get("timescale")) || 1);
  if (list) {
    const init = list.child("Initialization");
    const segments = init ? [{ url: resolve(init.getAttribute("sourceURL") ?? ""), range: range(init.getAttribute("range")) }] : [];
    for (const s of list.children("SegmentURL")) segments.push({ url: resolve(s.getAttribute("media") ?? ""), range: range(s.getAttribute("mediaRange")) });
    return { segments, offset };
  }
  return { segments: [{ url: base, whole: true }], offset }; // one ordinary file
}

export function parseMpd(text, url) {
  const mpd = new DOMParser().parseFromString(text, "text/xml").documentElement;
  if (mpd.localName !== "MPD") throw new Error("This is not a DASH manifest.");
  const total = seconds(mpd.getAttribute("mediaPresentationDuration"));
  const baseFrom = (node, base) => {
    const path = kid(node, "BaseURL")?.textContent.trim();
    return path ? new URL(path, base).href : base;
  };
  const root = baseFrom(mpd, url);
  let locked = false;
  let clock = 0;
  const tracks = new Map(); // one entry per quality, its parts spread over the periods
  const periods = kids(mpd, "Period");
  periods.forEach((period, index) => {
    const start = seconds(period.getAttribute("start")) ?? clock;
    const nextStart = seconds(periods[index + 1]?.getAttribute("start"));
    const length = seconds(period.getAttribute("duration")) ?? (nextStart ?? total ?? start) - start;
    clock = start + length;
    const periodBase = baseFrom(period, root);
    const rank = { video: 0, audio: 0 };
    for (const set of kids(period, "AdaptationSet")) {
      const setBase = baseFrom(set, periodBase);
      for (const rep of kids(set, "Representation")) {
        const read = (name) => rep.getAttribute(name) ?? set.getAttribute(name) ?? "";
        const kind = /^(video|audio)/.exec(read("contentType") || read("mimeType") || kid(set, "ContentComponent")?.getAttribute("contentType") || "")?.[1];
        if (!kind) continue;
        if (kid(set, "ContentProtection") || kid(rep, "ContentProtection")) locked = true;
        const bandwidth = Number(read("bandwidth")) || 0;
        const { segments, offset } = partsOf([period, set, rep], baseFrom(rep, setBase), rep.getAttribute("id") ?? "", bandwidth, length);
        const key = `${kind}${rank[kind]++}`;
        const track = tracks.get(key) ?? {
          id: key,
          kind,
          height: Number(read("height")) || 0,
          fps: Math.round(read("frameRate").split("/").reduce((a, b) => a / b)) || 0,
          bandwidth,
          main: kid(set, "Role")?.getAttribute("value") === "main",
          parts: [],
        };
        track.parts.push({ segments, offset: start - offset });
        tracks.set(key, track);
      }
    }
  });
  const all = [...tracks.values()];
  return {
    live: mpd.getAttribute("type") === "dynamic",
    duration: total ?? clock,
    locked,
    video: all.filter((t) => t.kind === "video").sort((a, b) => b.height - a.height || b.bandwidth - a.bandwidth),
    audio: all.filter((t) => t.kind === "audio").sort((a, b) => b.main - a.main || b.bandwidth - a.bandwidth),
  };
}
