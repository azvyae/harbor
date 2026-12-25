/**
 * Opens browser windows behind the one you are working in, on GNOME with Wayland.
 *
 * Wayland has no way for an app to say "open this window without focus", so there the browser's `focused: false` does
 * nothing and GNOME gives every new window the focus. GNOME's own setting `focus-new-windows` decides that: with
 * "strict" a new window opens behind. Harbor sets it for the moment its window opens, then puts "smart" back.
 * Other desktops, X11, macOS and a setting the user changed themselves are left alone.
 */
import { spawn } from "node:child_process";
import { mkdirSync, statSync } from "node:fs";
import { join } from "node:path";

// A process of its own, so the setting is put back even when the browser or the agent's harness quits in between.
// The file says that "strict" is Harbor's doing, not the user's, also after a crash. Every process that needs it holds
// a shared lock on the file; the last one to leave puts the setting back.
const SCRIPT = `
key="org.gnome.desktop.wm.preferences focus-new-windows"
leave() {
  flock -u 9
  flock -n -x 9 && [ -s "$2" ] && gsettings set $key smart && : > "$2"
}
trap '' PIPE
exec 9>>"$2" && flock -s -w 1 9 || exit 0
case "$(gsettings get $key)" in
  "'smart'") ;;
  "'strict'") [ -s "$2" ] || exit 0 ;;
  *) exit 0 ;;
esac
trap 'leave "$@"' EXIT
trap 'exit 0' TERM INT HUP
echo strict > "$2"
gsettings set $key strict || exit 0
echo ready
sleep "$1" 9>&- &
wait`;

const markerIn = (folder: string) => join(folder, "open-behind");

/** Resolves once new windows open behind, for at most `ms`; the answer ends it earlier. `folder`: Harbor's data folder. */
export function openBehind(ms: number, folder: string, env: NodeJS.ProcessEnv = process.env): Promise<() => void> {
  if (process.platform !== "linux" || !env.WAYLAND_DISPLAY || !/gnome/i.test(env.XDG_CURRENT_DESKTOP ?? "")) return Promise.resolve(() => {});
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  return new Promise((resolve) => {
    const child = spawn("sh", ["-c", SCRIPT, "sh", String(ms / 1000), markerIn(folder)], { detached: true, stdio: ["ignore", "pipe", "ignore"], env });
    const done = () => resolve(() => void child.kill());
    child.stdout.once("data", done);
    child.once("close", done);
    child.once("error", done);
    setTimeout(done, 1000).unref(); // the window matters more than where it opens
    child.unref();
  });
}

/** Puts the setting back after a crash or a power cut left it at "strict". */
export function repairBehind(folder: string, env: NodeJS.ProcessEnv = process.env) {
  const left = statSync(markerIn(folder), { throwIfNoEntry: false });
  if (left?.size) void openBehind(0, folder, env);
}
