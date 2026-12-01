#!/usr/bin/env bash
# install.sh [extension-folder]: install omaboard the way Omarchy installs its own extensions. Run it as
# `just install` or straight with bash; it needs bash and coreutils (plus npm when it has to build).
#
# 1. Copies the unpacked extension (the folder given, else packages/host-extension/dist/, built first when it is
#    missing) to $HOME/.local/share/omaboard/extension, and the theme host and this script's helpers beside it.
# 2. For each browser that looks installed (Chromium, Helium, Brave, Brave Origin: its binary is on the PATH or its
#    profile folder exists): adds the extension to its flags file as Omarchy does, and writes the native
#    messaging host manifest, with the extension id the manifest `key` fixes, into its NativeMessagingHosts folder.
# 3. Installs $HOME/.config/omarchy/hooks/post-update.d/omaboard, which puts the extension back on the flags
#    files after an Omarchy update rewrote them.
#
# It is safe to run again. Only paths under $HOME are written; uninstall.sh takes exactly these things away.

set -euo pipefail

here=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
# shellcheck source=lib.sh
source "$here/lib.sh"

if (($# > 1)); then
  echo "usage: install.sh [extension-folder]" >&2
  exit 2
fi
omaboard_check_home || exit 1

repo=$(cd -- "$here/../../.." && pwd)
explicit=0
source_dir=$repo/packages/host-extension/dist
if (($# == 1)); then
  explicit=1
  source_dir=$1
fi

if [[ ! -f $source_dir/manifest.json && $explicit == 0 ]]; then
  echo "building the extension (npm run build --workspace @omaboard/host-extension)"
  (cd -- "$repo" && npm run build --workspace @omaboard/host-extension)
fi
if [[ ! -f $source_dir/manifest.json ]]; then
  echo "install.sh: '$source_dir' holds no unpacked extension (no manifest.json)" >&2
  exit 1
fi
if ! grep -q '"key"' "$source_dir/manifest.json"; then
  echo "install.sh: the manifest in '$source_dir' has no \"key\", so the extension id would not match the host; rebuild it" >&2
  exit 1
fi
source_dir=$(cd -- "$source_dir" && pwd)

data_dir=$(omaboard_data_dir)
extension_dir=$(omaboard_extension_dir)
host=$(omaboard_host_path)

omaboard_mkdir "$data_dir"
rm -rf -- "$extension_dir"
mkdir -- "$extension_dir"
cp -R -- "$source_dir/." "$extension_dir/"
install -m 755 -- "$here/omaboard-theme-host" "$host"
install -m 644 -- "$here/lib.sh" "$data_dir/lib.sh"
echo "installed the extension in $extension_dir"

manifest=$(
  cat <<EOF
{
  "name": "$OMABOARD_HOST_NAME",
  "description": "omaboard: reports the active Omarchy theme to the start page",
  "path": "$host",
  "type": "stdio",
  "allowed_origins": ["chrome-extension://$OMABOARD_EXTENSION_ID/"]
}
EOF
)

found=0
for index in "${!OMABOARD_BROWSERS[@]}"; do
  omaboard_looks_installed "$index" || continue
  found=1
  flags=$HOME/${OMABOARD_FLAGS[index]}
  hosts=$HOME/${OMABOARD_FOLDERS[index]}/NativeMessagingHosts
  omaboard_flags_add "$flags" "$extension_dir" 1
  omaboard_mkdir "$hosts"
  printf '%s\n' "$manifest" >"$hosts/$OMABOARD_HOST_NAME.json"
  chmod 644 -- "$hosts/$OMABOARD_HOST_NAME.json"
  echo "${OMABOARD_BROWSERS[index]}: $flags and $hosts/$OMABOARD_HOST_NAME.json"
done

hook=$(omaboard_hook_path)
omaboard_mkdir "${hook%/*}"
cat >"$hook" <<'EOF'
#!/bin/bash
# omaboard: after an Omarchy update, put the extension back on the browsers' --load-extension lines.
# Written by omaboard's install.sh, removed by its uninstall.sh.
lib=$HOME/.local/share/omaboard/lib.sh
[[ -f $lib ]] || exit 0
source "$lib"
omaboard_restore_flags
EOF
chmod 755 -- "$hook"
echo "hook: $hook"

# What this run made, for uninstall.sh to take away again.
state=$(omaboard_state_path)
for made in "${OMABOARD_CREATED[@]}"; do
  grep -qxF -- "$made" "$state" 2>/dev/null || printf '%s\n' "$made" >>"$state"
done

if ((!found)); then
  echo "no supported browser found (Chromium, Helium, Brave, Brave Origin): the extension and the host are in place, load it by hand (see INSTALL.md)"
else
  echo "restart the browser: the new tab is omaboard"
fi
