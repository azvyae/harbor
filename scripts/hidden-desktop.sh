#!/bin/bash
# Runs a command on a GNOME desktop of its own that nobody sees, so tests can open windows without disturbing yours.
# Usage: [HIDDEN_SCREEN=2560x1440@100] [HIDDEN_SCALE=1.3333] scripts/hidden-desktop.sh <command...>
set -e
export HIDDEN_DESKTOP=1 HIDDEN_SCREEN=${HIDDEN_SCREEN:-2560x1440@60} HIDDEN_SCALE=${HIDDEN_SCALE:-1.3333}
DIR=$(mktemp -d ~/.cache/hidden-desktop.XXXX)
# Helpers of the desktop outlive it. They all know its folder.
leave() {
  set +e
  for p in /proc/[0-9]*; do [ "${p#/proc/}" != $$ ] && grep -qsF "$DIR" "$p/environ" && kill -9 "${p#/proc/}"; done
  for mount in doc gvfs; do fusermount3 -uz "$DIR/run/$mount" 2> /dev/null; done
  rm -rf "$DIR"
}
trap leave EXIT
trap 'exit 1' TERM INT
mkdir -p "$DIR"/{run,config,data}
chmod 700 "$DIR/run"
export HIDDEN_DIR=$DIR XDG_RUNTIME_DIR=$DIR/run XDG_CONFIG_HOME=$DIR/config GSETTINGS_BACKEND=keyfile
unset DISPLAY WAYLAND_DISPLAY
HERE=$(cd "$(dirname "$0")" && pwd)
export HIDDEN_HZ=${HIDDEN_SCREEN#*@}
# Without a C compiler Safari's engine keeps to 60.
cc -shared -fPIC -w -o "$DIR/vblank.so" "$HERE/hidden-vblank.c" -ldl 2> /dev/null && export HIDDEN_VBLANK=$DIR/vblank.so
dbus-run-session -- bash -c '
gsettings set org.gnome.mutter experimental-features "[\"scale-monitor-framebuffer\"]"
gsettings set org.gnome.desktop.session idle-delay 0
gsettings set org.gnome.shell welcome-dialog-last-shown-version 99
XDG_DATA_HOME=$HIDDEN_DIR/data gnome-shell --headless --no-x11 --unsafe-mode --virtual-monitor "$HIDDEN_SCREEN" --wayland-display wl-hidden > "$HIDDEN_DIR/shell.log" 2>&1 &
shell=$!
for i in $(seq 100); do [ -S "$XDG_RUNTIME_DIR/wl-hidden" ] && break; sleep 0.1; done
sleep 1.5
gdbus call --session --dest org.gnome.Shell --object-path /org/gnome/Shell --method org.gnome.Shell.Eval "Main.overview.hide()" > /dev/null
python3 -I - "$HIDDEN_SCALE" <<PY
import sys
from gi.repository import Gio, GLib
bus = Gio.bus_get_sync(Gio.BusType.SESSION)
at = ("org.gnome.Mutter.DisplayConfig", "/org/gnome/Mutter/DisplayConfig", "org.gnome.Mutter.DisplayConfig")
serial, monitors, *_ = bus.call_sync(*at, "GetCurrentState", None, None, 0, -1, None).unpack()
(name, *_), (mode, *_), _ = monitors[0]
scale = min(mode[5], key=lambda s: abs(s - float(sys.argv[1])))
bus.call_sync(*at, "ApplyMonitorsConfig", GLib.Variant("(uua(iiduba(ssa{sv}))a{sv})", (serial, 1, [(0, 0, scale, 0, True, [(name, mode[0], {})])], {})), None, 0, -1, None)
PY
export WAYLAND_DISPLAY=wl-hidden
"$@"
code=$?
kill $shell; wait $shell 2> /dev/null
exit $code' _ "$@"
