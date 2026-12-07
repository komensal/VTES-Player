#!/usr/bin/env bash
# Lock for weryfikacja-zasad-i-kart batches (batch-instructions.md §0).
#   bash openspec/changes/weryfikacja-zasad-i-kart/batch-lock.sh take
#       prints "TOOK", "TOOK (stale lock N min removed)" or "BUSY N min"
#   ... beat      the holder refreshes its heartbeat
#   ... release   the holder removes the lock
#
# A DIRECTORY lock: `mkdir` is atomic and a failed `mkdir` writes nothing,
# so a run that only checks can never refresh or empty the lock. The age
# comes from the heartbeat file's CONTENT (epoch seconds), not from a file
# modification time. (The old file lock was kept "seconds old" by every
# skipping run and blocked all batches from 2026-12-07 02:36 to 08:45.)
cd "$(dirname "$0")" || exit 1
L=.batch-lock.d
STALE_MIN=90

age_min() {
  local now beat
  now=$(date +%s)
  beat=$(cat "$L/beat" 2>/dev/null)
  if [[ "$beat" =~ ^[0-9]+$ ]]; then
    echo $(( (now - beat) / 60 ))
  else
    echo $(( (now - $(stat -c %Y "$L" 2>/dev/null || echo 0)) / 60 ))
  fi
}

case "$1" in
  take)
    rm -f .batch-lock   # the old file lock, no longer used
    if mkdir "$L" 2>/dev/null; then date +%s > "$L/beat"; echo TOOK; exit 0; fi
    age=$(age_min)
    if (( age >= STALE_MIN )); then
      rm -rf "$L"
      if mkdir "$L" 2>/dev/null; then
        date +%s > "$L/beat"; echo "TOOK (stale lock ${age} min removed)"; exit 0
      fi
      age=0
    fi
    echo "BUSY ${age} min"
    ;;
  beat) [ -d "$L" ] && date +%s > "$L/beat"; echo beat ;;
  release) rm -rf "$L"; echo released ;;
  *) echo "usage: batch-lock.sh take|beat|release"; exit 1 ;;
esac
