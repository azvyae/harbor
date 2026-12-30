// Reads HLS playlists (.m3u8): the qualities, the parts, and whether it is live or copy-protected.

const absolute = (uri, base) => {
  try {
    return new URL(uri, base).href;
  } catch {
    return uri;
  }
};

export function attrs(text) {
  const out = {};
  for (const [, key, value] of text.matchAll(/([A-Z0-9-]+)=("[^"]*"|[^,]*)/g)) out[key] = value.replace(/^"|"$/g, "");
  return out;
}

export const isPlaylist = (text) => /^\uFEFF?\s*#EXTM3U/.test(text);
export const isMaster = (text) => text.includes("#EXT-X-STREAM-INF");

/** Rewrites every address to a full one, so the playlist still works once it is moved. */
export function absolutize(text, base) {
  return text
    .replace(/^\uFEFF?\s*/, "")
    .split(/\r?\n/)
    .map((line) => {
      if (line.includes("{$")) return line;
      if (line.startsWith("#")) return line.replace(/URI="([^"]+)"/g, (_, uri) => `URI="${absolute(uri, base)}"`);
      return line.trim() ? absolute(line.trim(), base) : line;
    })
    .join("\n");
}

export function parseMaster(text, base) {
  const lines = absolutize(text, base).split("\n");
  const audio = [];
  const variants = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith("#EXT-X-MEDIA:")) {
      const a = attrs(line);
      if (a.TYPE === "AUDIO") audio.push({ group: a["GROUP-ID"], url: a.URI ?? null, first: a.DEFAULT === "YES" ? 2 : a.AUTOSELECT === "YES" ? 1 : 0 });
    } else if (line.startsWith("#EXT-X-STREAM-INF:")) {
      const a = attrs(line);
      const url = lines.slice(i + 1).find((l) => l && !l.startsWith("#"));
      if (!url) continue;
      const codecs = a.CODECS ?? "";
      variants.push({
        url,
        group: a.AUDIO,
        height: Number(a.RESOLUTION?.split("x")[1]) || 0,
        fps: Math.round(Number(a["FRAME-RATE"])) || 0,
        bandwidth: Number(a["AVERAGE-BANDWIDTH"] ?? a.BANDWIDTH) || 0,
        audioOnly: !a.RESOLUTION && !!codecs && !/avc|hvc|hev|dvh|vp0?[89]|av01/i.test(codecs),
      });
    }
  }
  for (const v of variants) v.audioUrl = audio.filter((a) => a.group === v.group).sort((a, b) => b.first - a.first)[0]?.url ?? null;
  const seen = new Set();
  return {
    children: [...variants.map((v) => v.url), ...audio.map((a) => a.url).filter(Boolean)],
    variants: variants
      .sort((a, b) => b.height - a.height || b.bandwidth - a.bandwidth)
      .filter((v) => !seen.has(v.url) && seen.add(v.url)),
  };
}

export function parseMedia(text, base) {
  const segments = [];
  let duration = 0;
  let next = 0;
  let locked = false;
  for (const line of absolutize(text, base).split("\n")) {
    if (line.startsWith("#EXTINF:")) next = parseFloat(line.slice(8)) || 0;
    else if (line.startsWith("#EXT-X-KEY:")) {
      const a = attrs(line);
      // AES-128 with a plain key is ordinary transport encryption that every player handles. The rest is copy protection.
      if (a.METHOD?.startsWith("SAMPLE-AES") || (a.METHOD === "AES-128" && (a.KEYFORMAT ?? "identity") !== "identity")) locked = true;
    } else if (line && !line.startsWith("#")) {
      segments.push(line);
      duration += next;
      next = 0;
    }
  }
  const live = !/#EXT-X-ENDLIST/.test(text) && !/#EXT-X-PLAYLIST-TYPE:\s*VOD/i.test(text);
  return { segments, duration, live, locked };
}

/** A small playlist that offers only the picked quality and its sound. */
export function onlyVariant({ url, audioUrl }) {
  return [
    "#EXTM3U",
    ...(audioUrl ? [`#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",NAME="a",DEFAULT=YES,AUTOSELECT=YES,URI="${audioUrl}"`] : []),
    `#EXT-X-STREAM-INF:BANDWIDTH=1000000${audioUrl ? ',AUDIO="a"' : ""}`,
    url,
    "",
  ].join("\n");
}
