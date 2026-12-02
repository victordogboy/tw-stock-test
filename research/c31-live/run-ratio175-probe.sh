#!/usr/bin/env bash
# Read the same private FinMind cache as C30; resolve only actual required gaps.
set -euo pipefail
umask 077
root="$PWD"
work="$1"
report="${2:-$root/.c26-private/c31-forward.json}"
if [[ "$(node -p 'require(process.argv[1]).status' "$report")" != requires_full_replay ]]; then exit 0; fi
gaps="$work/c31-minute-gaps.json"
minutes="$work/c31-minutes"
mkdir -p "$minutes"
linked=0
cleanup(){ if [[ "$linked" = 1 ]]; then sudo unlink /mnt/data; linked=0; fi; }
trap cleanup EXIT
export OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1
through="$(node -p 'require(process.argv[1]).signal_date' "$report")"
for attempt in 1 2 3; do
  cleanup
  rm -rf -- "$work/engine"
  rm -f "$gaps"
  mkdir "$work/engine"
  tar -xzf "$work/runtime.tgz" -C "$work/engine" --no-same-owner --no-same-permissions
  dest="$work/engine/lock/workspace/replay/A39_new_minute"
  mkdir -p "$dest"
  cp -a "$minutes/." "$dest/"
  test ! -e /mnt/data && test ! -L /mnt/data
  sudo ln -s "$work/engine/lock/mnt_data" /mnt/data
  linked=1
  timeout 480 python research/c31-live/probe_ratio175.py "$work/engine" "$report" \
    .c26-private/forward-eod.json.gz public/r1494a/c26/data/forward-status.json .c26-private/contexts.json --minute-gaps "$gaps"
  cleanup
  if [[ "$(node -p 'require(process.argv[1]).status' "$report")" == checkpoint_plan_ready ]]; then exit 0; fi
  if [[ "$attempt" = 3 || ! -s "$gaps" ]]; then break; fi
  if [[ "$(node -p 'require(process.argv[1]).missing_minutes.length' "$gaps")" = 0 ]]; then break; fi
  python research/c30-live/fetch_minutes.py "$gaps" .c26-private/forward-eod.json.gz "$minutes" "$through" || break
done
