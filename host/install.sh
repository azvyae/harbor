#!/bin/sh
# One-time setup: register the native messaging host so the Harbor
# extension can start it, in Chrome-family browsers and in Firefox. Nothing runs
# in the background: the browser starts the host while the extension is open and
# stops it with the browser.
#
#   ./host/install.sh                 allow the Web Store build and a local unpacked build
#   ./host/install.sh <extension-id>  also allow another extension id
#   ./host/install.sh --uninstall
set -eu
dir=$(cd "$(dirname "$0")" && pwd)
name=io.github.azvyae.harbor

case "$(uname -s)" in
  Darwin)
    support="$HOME/Library/Application Support"
    # "_" stands for a space in folder names.
    browsers="Google/Chrome Google/Chrome_Beta Google/Chrome_Canary Chromium BraveSoftware/Brave-Browser Microsoft_Edge Vivaldi"
    data_dir="$support/harbor"
    # Firefox: "folder that must exist|folder for the host manifest".
    firefox_homes="$HOME/Library/Application Support/Mozilla|$HOME/Library/Application Support/Mozilla/NativeMessagingHosts" ;;
  Linux)
    support="${XDG_CONFIG_HOME:-$HOME/.config}"
    browsers="google-chrome google-chrome-beta google-chrome-unstable chromium BraveSoftware/Brave-Browser microsoft-edge vivaldi"
    data_dir="${XDG_DATA_HOME:-$HOME/.local/share}/harbor"
    firefox_homes="$HOME/.mozilla|$HOME/.mozilla/native-messaging-hosts
$HOME/snap/firefox/common/.mozilla|$HOME/snap/firefox/common/.mozilla/native-messaging-hosts
$HOME/.var/app/org.mozilla.firefox/.mozilla|$HOME/.var/app/org.mozilla.firefox/.mozilla/native-messaging-hosts" ;;
  *)
    echo "Unsupported OS. On Windows, register host manifest with the registry (see README)." >&2
    exit 1 ;;
esac

if [ "${1:-}" = "--uninstall" ]; then
  for b in $browsers; do rm -f "$support/$(printf '%s' "$b" | tr _ ' ')/NativeMessagingHosts/$name.json"; done
  printf '%s\n' "$firefox_homes" | while IFS='|' read -r home hosts; do rm -f "$hosts/$name.json"; done
  rm -rf "$data_dir"
  echo "Removed the Harbor native host."
  exit 0
fi

command -v bun >/dev/null || { echo "Harbor needs Bun: https://bun.sh" >&2; exit 1; }
# The real binary, not a version-manager shim that needs a login shell.
bun=$(bun -e 'console.log(process.execPath)')

# Allowed extension ids: the unpacked build (from the manifest key), ids listed
# in extension-ids.txt (the Web Store build), and any passed as arguments.
dev_id=$(cd "$dir/.." && "$bun" -e '
const m = await Bun.file("extension/manifest.json").json();
const hex = new Bun.CryptoHasher("sha256").update(Buffer.from(m.key, "base64")).digest("hex").slice(0, 32);
console.log([...hex].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join(""));')
ids=$( { echo "$dev_id"; grep -Eo '^[a-p]{32}' "$dir/extension-ids.txt" 2>/dev/null || true; for a in "$@"; do echo "$a"; done | grep -Ex '[a-p]{32}' || true; } | sort -u)
origins=$(printf '%s\n' $ids | sed 's#.*#"chrome-extension://&/"#' | paste -sd, -)

launcher="$data_dir/native-host"
mkdir -p "$data_dir"
chmod 700 "$data_dir" # holds the sockets agents connect to
cat > "$launcher" <<EOF
#!/bin/sh
exec "$bun" "$dir/src/native-host.ts" "\$@"
EOF
chmod 755 "$launcher"

manifest="{
  \"name\": \"$name\",
  \"description\": \"Harbor native host\",
  \"path\": \"$launcher\",
  \"type\": \"stdio\",
  \"allowed_origins\": [$origins]
}"

installed=""
legacy=io.github.azvyae.harness_bridge # the name before the rename to Harbor
for b in $browsers; do
  b2=$(printf '%s' "$b" | tr _ ' ')
  rm -f "$support/$b2/NativeMessagingHosts/$legacy.json"
done
for b in $browsers; do
  b=$(printf '%s' "$b" | tr _ ' ')
  [ -d "$support/$b" ] || continue
  mkdir -p "$support/$b/NativeMessagingHosts"
  printf '%s\n' "$manifest" > "$support/$b/NativeMessagingHosts/$name.json"
  installed="$installed $b"
done

# Firefox names the add-on by its id instead of an origin.
firefox_manifest="{
  \"name\": \"$name\",
  \"description\": \"Harbor native host\",
  \"path\": \"$launcher\",
  \"type\": \"stdio\",
  \"allowed_extensions\": [\"harbor@azvya.dev\"]
}"
firefox=$(printf '%s\n' "$firefox_homes" | while IFS='|' read -r home hosts; do
  [ -d "$home" ] || continue
  mkdir -p "$hosts"
  printf '%s\n' "$firefox_manifest" > "$hosts/$name.json"
  printf ' %s' "$hosts"
done)
if [ -n "$firefox" ]; then installed="$installed Firefox"; fi

echo "Allowed extension ids: $(printf '%s ' $ids) harbor@azvya.dev"
echo "Native host registered for:${installed:- (no Chromium browser or Firefox found)}"
echo "Reload the Harbor extension (chrome://extensions, or about:debugging in Firefox) to connect."
