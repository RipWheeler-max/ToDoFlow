#!/bin/bash
# Package an Apple silicon preview without changing the installed app.
set -euo pipefail
cd "$(dirname "$0")/.."
exe="${1:?Pass the path to the release executable}"
template="${2:-dist/ToDoFlow Next.app}"
version="$(node -p "require('./client/package.json').version")"
test "$(/usr/libexec/PlistBuddy -c "Print :CFBundleShortVersionString" "$template/Contents/Info.plist")" = "$version"
lipo "$exe" -verify_arch arm64
mkdir -p ../outputs
stage="$(mktemp -d)"
trap 'rm -rf "$stage"' EXIT
app="ToDoFlow Next.app"
dst="$stage/$app"
ditto --norsrc --noextattr "$template" "$dst"
cp "$exe" "$dst/Contents/MacOS/todoflow-next"
mv "$dst/Contents/Resources/agent" "$stage/prior-agent"
ditto --norsrc --noextattr client/src-tauri/agent "$dst/Contents/Resources/agent"
codesign --force --deep --sign - "$dst"
codesign --verify --deep --strict "$dst"
ditto -c -k --norsrc --noextattr --keepParent "$dst" "$stage/release.zip"
ditto -x -k "$stage/release.zip" "$stage/check"
codesign --verify --deep --strict "$stage/check/$app"
mv "$stage/release.zip" "../outputs/ToDoFlow-macOS-arm64-$version.zip"
