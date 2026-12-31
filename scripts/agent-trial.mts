/**
 * THE MODEL TRIAL PLAYED BY AN IDE AGENT (Antigravity, or any agent with a terminal).
 *
 * The same trial as `npm run bots:trial` (same deals, same prompt, same safety layer, same report), but the
 * seat under test is answered through files instead of an HTTP provider, one decision at a time:
 *
 *   npx tsx scripts/agent-trial.mts run --models antigravity --tables 2 --seed 7 --dir trials-t-antigravity
 *       the runner (a terminal of its own); it writes each decision to agent-io/request.md and waits.
 *       `--opponents <bench policy>` seats that policy (scripts/value/policies.ts) in the four other seats
 *       instead of plain Balanced, e.g. `--opponents value-search:<model>,replies=model`.
 *       `--table-pool config/trial-tables-archetypes.json` deals FIXED tables of five decks (e.g. TWDA archetypes)
 *       instead of the precons; use it with `--tables N`.
 *   npx tsx scripts/agent-trial.mts next
 *       prints the decision waiting for an answer (waits for one if there is none yet)
 *   npx tsx scripts/agent-trial.mts answer <number>
 *       answers the waiting decision with the option of that number, then prints the next decision
 *
 * Numbers instead of option ids, because an id holds colons, spaces and quotes that a shell would mangle.
 * A trial script, not part of the AI: the engine never sees it.
 */

import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { LlmChatRequest, LlmChatResult } from "../src/ai/llm-types.ts";
import { trialMain } from "./trial-cli.ts";
import { setTrialTablePool } from "../src/ui/model-trial.ts";
import { policyFromName } from "./value/policies.ts";

const IO = path.resolve(process.cwd(), "agent-io");
const REQUEST_JSON = path.join(IO, "request.json");
const REQUEST_MD = path.join(IO, "request.md");
const ANSWER = path.join(IO, "answer.json");
const DONE = path.join(IO, "finished.txt");

