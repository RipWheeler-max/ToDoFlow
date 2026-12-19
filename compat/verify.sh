#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
TMP="$(mktemp -d "${TMPDIR:-/tmp}/todoflow-compat.XXXXXXXX")"
trap 'rm -rf "$TMP"' EXIT
export CLANG_MODULE_CACHE_PATH="$TMP/modules"
node --experimental-strip-types --test Next/client/test/{compat,sync}.test.mjs
swiftc -module-cache-path "$CLANG_MODULE_CACHE_PATH" Sources/BranchCore/*.swift Next/compat/main.swift -o "$TMP/check"
"$TMP/check" "$TMP/fixtures" > "$TMP/initial.log"
node --experimental-strip-types Next/compat/roundtrip.mjs "$TMP/fixtures"
"$TMP/check" "$TMP/fixtures" --verify
