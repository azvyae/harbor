// Media: saves the video or audio this tab plays. The sidebar's side; the work is in media/media.js.
import { api } from "../shared.js";
import { button, make } from "./ui.js";

const NEEDS = { permissions: ["downloads"], origins: ["<all_urls>"] };
const ask = (message) => api.runtime.sendMessage({ to: "media", ...message });

const clock = (s) => {
  const t = Math.round(s);
  const [h, m, sec] = [Math.floor(t / 3600), Math.floor(t / 60) % 60, String(t % 60).padStart(2, "0")];
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
};
const size = (b) => (b >= 1e9 ? `${(b / 1e9).toFixed(2)} GB` : b >= 1e6 ? `${(b / 1e6).toFixed(b < 1e7 ? 1 : 0)} MB` : `${Math.max(1, Math.round(b / 1e3))} kB`);
const host = (url) => (/^https?:/.test(url) ? new URL(url).hostname.replace(/^www\./, "") : "");
const join = (...parts) => parts.flat().filter(Boolean).join(" · ");
const ended = (job) => ["done", "failed"].includes(job.status);

export async function open(root, tab, signal) {
  if (!(await api.permissions.contains(NEEDS))) {
    const allow = button("Allow and look for media", "btn", async () => {
      if (await api.permissions.request(NEEDS)) open(root, tab, signal);
    });
    return root.replaceChildren(make("section", "card", [make("h2", "", "Two permissions, once"), make("p", "muted", "Video often comes from another site than the page, and the file has to go to your Downloads folder. Harbor only looks at a page when you open this tool."), allow]));
  }

  const picks = new Map(); // address -> chosen quality, so a refresh of the list keeps it
  const found = make("ul", "list media");
  const jobs = make("ul", "list media");
  const note = make("p", "muted");
  const more = make("div", "col");
  const downloads = make("section", "card", [make("div", "row", [make("h2", "grow", "Downloads"), button("Clear finished", "btn plain small", () => ask({ type: "clear" }))]), jobs]);
  root.replaceChildren(make("section", "card", [found, note, more]), downloads);
  downloads.hidden = true;
  note.textContent = "Looking at the page…";

  function foundRow(item) {
    const { info } = item;
    const stream = item.kind === "hls" || item.kind === "dash";
    const kind = item.media === "audio" ? "Audio" : "Video";
    const variants = info?.variants ?? [];
    const row = make("li", "find");
    const what = make("div", "grow");
    let meta = "";
    let save = () => ask({ type: "start", tab: tab.id, url: item.url });

    if (stream && !info) meta = "Looking at the stream…";
    else if (stream && (variants.length > 1 || (variants[0] && !variants[0].audioOnly && info.hasAudio))) {
      const select = make("select", "input");
      select.ariaLabel = "Quality";
      for (const v of variants) select.append(new Option(v.label, v.id ?? v.url));
      if (info.hasAudio && !variants.some((v) => v.audioOnly)) select.append(new Option("Audio only", "audio"));
      if (picks.has(item.url)) select.value = picks.get(item.url);
      const detail = make("div", "muted");
      const show = () => {
        const v = variants.find((x) => (x.id ?? x.url) === select.value);
        detail.textContent = join(info.live && "Live", info.duration && clock(info.duration), v?.size && `about ${size(v.size)}`, host(item.url));
      };
      select.addEventListener("change", () => (picks.set(item.url, select.value), show()));
      show();
      what.append(select, detail);
      save = () => ask({ type: "start", tab: tab.id, url: item.url, ...(select.value === "audio" ? { audioOnly: true } : { variant: select.value }) });
    } else if (stream) meta = join(info.live ? "Live" : kind, info.duration && clock(info.duration), host(item.url));
    else meta = join(kind, item.height && `${item.height}p`, item.duration && clock(item.duration), item.size && size(item.size), item.ext, host(item.url));

    if (meta) what.append(make("b", "cut", (stream ? tab.title : item.name) || kind), make("div", "muted", meta));
    row.append(what);
    if (info?.locked) what.append(make("div", "bad", "Copy-protected (DRM), so it can't be saved."));
    else if (!(info?.live && item.kind === "dash")) row.append(button(info?.live ? "Record" : "Save", "btn small", save));
    return row;
  }

  function progress({ fraction, time, bytes, speed, connections, kind }) {
    const left = fraction > 0.01 && speed && bytes ? (bytes / fraction - bytes) / speed : 0;
    return [
      fraction ? `${Math.floor(Math.min(1, fraction) * 100)}%` : time ? clock(time) : "",
      bytes && size(bytes),
      speed && kind !== "record" && `${size(speed)}/s`,
      left > 1 && `${clock(left)} left`,
      connections > 1 && `${connections} connections`,
    ];
  }

  function jobRow(job) {
    const running = !ended(job);
    const live = job.live || job.kind === "record";
    const name = make("b", "grow cut", job.file ?? job.title);
    name.title = name.textContent;
    const row = make("li", `job ${job.status}`, [make("div", "row", [name, running && live && job.status === "running" && !job.stage && button("Stop and save", "btn plain small", () => ask({ type: "stop", id: job.id })), running && button("Cancel", "btn plain small", () => ask({ type: "cancel", id: job.id }))])]);
    if (running) {
      const bar = make("progress");
      bar.max = 1;
      if (job.fraction && !job.stage && job.status === "running") bar.value = Math.min(1, job.fraction);
      row.append(bar);
    }
    const text = {
      queued: "Waiting for its turn",
      waiting: "Waiting for the video. Press play if it doesn't start by itself.",
      running: job.stage ?? (join(progress(job)) || "Saving"),
      saving: "Putting it in your Downloads folder",
      done: join("Saved", job.bytes && size(job.bytes)),
      failed: job.error,
    }[job.status];
    row.append(make("div", job.status === "failed" ? "bad" : "muted", text));
    return row;
  }

  let drawn = "";
  let choices = "";
  async function render() {
    const state = await ask({ type: "list", tab: tab.id });
    if (!state || state.error) {
      note.textContent = state?.error && !/cannot access/i.test(state.error) ? state.error : "The browser doesn't let extensions look at this page.";
      return;
    }
    // Redrawing while a quality list is open would close it, so only draw the finds when they changed.
    const key = JSON.stringify(state.items);
    if (key !== drawn) found.replaceChildren(...state.items.map(foundRow)), (drawn = key);

    const recording = !!state.record;
    const empty = !state.items.length && !recording;
    const canRecord = state.player && !state.locked && !recording;
    note.textContent = state.locked
      ? "This page plays copy-protected (DRM) video. The browser never gets it unlocked, so it can't be saved."
      : recording
        ? "Recording this tab. Leave it open until it is done."
        : canRecord
          ? state.items.length
            ? "If saving fails, record the player instead."
            : "This player hides where its video comes from. Harbor can reload the page and record everything the player loads. It skips ahead by itself, muted, so it's quicker than watching."
          : empty
            ? state.watched
              ? "Watching this tab. Press play on the page, and it shows up here."
              : "Nothing found. Press play on the page and look again, or have Harbor reload the page and watch what it loads."
            : "";
    const next = JSON.stringify([canRecord, empty, state.watched, recording]);
    if (next !== choices) {
      choices = next;
      more.replaceChildren(
        ...[
          canRecord && button("Record the player", state.items.length ? "btn plain" : "btn", () => ask({ type: "record", tab: tab.id })),
          empty && !canRecord && !state.watched && button("Reload and watch this tab", "btn", () => ask({ type: "watch", tab: tab.id })),
          state.watched && !recording && button("Stop watching", "btn plain", () => ask({ type: "unwatch", tab: tab.id })),
        ].filter(Boolean),
      );
    }
    downloads.hidden = !state.jobs.length;
    downloads.querySelector("button").hidden = !state.jobs.some(ended);
    jobs.replaceChildren(...state.jobs.toSorted((a, b) => ended(a) - ended(b)).map(jobRow));
  }

  let pending = 0;
  const soon = () => (pending ||= setTimeout(() => ((pending = 0), render()), 60));
  const heard = (message) => void (message.to === "media-ui" && soon());
  api.runtime.onMessage.addListener(heard);
  signal?.addEventListener("abort", () => (api.runtime.onMessage.removeListener(heard), clearTimeout(pending)));
  await render();
}
