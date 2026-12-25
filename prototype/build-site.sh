#!/usr/bin/env bash
# Export static Pages site to ../site (gitignored, clean-slate build).
# With --publish, push ../site contents to the root of the gh-pages branch
# using an isolated git index (never switches branch or touches main working tree).
set -euo pipefail
cd "$(dirname "$0")"
export PATH="$HOME/.blood/bin:$HOME/.local/bin:$PATH"
export SITE_OUT_DIR="${SITE_OUT_DIR:-../site}"

if [[ -z "$SITE_OUT_DIR" || "$SITE_OUT_DIR" == "/" || "$SITE_OUT_DIR" == "." ]]; then
  echo "Unsafe SITE_OUT_DIR: $SITE_OUT_DIR" >&2
  exit 1
fi
rm -rf -- "$SITE_OUT_DIR"
blood run fleetview.sitegen.main

if [[ "${1:-}" == "--publish" ]]; then
  repo_root="$(git rev-parse --show-toplevel)"
  site_abs="$(cd "$SITE_OUT_DIR" && pwd)"
  tmp_index="$(mktemp "${TMPDIR:-/tmp}/fleet-gh-pages-index.XXXXXX")"
  rm -f "$tmp_index"
  cleanup() { rm -f "$tmp_index"; }
  trap cleanup EXIT

  export GIT_INDEX_FILE="$tmp_index"
  git -C "$repo_root" read-tree --empty
  git -C "$repo_root" --work-tree="$site_abs" add -f -A
  tree="$(git -C "$repo_root" write-tree)"

  parent_args=()
  parent_tree=""
  if git -C "$repo_root" ls-remote --exit-code --heads origin gh-pages >/dev/null 2>&1; then
    git -C "$repo_root" fetch -q origin gh-pages
    parent_args=(-p refs/remotes/origin/gh-pages)
    parent_tree="$(git -C "$repo_root" rev-parse refs/remotes/origin/gh-pages^{tree})"
  fi
  if [[ -n "$parent_tree" && "$tree" == "$parent_tree" ]]; then
    echo "gh-pages already up to date (tree unchanged)"
    exit 0
  fi

  commit="$(git -C "$repo_root" commit-tree "$tree" "${parent_args[@]}" -m "Publish static site to gh-pages")"
  git -C "$repo_root" push origin "${commit}:refs/heads/gh-pages"
  git -C "$repo_root" update-ref refs/remotes/origin/gh-pages "$commit"
  echo "Published static site to origin/gh-pages (${commit})"
fi
