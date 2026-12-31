#!/usr/bin/env bash
# Lists what the store zip holds, and fails if it isn't exactly the extension:
# no tests, documents or hidden files, and nothing missing.
# Run after scripts/package.sh. A new file for users goes in ALLOWED too.
set -euo pipefail
cd "$(dirname "$0")/.."
ALLOWED='^(manifest\.json|background\.js|content\.js|grid\.css|popup\.html|popup\.js|icons/[a-z0-9-]+\.png)$'

zip=${1:-dist/search-grid-$(sed -n 's/^ *"version": *"\([^"]*\)".*/\1/p' manifest.json).zip}
[ -f "$zip" ] || { echo "No package at $zip. Run: npm run package" >&2; exit 1; }
files=$(unzip -Z1 "$zip" | grep -v '/$' | sort)
echo "$zip holds:"; sed 's/^/  /' <<< "$files"

bad=$(grep -vE "$ALLOWED" <<< "$files" || true)
[ -z "$bad" ] || { printf 'These must not be in it:\n%s\n' "$bad" >&2; exit 1; }
wanted=$(git ls-files | grep -E "$ALLOWED" | sort)
missing=$(comm -23 <(echo "$wanted") <(echo "$files"))
[ -z "$missing" ] || { printf 'These are missing:\n%s\n' "$missing" >&2; exit 1; }
echo "Only the extension's own files."
