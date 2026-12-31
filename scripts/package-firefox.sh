#!/bin/sh
# Builds the zip for addons.mozilla.org: the Chrome package, made by
# scripts/package.sh, with only the manifest changed. docs/firefox-port.md says why.
set -eu
cd "$(dirname "$0")/.."
scripts/package.sh
version=$(sed -n 's/^ *"version": *"\([^"]*\)".*/\1/p' manifest.json)
out="dist/search-grid-$version-firefox.zip"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
node -e '
  const fs = require("fs");
  const m = JSON.parse(fs.readFileSync("manifest.json", "utf8"));
  m.name = "Search Grid & Recency Filter for YouTube™"; // Mozilla allows 45 characters
  m.background = { scripts: [m.background.service_worker] }; // Firefox has no service worker here
  m.browser_specific_settings = { gecko: {
    id: "search-grid@owensappliedthinking.com", // never change it once published
    strict_min_version: "140.0",
    data_collection_permissions: { required: ["none"] },
  } };
  fs.writeFileSync(process.argv[1], JSON.stringify(m, null, 2) + "\n");' "$work/manifest.json"
cp "dist/search-grid-$version.zip" "$work/package.zip"
(cd "$work" && zip -q -X package.zip manifest.json)
mv "$work/package.zip" "$out"
echo "Wrote $out"
