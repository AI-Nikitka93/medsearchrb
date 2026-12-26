#!/usr/bin/env bash

set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
publish_dir="$(mktemp -d)"
remote_snapshot_file="data/catalog-overview.json"
miniapp_root="$repo_root/apps/miniapp"
expected_base_path="${NEXT_PUBLIC_BASE_PATH:-/medsearchrb}"

cleanup() {
  git -C "$repo_root" worktree remove "$publish_dir" --force >/dev/null 2>&1 || true
  rm -rf "$publish_dir"
}

trap cleanup EXIT

git -C "$repo_root" worktree prune >/dev/null 2>&1 || true

miniapp_bundle_uses_expected_base_path() {
  local html_file="$miniapp_root/out/index.html"

  if [[ ! -f "$html_file" ]]; then
    return 1
  fi

  if grep -q 'href="/_next/' "$html_file" || grep -q 'src="/_next/' "$html_file"; then
    return 1
  fi

  if [[ -n "$expected_base_path" ]] && ! grep -q "${expected_base_path}/_next/" "$html_file"; then
    return 1
  fi

  return 0
}

if ! miniapp_bundle_uses_expected_base_path; then
  echo "REBUILD_MINIAPP_WITH_BASE_PATH"
  (
    cd "$miniapp_root"
    MSYS2_ARG_CONV_EXCL='*' NEXT_PUBLIC_BASE_PATH="$expected_base_path" npm run build
  )
fi

if ! miniapp_bundle_uses_expected_base_path; then
  echo "Mini App bundle still has invalid asset paths for GitHub Pages publish" >&2
  exit 1
fi

publish_signatures="$(
  node "$miniapp_root/scripts/lib/publish-signature.mjs" \
    "$miniapp_root" \
    "$miniapp_root/out/data"
)"
local_app_hash="$(node -e 'process.stdout.write(JSON.parse(process.argv[1]).appHash)' "$publish_signatures")"
local_catalog_hash="$(node -e 'process.stdout.write(JSON.parse(process.argv[1]).catalogHash)' "$publish_signatures")"

extract_generated_at() {
  local file_path="$1"

  if [[ ! -f "$file_path" ]]; then
    echo ""
    return 0
  fi

  node -e '
    const fs = require("node:fs");
    try {
      const payload = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
      process.stdout.write(String(payload?.generated_at ?? ""));
    } catch {
      process.stdout.write("");
    }
  ' "$file_path"
}

timestamp_to_epoch() {
  local timestamp="$1"

  if [[ -z "$timestamp" ]]; then
    echo "0"
    return 0
  fi

  node -e '
    const timestamp = Date.parse(process.argv[1]);
    process.stdout.write(`${Number.isFinite(timestamp) ? Math.floor(timestamp / 1000) : 0}\n`);
  ' "$timestamp"
}

remote_gh_pages_ref="$(git -C "$repo_root" ls-remote --heads origin refs/heads/gh-pages)"
if [[ -n "$remote_gh_pages_ref" ]]; then
  git -C "$repo_root" fetch --no-tags --depth=1 origin refs/heads/gh-pages:refs/remotes/origin/gh-pages
  git -C "$repo_root" worktree add --detach "$publish_dir" refs/remotes/origin/gh-pages
else
  git -C "$repo_root" worktree add --detach "$publish_dir" HEAD
  git -C "$publish_dir" checkout --orphan gh-pages
fi

local_generated_at="$(extract_generated_at "$miniapp_root/out/$remote_snapshot_file")"

remote_generated_at=""
if [[ -n "$remote_gh_pages_ref" ]]; then
  remote_generated_at="$(
    {
      git -C "$repo_root" show "refs/remotes/origin/gh-pages:$remote_snapshot_file" 2>/dev/null || true
    } | node -e '
      let input = "";
      process.stdin.setEncoding("utf8");
      process.stdin.on("data", (chunk) => { input += chunk; });
      process.stdin.on("end", () => {
        try {
          const payload = JSON.parse(input);
          process.stdout.write(String(payload?.generated_at ?? ""));
        } catch {
          process.stdout.write("");
        }
      });
    '
  )"
fi

local_epoch="$(timestamp_to_epoch "$local_generated_at")"
remote_epoch="$(timestamp_to_epoch "$remote_generated_at")"

if [[ "$remote_epoch" -gt "$local_epoch" ]]; then
  echo "REMOTE_GH_PAGES_IS_NEWER"
  echo "remote_generated_at=$remote_generated_at"
  echo "local_generated_at=$local_generated_at"
  exit 0
fi

if [[ -n "$remote_gh_pages_ref" ]]; then
  remote_app_hash="$(git -C "$repo_root" show -s --format=%B refs/remotes/origin/gh-pages | sed -n 's/^Medsearch-App-Hash: //p' | tail -n 1)"
  remote_catalog_hash="$(git -C "$repo_root" show -s --format=%B refs/remotes/origin/gh-pages | sed -n 's/^Medsearch-Catalog-Hash: //p' | tail -n 1)"

  if [[ "$remote_app_hash" == "$local_app_hash" && "$remote_catalog_hash" == "$local_catalog_hash" ]]; then
    refresh_after_seconds=72000
    remote_age_seconds=$((local_epoch - remote_epoch))

    if [[ "$remote_epoch" -gt 0 && "$remote_age_seconds" -ge 0 && "$remote_age_seconds" -lt "$refresh_after_seconds" ]]; then
      echo "NO_SEMANTIC_CHANGES_TO_PUBLISH"
      echo "app_hash=$local_app_hash"
      echo "catalog_hash=$local_catalog_hash"
      echo "remote_snapshot_age_seconds=$remote_age_seconds"
      exit 0
    fi

    echo "UNCHANGED_CONTENT_REFRESHING_SNAPSHOT_TIMESTAMP"
  fi
fi

find "$publish_dir" -mindepth 1 -maxdepth 1 ! -name .git -exec rm -rf {} +
cp -a "$repo_root/apps/miniapp/out/." "$publish_dir/"
touch "$publish_dir/.nojekyll"

git -C "$publish_dir" config user.email "41898282+github-actions[bot]@users.noreply.github.com"
git -C "$publish_dir" config user.name "github-actions[bot]"
git -C "$publish_dir" add -A

if git -C "$publish_dir" diff --cached --quiet; then
  echo "NO_CHANGES_TO_PUBLISH"
  exit 0
fi

git -C "$publish_dir" commit \
  -m "deploy: publish validated Mini App to gh-pages" \
  -m "Medsearch-App-Hash: $local_app_hash" \
  -m "Medsearch-Catalog-Hash: $local_catalog_hash"

git -C "$publish_dir" push origin HEAD:refs/heads/gh-pages
