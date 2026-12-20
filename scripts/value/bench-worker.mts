/**
 * A bench worker process (scripts/value/bench-run.ts forks one per worker). It plays the
 * shards it is handed and sends the game records back; it never decides which shard.
 */

import type { MatchOptions } from "../../src/ai/bench.ts";
import { matchOptions, playBenchShard, type BenchSettings } from "./bench-run.ts";

let settings: BenchSettings | null = null;
let opts: MatchOptions | null = null;

process.on("message", (m: { type: string; settings?: BenchSettings; shard?: number }) => {
  try {
    if (m.type === "init") {
      settings = m.settings!;
      opts = matchOptions(settings);
      process.send!({ type: "ready" });
    } else if (m.type === "shard") {
      const records = playBenchShard(opts!, settings!, m.shard!);
      process.send!({ type: "done", shard: m.shard, records });
    } else if (m.type === "exit") {
      process.exit(0);
    }
  } catch (e) {
    process.send!({ type: "error", message: e instanceof Error ? (e.stack ?? e.message) : String(e) });
  }
});
