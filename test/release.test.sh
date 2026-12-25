#!/usr/bin/env bash
# Tests bin/release in temporary clones, with a bare local repository as origin
# and a stand-in gh, so nothing reaches GitHub. Run: npm run test:release
# (Not part of npm test, because bin/release runs npm test.)
# FULL=1 also runs the real npm test in the first dry run and prints its output.
set -uo pipefail
SRC=$(cd "$(dirname "$0")/.." && pwd); W=$(mktemp -d); trap 'rm -rf "$W"' EXIT
export GIT_AUTHOR_NAME=test GIT_AUTHOR_EMAIL=test@example.com GIT_COMMITTER_NAME=test GIT_COMMITTER_EMAIL=test@example.com
export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.hooksPath GIT_CONFIG_VALUE_0=/dev/null
fails=0
ok() { if eval "$2"; then echo "  PASS  $1"; else echo "  FAIL  $1"; fails=$((fails + 1)); tail -15 "$W/log" | sed 's/^/        /'; fi; }

# The stand-in gh writes down each call. Its merge happens in the bare origin.
mkdir "$W/fake"; cat > "$W/fake/gh" <<'GH'
#!/usr/bin/env bash
echo "gh $*" >> "$GH_LOG"
case "$1 $2" in
  "pr create") echo https://github.test/pull/9 ;;
  "pr checks") [ -z "${GH_CHECK_FAILS:-}" ] || { echo "tests fail"; exit 1; } ;;
  "pr merge") [ -z "${GH_MERGE_FAILS:-}" ] || { echo "merge refused"; exit 1; }
    t=$(mktemp -d); git clone -q "$GH_ORIGIN" "$t" && cd "$t" && git merge -q --no-ff -m "Merge pull request #9" "origin/$(git for-each-ref --format='%(refname:lstrip=3)' 'refs/remotes/origin/release-*')" && git push -q origin HEAD; rm -rf "$t" ;;
  "pr view") git -C "$GH_ORIGIN" rev-parse HEAD ;;
esac
GH
chmod +x "$W/fake/gh"; export PATH="$W/fake:$PATH"

# A fresh clone of this worktree's files on the default branch. npm test is a stub unless told otherwise.
n=0
fresh() {
  n=$((n + 1)); R=$W/$n; export GH_LOG=$W/$n.gh GH_ORIGIN=$W/$n.git; : > "$GH_LOG"
  mkdir "$R"; (cd "$SRC" && git ls-files -co --exclude-standard -z | xargs -0 tar cf - ) | tar xf - -C "$R"
  cd "$R" || exit 1; git init -q -b main
  [ "${1:-}" = real ] || sed -i 's/"test": "[^"]*"/"test": "true"/' package.json
  # Right after a release "Unreleased" is empty, and there would be nothing to release here.
  sed -i 's/^## Unreleased$/&\n\n- A change for this test./' CHANGELOG.md
  git add -A; git commit -qm start; git clone -q --bare . "$GH_ORIGIN"; git remote add origin "$GH_ORIGIN"; git fetch -q; git branch -qu origin/main
  START=$(git rev-parse HEAD)
}
rel() { bin/release "$@" > "$W/log" 2>&1; code=$?; }
commit() { git add -A; git commit -qm "$1"; git push -q origin main; START=$(git rev-parse HEAD); }
untouched='[ -z "$(git status --porcelain)" ] && [ "$(git rev-parse HEAD)" = "$START" ] && [ "$(git branch --show-current)" = main ] && [ "$(git branch | wc -l)" = 1 ]'
stops() { ok "$1" "[ $code != 0 ] && grep -q \"$2\" \"$W/log\" && $untouched && ! grep -q 'pr create' \"$GH_LOG\""; }
NEXT=$(sed -n 's/^  "version": *"\([^"]*\)".*/\1/p' "$SRC/package.json" | awk -F. '{print $1"."$2+1".0"}')

if [ -n "${FULL:-}" ]; then fresh real; else fresh; fi
rel --dry-run "$NEXT"
[ -z "${FULL:-}" ] || sed "s#$R#<repo>#g" "$W/log"
ok "dry run finishes, and the checkout is as it was" "[ $code = 0 ] && $untouched && [ -f dist/search-grid-$NEXT.zip ]"
ok "dry run calls gh for nothing and pushes nothing" "[ ! -s \"$GH_LOG\" ] && [ \$(git ls-remote origin | grep -c refs/heads) = 1 ]"
ok "the listing's text is printed as it is in the file" "grep -qF \"\$(grep -m1 'Search results on YouTube come as' store/listing.md)\" \"$W/log\" && grep -q 'https://owensappliedthinking.com/tools/search-grid/privacy/' \"$W/log\""

