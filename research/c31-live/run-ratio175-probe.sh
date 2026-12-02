#!/usr/bin/env bash
# Use only the existing authorized shared source and private C30 runtime.
set -euo pipefail
umask 077
root="$PWD"
work="$1"
report="${2:-$root/.c26-private/c31-forward.json}"
rm -rf -- "$work/engine"
if [[ "$(node -p 'require(process.argv[1]).status' "$report")" != requires_full_replay ]]; then exit 0; fi
mkdir "$work/engine"
tar -xzf "$work/runtime.tgz" -C "$work/engine" --no-same-owner --no-same-permissions
test ! -e /mnt/data && test ! -L /mnt/data
sudo ln -s "$work/engine/lock/mnt_data" /mnt/data
trap 'sudo unlink /mnt/data' EXIT
export OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1
# Deadline is bounded so C31 cannot delay publication of other strategies.
timeout 480 python research/c31-live/probe_ratio175.py "$work/engine" "$report" \
  .c26-private/forward-eod.json.gz public/r1494a/c26/data/forward-status.json .c26-private/contexts.json