interface Pending {
  seq: number;
  ids: string[];
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

function writeAtomic(file: string, text: string): void {
  writeFileSync(`${file}.tmp`, text, "utf-8");
  renameSync(`${file}.tmp`, file);
}

function idsOf(request: LlmChatRequest): string[] {
  const props = (request.schema.schema as { properties?: { id?: { enum?: unknown } } }).properties;
  const e = props?.id?.enum;
  return Array.isArray(e) ? e.filter((x): x is string => typeof x === "string") : [];
}

const RULES_MD = path.join(IO, "rules.md");

/**
 * The fixed part of every prompt (the system text, the task and the rules digest) goes to rules.md once; each
 * decision shows only what changes, so the agent's context is not filled with ~6 KB of repeats per decision.
 */
function render(seq: number, request: LlmChatRequest, ids: string[]): string {
  let game = request.prompt;
  let fixed: Record<string, unknown> = {};
  try {
    const all = JSON.parse(request.prompt) as Record<string, unknown>;
    const { task, rules, ...rest } = all;
    fixed = { task, rules };
    game = JSON.stringify(rest);
  } catch {
    // Not JSON: shown whole.
  }
  writeAtomic(RULES_MD, ["# Instructions and rules (the same for every decision)", "", request.system ?? "", "", "## Task", "", String(fixed.task ?? ""), "", "## Rules digest", "", ...(Array.isArray(fixed.rules) ? fixed.rules.map((r) => `- ${String(r)}`) : [])].join("\n"));
  const lines = [
    `# Decision ${seq}`,
    "",
    "Answer with: npx tsx scripts/agent-trial.mts answer <number>   (instructions and rules: agent-io/rules.md)",
    "",
    "## The game and the decision",
    "",
    game,
    "",
    "## Your options (answer with the number)",
    "",
    ...ids.map((id, i) => `${i + 1}. ${id}${request.labels?.[id] ? `  —  ${request.labels[id]}` : ""}`),
    "",
  ];
  return lines.join("\n");
}

/** The runner's transport: one decision in a file, the answer read back from a file. */
let seq = 0;
async function fileTransport(request: LlmChatRequest, signal?: AbortSignal): Promise<LlmChatResult> {
  const started = Date.now();
  const model = request.model ?? "agent";
  const ids = idsOf(request);
  seq++;
  rmSync(ANSWER, { force: true });
  writeAtomic(REQUEST_MD, render(seq, request, ids));
  writeAtomic(REQUEST_JSON, JSON.stringify({ seq, ids } satisfies Pending));
  for (;;) {
    if (signal?.aborted) return { ok: false, error: "cancelled" as never, message: "cancelled", model, latencyMs: Date.now() - started, attempts: [] };
    if (existsSync(ANSWER)) {
      try {
        const a = JSON.parse(readFileSync(ANSWER, "utf-8")) as { seq?: number; id?: string };
        if (a.seq === seq && typeof a.id === "string" && ids.includes(a.id)) {
          // The request first: `answer` waits for the answer file to go, and must not then see this request.
          rmSync(REQUEST_JSON, { force: true });
          rmSync(ANSWER, { force: true });
          return { ok: true, value: { id: a.id }, model, latencyMs: Date.now() - started, attempts: [{ model, ok: true, retries: 0, latencyMs: Date.now() - started }] };
        }
      } catch {
        // Half-written: read it again next time.
      }
    }
    await sleep(300);
  }
}

async function waitForRequest(): Promise<Pending | null> {
  for (let i = 0; ; i++) {
    if (existsSync(REQUEST_JSON) && !existsSync(ANSWER)) {
      try {
        return JSON.parse(readFileSync(REQUEST_JSON, "utf-8")) as Pending;
      } catch {
        // Being written.
      }
    }
    if (existsSync(DONE)) return null;
    if (i === 0) console.log("Waiting for the next decision...");
    await sleep(300);
  }
}

async function printNext(): Promise<number> {
  const p = await waitForRequest();
  if (!p) {
    console.log(readFileSync(DONE, "utf-8"));
    console.log("THE TRIAL IS FINISHED. Stop here.");
    return 0;
  }
  console.log(readFileSync(REQUEST_MD, "utf-8"));
  return 0;
}

async function main(argv: string[]): Promise<number> {
  const [cmd, ...rest] = argv;
  mkdirSync(IO, { recursive: true });
  if (cmd === "run") {
    rmSync(DONE, { force: true });
    rmSync(REQUEST_JSON, { force: true });
    rmSync(ANSWER, { force: true });
    const out: string[] = [];
    const at = rest.indexOf("--opponents");
    const opponents = at >= 0 ? policyFromName(rest[at + 1] ?? "") : null;
    if (at >= 0) rest.splice(at, 2);
    if (opponents) console.log(`Opponents in the four other seats: ${opponents.name}`);
    // `--table-pool <file>`: fixed tables of five decks ({ tables: [[{set, name} x5], ...] }) instead of the precons.
    const tp = rest.indexOf("--table-pool");
    if (tp >= 0) {
      const file = rest[tp + 1] ?? "";
      rest.splice(tp, 2);
      const pool = JSON.parse(readFileSync(path.resolve(process.cwd(), file), "utf-8")) as { tables: Array<Array<{ set: string; name: string }>> };
      setTrialTablePool(pool.tables);
      console.log(`Fixed tables from ${file}: ${pool.tables.length}`);
    }
    const code = await trialMain([...rest, "--parallel", "1", "--timeout", "3600"], {
      cwd: process.cwd(),
      out: (line) => { console.log(line); out.push(line); },
      err: (line) => console.error(line),
      llm: { transport: fileTransport, rpm: null },
      ...(opponents ? { opponent: (seed: number) => opponents.make(seed) } : {}),
    });
    writeAtomic(DONE, out.join("\n"));
    return code;
  }
  if (cmd === "next") return printNext();
  if (cmd === "answer") {
    const n = Number(rest[0]);
    const p = existsSync(REQUEST_JSON) ? (JSON.parse(readFileSync(REQUEST_JSON, "utf-8")) as Pending) : null;
    if (!p) {
      console.log("No decision is waiting. Run: npx tsx scripts/agent-trial.mts next");
      return 1;
    }
    if (!Number.isInteger(n) || n < 1 || n > p.ids.length) {
      console.log(`Answer with a number from 1 to ${p.ids.length}.`);
      return 1;
    }
    writeAtomic(ANSWER, JSON.stringify({ seq: p.seq, id: p.ids[n - 1] }));
    // Wait until the runner took it, then show the next decision.
    while (existsSync(ANSWER)) await sleep(200);
    return printNext();
  }
  console.log("Usage: agent-trial.mts run <bots:trial flags> | next | answer <number>");
  return 1;
}

main(process.argv.slice(2)).then((code) => process.exit(code), (e: unknown) => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
});