[ -z "${FULL:-}" ] || { sed -i 's/"test": "[^"]*"/"test": "true"/' package.json; commit stub; } # the real tests once is enough
D=$(date +%F); rel "$NEXT" # D or, over midnight, the day after
M=$(git rev-parse HEAD)
ok "release: bumped, merged, tidied up" "[ $code = 0 ] && [ -z \"\$(git status --porcelain)\" ] && [ \"\$(git branch | wc -l)\" = 1 ] && grep -q '\"version\": \"$NEXT\"' manifest.json && grep -q '\"version\": \"$NEXT\"' package.json && [ \$(git ls-remote --heads origin | wc -l) = 1 ]"
ok "release: the changelog has a dated section and an empty Unreleased" "sed -n '/^## /p' CHANGELOG.md | head -2 | paste -sd'|' | grep -qxF -e \"## Unreleased|## $NEXT ($D)\" -e \"## Unreleased|## $NEXT (\$(date +%F))\""
ok "release: the tag command has the merge commit, and no tag was made" "grep -q 'git tag v$NEXT $M && git push origin v$NEXT' \"$W/log\" && [ -z \"\$(git tag)\$(git ls-remote --tags origin)\" ]"
rel "$NEXT"
ok "run again: prints the steps without a second pull request" "[ $code = 0 ] && grep -q 'git tag v$NEXT $M' \"$W/log\" && [ \$(grep -c 'pr create' \"$GH_LOG\") = 1 ]"

git tag "v$NEXT"; git push -q origin "v$NEXT"; START=$M; : > "$GH_LOG"
rel "$NEXT"; stops "a tag that exists" "already tagged"
rel --dry-run "${NEXT%.0}.1"; stops "an empty Unreleased" "Nothing to release"
sed -i 's/^## Unreleased$/&\n\n- Something new./; ' CHANGELOG.md; sed -i 's/"storage"/"storage", "tabs"/' manifest.json; sed -i 's/^Free\. Visibility/Free, still. Visibility/' store/listing.md; commit more
rel --dry-run "${NEXT%.0}.1"
ok "since a tag: a new permission comes first, and changed fields are marked" "[ $code = 0 ] && grep -q 'FIRST: this version asks for a new permission: tabs' \"$W/log\" && grep -q 'Distribution tab (CHANGED since v$NEXT)' \"$W/log\" && grep -q 'Description (same as v$NEXT)' \"$W/log\""

fresh; rel 1.0.0; stops "a lower version" "lower than the present version"
for v in 1.4 v1.4.0 1.4.0.1 1.04.0 'x'; do rel "$v"; stops "not a version: $v" "isn't a version like"; done
rel; ok "no version: shows the usage" "[ $code = 2 ] && grep -q Usage \"$W/log\""
echo x >> README.md; rel "$NEXT"; ok "uncommitted changes" "[ $code != 0 ] && grep -q 'uncommitted changes' \"$W/log\" && [ \"\$(git status --porcelain)\" = ' M README.md' ]"; git checkout -q README.md
git switch -qc other; rel "$NEXT"; ok "the wrong branch" "[ $code != 0 ] && grep -q 'Releases are made from main' \"$W/log\" && [ \"\$(git branch --show-current)\" = other ]"; git switch -q main; git branch -qD other
sed -i 's/"test": "true"/"test": "echo BROKEN; false"/' package.json; commit broken
rel "$NEXT"; stops "a failing test, with its output" "BROKEN"

fresh; echo secret > icons/.env; echo 'icons/.env' >> .git/info/exclude
rel "$NEXT"; stops "an unexpected file in the package" "files it shouldn't: icons/.env"
fresh; sed -i 's/ popup.js icons$/ icons/' scripts/package.sh; commit forgot; rel "$NEXT"; stops "a file the zip command forgets" "missing popup.js"
fresh; sed -i 's/^\*\*Single purpose\*\*/**Purpose**/' store/listing.md; commit renamed; rel "$NEXT"; stops "a listing field that has gone" "has no .Single purpose."
fresh; sed -i 's/"version": "[^"]*"/"version": "9.9.9"/' package.json; commit differ; rel 10.0.0; stops "versions that disagree" "don't agree"

fresh; sed -i 's/"test": "true"/"test": "sleep 30"/' package.json; commit slow
bin/release "$NEXT" > "$W/log" 2>&1 & p=$!
until grep -q '== Checks' "$W/log" 2> /dev/null || ! kill -0 $p 2> /dev/null; do sleep 0.2; done; sleep 0.5; pkill -TERM -P $p npm 2> /dev/null; kill -TERM $p; wait $p; code=$?
stops "interrupted during the checks" "edits are undone"

fresh; mkdir -p .github/workflows; echo 'on: pull_request' > .github/workflows/t.yml; commit ci
GH_CHECK_FAILS=1 rel "$NEXT"
ok "a failed check: not merged, and the pull request's link is given" "[ $code != 0 ] && grep -q 'open and not merged.*pull/9' \"$W/log\" && ! grep -q 'pr merge' \"$GH_LOG\" && [ \"\$(git branch --show-current)\" = main ] && [ -z \"\$(git status --porcelain)\" ]"
rel "$NEXT"; ok "then: refuses while that branch is open" "[ $code != 0 ] && grep -q 'already on GitHub' \"$W/log\""
fresh; GH_MERGE_FAILS=1 rel "$NEXT"
ok "a refused merge says the pull request is open" "[ $code != 0 ] && grep -q 'merge refused' \"$W/log\" && grep -q 'open and not merged.*pull/9' \"$W/log\""

[ $fails = 0 ] && echo "All passed." || { echo "$fails failed."; exit 1; }
