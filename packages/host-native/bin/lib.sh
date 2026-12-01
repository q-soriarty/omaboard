#!/usr/bin/env bash
# The parts install.sh, uninstall.sh and the Omarchy post-update hook share. It is sourced, never run: install.sh
# copies it to $HOME/.local/share/omaboard/lib.sh, and the hook sources that copy. Bash, grep, sed, tail, mkdir and
# rmdir only, and every path is under $HOME.

# The id the manifest `key` of the extension gives (a test derives it from the key and compares).
OMABOARD_EXTENSION_ID=licldddiohffdlaabippnmkflcbgihmi
OMABOARD_HOST_NAME=com.omaboard.theme

# The browsers omaboard knows, in parallel arrays. Folders and files are relative to $HOME. A browser "looks
# installed" when one of its binaries is on the PATH or its profile folder exists.
OMABOARD_BROWSERS=(chromium helium brave brave-origin)
OMABOARD_FLAGS=(
  .config/chromium-flags.conf
  .config/helium-browser-flags.conf
  .config/brave-flags.conf
  .config/brave-origin-flags.conf
)
OMABOARD_FOLDERS=(
  .config/chromium
  .config/net.imput.helium
  .config/BraveSoftware/Brave-Browser
  .config/BraveSoftware/Brave-Origin
)
OMABOARD_BINARIES=(
  "chromium"
  "helium-browser helium"
  "brave brave-browser"
  "brave-origin"
)

# Folders and files install made that did not exist before; install.sh writes them to the state file so that
# uninstall.sh can take them away again. The post-update hook creates nothing.
OMABOARD_CREATED=()

# Refuse a HOME the scripts cannot handle safely: the path goes into flags files, a sed script and a JSON file.
omaboard_check_home() {
  if [[ -z ${HOME:-} || $HOME != /* || ! -d $HOME ]]; then
    echo "omaboard: HOME must be an absolute path to a folder" >&2
    return 1
  fi
  if [[ ! $HOME =~ ^[A-Za-z0-9._/+@-]+$ ]]; then
    echo "omaboard: HOME may hold only letters, digits and . _ / + @ - (it is '$HOME')" >&2
    return 1
  fi
}

omaboard_data_dir() { printf '%s\n' "$HOME/.local/share/omaboard"; }
omaboard_extension_dir() { printf '%s\n' "$HOME/.local/share/omaboard/extension"; }
omaboard_host_path() { printf '%s\n' "$HOME/.local/share/omaboard/omaboard-theme-host"; }
omaboard_hook_path() { printf '%s\n' "$HOME/.config/omarchy/hooks/post-update.d/omaboard"; }
omaboard_state_path() { printf '%s\n' "$HOME/.local/share/omaboard/created"; }

# Does browser number $1 look installed?
omaboard_looks_installed() {
  local index=$1 binary
  [[ -d $HOME/${OMABOARD_FOLDERS[index]} ]] && return 0
  for binary in ${OMABOARD_BINARIES[index]}; do
    command -v -- "$binary" >/dev/null 2>&1 && return 0
  done
  return 1
}

# mkdir -p that remembers each folder it makes.
omaboard_mkdir() {
  local dir=$1
  [[ -d $dir ]] && return 0
  omaboard_mkdir "${dir%/*}"
  mkdir -- "$dir"
  OMABOARD_CREATED+=("$dir")
}

# Add path $2 to the --load-extension= line of flags file $1, in Omarchy's own way (its migrations in
# /usr/share/omarchy/migrations do the same for yt-dlp and WhatsApp Slim): append ",path" to an existing line, else
# add a line of its own. A missing file is made when $3 is 1 and left alone when it is 0. Running it again changes
# nothing.
omaboard_flags_add() {
  local file=$1 path=$2 create=$3 esc
  esc=${path//./\\.}
  esc=${esc//+/\\+}
  if [[ ! -f $file ]]; then
    [[ $create == 1 ]] || return 0
    omaboard_mkdir "${file%/*}"
    : >"$file"
    OMABOARD_CREATED+=("$file")
  fi
  if grep -q -- '^--load-extension=' "$file"; then
    # every --load-extension line already names the path: nothing to do
    local line missing=0
    while IFS= read -r line || [[ -n $line ]]; do
      [[ $line == --load-extension=* ]] || continue
      [[ ",${line#--load-extension=}," == *",$path,"* ]] || missing=1
    done <"$file"
    [[ $missing == 1 ]] || return 0
    sed -i --follow-symlinks -E "\\#^--load-extension=(.*,)?${esc}(,|\$)#! s#^(--load-extension=.*)\$#\\1,${path}#" "$file"
  else
    if [[ -s $file && -n $(tail -c1 "$file") ]]; then
      printf '\n' >>"$file"
    fi
    printf -- '--load-extension=%s\n' "$path" >>"$file"
  fi
}

# Take path $2 out of the --load-extension= line of flags file $1, and the line itself when nothing else is on it.
omaboard_flags_remove() {
  local file=$1 path=$2 esc
  [[ -f $file ]] || return 0
  grep -qF -- "$path" "$file" || return 0
  esc=${path//./\\.}
  esc=${esc//+/\\+}
  sed -i --follow-symlinks -E \
    -e "\\#^--load-extension=# s#^(--load-extension=)${esc},#\\1#" \
    -e "\\#^--load-extension=# s#,${esc}(,|\$)#\\1#g" \
    -e "\\#^--load-extension=${esc}\$# d" \
    "$file"
}

# The Omarchy post-update hook: put the extension back on the flags files that Omarchy rewrote. It only edits files
# that exist, so an update that removes a browser does not bring its flags file back.
omaboard_restore_flags() {
  local index path
  path=$(omaboard_extension_dir)
  [[ -d $path ]] || return 0
  for index in "${!OMABOARD_BROWSERS[@]}"; do
    omaboard_looks_installed "$index" || continue
    omaboard_flags_add "$HOME/${OMABOARD_FLAGS[index]}" "$path" 0
  done
}
