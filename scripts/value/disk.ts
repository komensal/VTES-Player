/**
 * THE DISK BUDGET (openspec siec-wartosci, task 7.7; spec value-generations,
 * "Disk use stays within a budget").
 *
 * The owner's drive is nearly full, and self-play writes gigabytes, so a run
 * plans its space before it starts and checks it before every shard:
 *  - `floorBytes`: free space on the drive that is never touched (default 3 GB);
 *  - `budgetBytes`: how much data one run may hold (default 4 GB).
 * A run refuses to start when its estimate does not fit, and stops cleanly
 * (after the shards in flight) when a shard would not.
 */

import { existsSync, readdirSync, statSync, statfsSync } from "node:fs";
import path from "node:path";

export const GB = 1024 ** 3;

export interface DiskPolicy {
  floorBytes: number;
  budgetBytes: number;
}

export const DEFAULT_DISK: DiskPolicy = { floorBytes: 3 * GB, budgetBytes: 4 * GB };

/** Free bytes on the drive that holds `dir` (or its nearest existing parent). */
export function freeBytes(dir: string): number {
  let at = path.resolve(dir);
  while (!existsSync(at) && path.dirname(at) !== at) at = path.dirname(at);
  const s = statfsSync(at);
  return Number(s.bavail) * Number(s.bsize);
}

/** The size of every file under `dir`. */
export function dirBytes(dir: string): number {
  if (!existsSync(dir)) return 0;
  let total = 0;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    total += e.isDirectory() ? dirBytes(p) : statSync(p).size;
  }
  return total;
}

export interface DiskVerdict {
  ok: boolean;
  /** Bytes the next piece of work needs. */
  need: number;
  /** In our words, when not ok. */
  reason?: string;
}

export const gb = (bytes: number): string => `${(bytes / GB).toFixed(2)} GB`;

/**
 * May `need` more bytes be written? `used` is what the run already holds, `free`
 * what the drive has now.
 */
export function mayWrite(need: number, used: number, free: number, policy: DiskPolicy): DiskVerdict {
  if (used + need > policy.budgetBytes) {
    return { ok: false, need, reason: `the data budget is ${gb(policy.budgetBytes)}: ${gb(used)} is written and ${gb(need)} more is needed` };
  }
  if (free - need < policy.floorBytes) {
    return {
      ok: false,
      need,
      reason: `the drive has ${gb(free)} free and ${gb(need)} more is needed, which would go below the ${gb(policy.floorBytes)} that is kept free`,
    };
  }
  return { ok: true, need };
}
