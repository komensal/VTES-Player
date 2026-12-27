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
STALE_MIN=30
# Hard cap on a lock's TOTAL age, however fresh its heartbeat: a runaway
# wait loop that called `beat` every 20 s held the lock from 2026-12-23 to
# 12-27 with no batch running. No batch takes three hours.
MAX_MIN=180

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

# Minutes since the lock was TAKEN (the "started" file; locks taken before
# it existed fall back to the directory's creation time).
total_min() {
  local now started
  now=$(date +%s)
  started=$(cat "$L/started" 2>/dev/null)
  [[ "$started" =~ ^[0-9]+$ ]] || started=$(stat -c %W "$L" 2>/dev/null)
  [[ "$started" =~ ^[0-9]+$ ]] && (( started > 0 )) || started=$(stat -c %Y "$L" 2>/dev/null || echo "$now")
  echo $(( (now - started) / 60 ))
}

case "$1" in
  take)
    rm -f .batch-lock   # the old file lock, no longer used
    if mkdir "$L" 2>/dev/null; then date +%s > "$L/beat"; date +%s > "$L/started"; echo TOOK; exit 0; fi
    age=$(age_min)
    total=$(total_min)
    if (( age >= STALE_MIN || total >= MAX_MIN )); then
      (( age >= STALE_MIN )) || age=$total
      rm -rf "$L"
      if mkdir "$L" 2>/dev/null; then
        date +%s > "$L/beat"; date +%s > "$L/started"; echo "TOOK (stale lock ${age} min removed)"; exit 0
      fi
      age=0
    fi
    echo "BUSY ${age} min"
    ;;
  beat)
    [ -d "$L" ] || { echo beat; exit 0; }
    if (( $(total_min) >= MAX_MIN )); then echo expired; exit 1; fi
    date +%s > "$L/beat"; echo beat
    ;;
  release) rm -rf "$L"; echo released ;;
  *) echo "usage: batch-lock.sh take|beat|release"; exit 1 ;;
esac
