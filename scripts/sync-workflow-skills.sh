#!/usr/bin/env bash
# Re-creates the committed workflow skills in .claude/skills from pinned upstream commits.
# To upgrade: change a SHA, run this script, review the diff, commit.
set -euo pipefail

AI_DEVKIT_SHA=8de819fd0270532d1383676a65eed7d9c00eaed0
MATTPOCOCK_SHA=688f28b1fffc493a91d0d92f4a41ec1a8a853194
ADDYOSMANI_SHA=702dac3bb2282d8c88c003acb15070e21331cd08

root="$(cd "$(dirname "$0")/.." && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

# vendor <owner/repo> <sha> <skill dir relative to repo root>...
vendor() {
  local repo="$1" sha="$2" dir="$tmp/${1//\//_}"
  shift 2
  git init -q "$dir"
  git -C "$dir" fetch -q --depth 1 "https://github.com/$repo.git" "$sha"
  git -C "$dir" checkout -q FETCH_HEAD
  for path in "$@"; do
    local target="$root/.claude/skills/$(basename "$path")"
    rm -rf "$target"
    cp -RL "$dir/$path" "$target"
  done
  cp "$dir/LICENSE" "$root/.claude/skill-licenses/${repo//\//-}.txt"
}

mkdir -p "$root/.claude/skills" "$root/.claude/skill-licenses"

ai_devkit=()
for name in dev-lifecycle dev-worktree dev-requirements dev-design dev-planning \
  dev-implementation dev-testing dev-review dev-smoke dev-simplify dev-commit dev-retro \
  dev-pr task tdd verify memory; do
  ai_devkit+=("skills/$name")
done

vendor codeaholicguy/ai-devkit "$AI_DEVKIT_SHA" "${ai_devkit[@]}"
vendor mattpocock/skills "$MATTPOCOCK_SHA" \
  skills/engineering/grill-with-docs skills/engineering/domain-modeling skills/productivity/grilling
vendor addyosmani/agent-skills "$ADDYOSMANI_SHA" \
  skills/security-and-hardening skills/constraint-driven-development
