#!/bin/sh
# Rebuilds data/github-stats.json: the GitHub numbers shown on the Projects page (commits, languages, stars,
# when each repo started and was last pushed). Run it from the repo root whenever you want the numbers fresh:
#   sh tools/github-stats.sh
# Needs curl and jq. Set GITHUB_TOKEN to read private repos (or to get past GitHub's 60 requests an hour).
# The page reads the saved file, so visitors never call GitHub themselves (no extra third party sees them).
set -eu
OWNER=Braydenp006
# Every repo the Projects page links to (data-repo on its <li>). Add a name here when you add one there.
REPOS="handoff styli Onizuka willbot Phisher AstroidClone TicTacMinMax FloodFill LightControlledCar williammod VrankFighters"
OUT=data/github-stats.json
AUTH=""; [ -n "${GITHUB_TOKEN:-}" ] && AUTH="Authorization: Bearer $GITHUB_TOKEN"
api() { curl -fsS -H "Accept: application/vnd.github+json" ${AUTH:+-H "$AUTH"} "https://api.github.com/$1"; }
# commits on the default branch: ask for one per page and read the page count from the Link header
commits() {
  n=$(curl -fsSI -H "Accept: application/vnd.github+json" ${AUTH:+-H "$AUTH"} "https://api.github.com/repos/$OWNER/$1/commits?per_page=1" \
      | tr -d '\r' | grep -i '^link:' | sed -n 's/.*[?&]page=\([0-9]*\)>; rel="last".*/\1/p')
  echo "${n:-1}"
}
tmp=$(mktemp)
echo '{}' > "$tmp"
for r in $REPOS; do
  info=$(api "repos/$OWNER/$r") || { echo "skipped $r (not reachable)" >&2; continue; }
  langs=$(api "repos/$OWNER/$r/languages")
  c=$(commits "$r")
  jq --arg k "$OWNER/$r" --argjson info "$info" --argjson langs "$langs" --argjson c "$c" \
    '.[$k] = {url: $info.html_url, private: $info.private, stars: $info.stargazers_count, forks: $info.forks_count,
              commits: $c, created: $info.created_at, pushed: $info.pushed_at, languages: $langs}' "$tmp" > "$tmp.n" && mv "$tmp.n" "$tmp"
done
jq --arg d "$(date -u +%Y-%m-%dT%H:%M:%SZ)" '{generated: $d, repos: .}' "$tmp" > "$OUT"
rm -f "$tmp"
echo "wrote $OUT"
