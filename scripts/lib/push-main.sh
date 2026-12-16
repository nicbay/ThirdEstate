#!/usr/bin/env bash
# Push the commit(s) a data job has just made to its branch, surviving races with the other jobs that push there.
# Several scheduled workflows commit to main; between one job's rebase and its push another can land a commit, and the
# push is rejected "(fetch first)". So: rebase on the remote branch and push, up to 5 attempts, with a short random
# wait between them; fail only if every attempt fails.
# The Claude usage ledger (data/usage/claude-*.json) is the one file several jobs write: when the rebase stops on it,
# the two versions are merged by adding up both runs' spend (scripts/lib/merge-usage-ledger.mjs). A conflict in any
# other file aborts the rebase (and the attempt).
#
#   GH_TOKEN=… bash scripts/lib/push-main.sh      (in a workflow step, after `git commit`)
#
# Needs GH_TOKEN (the job's GITHUB_TOKEN), GITHUB_REPOSITORY and GITHUB_REF_NAME (set by GitHub Actions).
set -uo pipefail

: "${GH_TOKEN:?GH_TOKEN is required}" "${GITHUB_REPOSITORY:?}" "${GITHUB_REF_NAME:?}"
url="${PUSH_MAIN_URL:-https://x-access-token:${GH_TOKEN}@github.com/${GITHUB_REPOSITORY}.git}" # PUSH_MAIN_URL: local tests only
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
attempts=5

rebasing() { [ -d "$(git rev-parse --git-path rebase-merge)" ] || [ -d "$(git rev-parse --git-path rebase-apply)" ]; }

# While the rebase is stopped on conflicts that are all usage ledgers: merge them and continue. 0 = rebase done.
resolve_ledgers() {
  local tmp f
  tmp="$(mktemp -d)"
  while rebasing; do
    mapfile -t conflicted < <(git diff --name-only --diff-filter=U)
    [ "${#conflicted[@]}" -gt 0 ] || return 1
    for f in "${conflicted[@]}"; do
      [[ "$f" =~ ^data/usage/claude-[0-9]{4}-[0-9]{2}\.json$ ]] || { echo "::error::Rebase conflict in $f (not a usage ledger): two jobs changed the same file."; return 2; }
    done
    for f in "${conflicted[@]}"; do
      # during a rebase, stage 2 is the remote branch and stage 3 is this job's commit; stage 1 is the common base
      git show ":1:$f" > "$tmp/base" 2>/dev/null || : > "$tmp/base"
      git show ":2:$f" > "$tmp/remote" && git show ":3:$f" > "$tmp/mine" || return 1
      node "$here/merge-usage-ledger.mjs" "$tmp/base" "$tmp/remote" "$tmp/mine" "$f" || return 1
      git add "$f" || return 1
    done
    GIT_EDITOR=true git rebase --continue || rebasing || return 1
  done
  return 0
}

for i in $(seq 1 "$attempts"); do
  pulled=no
  if git pull --rebase --autostash "$url" "$GITHUB_REF_NAME"; then
    pulled=yes
  elif rebasing; then
    resolve_ledgers; rc=$?
    if [ "$rc" = 0 ]; then pulled=yes
    elif [ "$rc" = 2 ]; then git rebase --abort || true; exit 1 # retrying cannot fix a real content conflict
    fi
  fi
  if [ "$pulled" = yes ] && git push "$url" "HEAD:${GITHUB_REF_NAME}"; then
    echo "Pushed to ${GITHUB_REF_NAME} (attempt $i)."
    exit 0
  fi
  # a failed rebase leaves the repo mid-rebase: undo it so the next attempt starts clean
  if rebasing; then git rebase --abort || true; fi
  if [ "$i" -lt "$attempts" ]; then
    wait=$(( (RANDOM % 8) + 2 * i ))
    echo "Push attempt $i failed (another job pushed?); retrying in ${wait}s."
    sleep "$wait"
  fi
done

echo "::error::Could not push to ${GITHUB_REF_NAME} after ${attempts} attempts."
exit 1
