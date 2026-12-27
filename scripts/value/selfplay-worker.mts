/**
 * A self-play worker process (scripts/value/selfplay-run.ts forks one per worker).
 * It plays the shards it is handed and writes them; it never decides which.
 */

import type { RunSettings, ShardEnv } from "./shard.ts";
import { playShard } from "./shard.ts";
import { makeEnv, writeShard } from "./selfplay-run.ts";

let settings: RunSettings | null = null;
let dir = "";
let env: ShardEnv | null = null;

process.on("message", (m: { type: string; settings?: RunSettings; dir?: string; shard?: number }) => {
  try {
    if (m.type === "init") {
      settings = m.settings!;
      dir = m.dir!;
      env = makeEnv(settings);
      process.send!({ type: "ready" });
    } else if (m.type === "shard") {
      const t0 = Date.now();
      const r = playShard(settings!, m.shard!, env!);
      writeShard(dir, m.shard!, r);
      process.send!({ type: "done", meta: r.meta, ms: Date.now() - t0 });
    } else if (m.type === "exit") {
      process.exit(0);
    }
  } catch (e) {
    process.send!({ type: "error", message: e instanceof Error ? (e.stack ?? e.message) : String(e) });
  }
});
