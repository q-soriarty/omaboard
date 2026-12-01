#!/usr/bin/env bash
# install.sh <extension-id>: install the omaboard theme host for the current user.
#
# Copies omaboard-theme-host to $HOME/.local/share/omaboard/ and writes the native messaging host
# manifest com.omaboard.theme.json into the NativeMessagingHosts folder of Chromium, Chrome and Brave
# (all under $HOME/.config). Nothing outside $HOME is touched. The extension id of an unpacked
# extension differs per install (chrome://extensions shows it), so it is a required argument; the
# manifest carries no `key`.
#
# Run it as `just native-install <extension-id>`.

set -euo pipefail

host_name=com.omaboard.theme

if (($# != 1)); then
  echo "usage: install.sh <extension-id>   (the 32 letters a to p that chrome://extensions shows)" >&2
  exit 2
fi
extension_id=$1
if [[ ! $extension_id =~ ^[a-p]{32}$ ]]; then
  echo "install.sh: '$extension_id' is not an extension id (32 letters, a to p)" >&2
  exit 2
fi
if [[ -z ${HOME:-} || $HOME != /* || ! -d $HOME ]]; then
  echo "install.sh: HOME must be an absolute path to a folder" >&2
  exit 1
fi
if [[ $HOME == *[\"\\]* ]]; then
  echo "install.sh: HOME contains a quote or a backslash, which the manifest cannot carry" >&2
  exit 1
fi

source_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
install_dir=$HOME/.local/share/omaboard
installed=$install_dir/omaboard-theme-host

mkdir -p -- "$install_dir"
install -m 755 -- "$source_dir/omaboard-theme-host" "$installed"

manifest=$(
  cat <<EOF
{
  "name": "$host_name",
  "description": "omaboard: reports the active Omarchy theme to the start page",
  "path": "$installed",
  "type": "stdio",
  "allowed_origins": ["chrome-extension://$extension_id/"]
}
EOF
)

for browser in chromium google-chrome BraveSoftware/Brave-Browser; do
  folder=$HOME/.config/$browser/NativeMessagingHosts
  mkdir -p -- "$folder"
  printf '%s\n' "$manifest" >"$folder/$host_name.json"
  chmod 644 -- "$folder/$host_name.json"
  echo "wrote $folder/$host_name.json"
done
echo "installed $installed"
