#!/usr/bin/env bash
# uninstall.sh: take away exactly what install.sh added, and leave everything else as it is.
#
# Removes the extension's path from the --load-extension line of each flags file (and the line when nothing else is
# on it, and the file when install made it and nothing else is in it), the native messaging host manifests, the
# Omarchy post-update hook, $HOME/.local/share/omaboard, and the folders install had to make, when they are empty
# again. It looks at every browser omaboard knows, installed or not, because one may have gone since.
#
# Run it as `just uninstall` or straight with bash. Only paths under $HOME are touched. The browser's own copy of
# the library (the extension's local storage in the profile) is not touched: export it first if you want to keep it.

set -euo pipefail

here=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
# shellcheck source=lib.sh
source "$here/lib.sh"

if (($# > 0)); then
  echo "usage: uninstall.sh" >&2
  exit 2
fi
omaboard_check_home || exit 1

data_dir=$(omaboard_data_dir)
extension_dir=$(omaboard_extension_dir)
state=$(omaboard_state_path)

# What install made, read before the data folder goes. Only entries inside HOME count.
created=()
if [[ -f $state ]]; then
  while IFS= read -r made || [[ -n $made ]]; do
    if [[ $made == "$HOME"/* && $made != *..* ]]; then
      created+=("$made")
    fi
  done <"$state"
fi

for index in "${!OMABOARD_BROWSERS[@]}"; do
  flags=$HOME/${OMABOARD_FLAGS[index]}
  manifest=$HOME/${OMABOARD_FOLDERS[index]}/NativeMessagingHosts/$OMABOARD_HOST_NAME.json
  omaboard_flags_remove "$flags" "$extension_dir"
  rm -f -- "$manifest"
done

rm -f -- "$(omaboard_hook_path)"
rm -rf -- "$data_dir"

# Newest first, so a folder goes before the folder it is in.
for ((i = ${#created[@]} - 1; i >= 0; i--)); do
  made=${created[i]}
  if [[ -d $made ]]; then
    rmdir -- "$made" 2>/dev/null || true
  elif [[ -f $made && ! -s $made ]]; then
    rm -f -- "$made"
  fi
done

echo "omaboard is uninstalled; restart the browser"
