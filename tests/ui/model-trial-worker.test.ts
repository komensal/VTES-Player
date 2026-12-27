import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MODEL, failedAnswer, storeWithReference, text } from "./model-trial-helpers.ts";
import { trialDealsVersion } from "../../src/ui/model-trial.ts";
import { parseStore } from "../../src/ui/model-trial-store.ts";
import { trialMain } from "../../scripts/trial-cli.ts";
import type { TrialWorkerIn, TrialWorkerOut } from "../../src/ui/model-trial-worker.ts";

const SEED = 21;
afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); delete (globalThis as { self?: unknown }).self; });

/** The worker module, with a `self` that records what it posts. */
async function startWorker(): Promise<{ send: (m: TrialWorkerIn) => void; posted: TrialWorkerOut[]; until: (pred: (m: TrialWorkerOut) => boolean) => Promise<void> }> {
  const posted: TrialWorkerOut[] = [];
  const fake = { postMessage: (m: TrialWorkerOut) => { posted.push(m); }, onmessage: null as ((e: { data: TrialWorkerIn }) => void) | null };
  vi.stubGlobal("self", fake);
  await import("../../src/ui/model-trial-worker.ts");
  return {
    send: (data) => fake.onmessage!({ data }),
    posted,
    until: async (pred) => { for (let i = 0; i < 2000 && !posted.some(pred); i++) await new Promise((r) => setTimeout(r, 10)); expect(posted.some(pred)).toBe(true); },
  };
}

/** A bridge that answers every chat request with a failure, noting the prompt: the games stop at their first request. */
function failingBridge(prompts: string[]): void {
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    const body = JSON.parse(init.body as string) as { prompt: string; model?: string };
    prompts.push(body.prompt);
    return new Response(JSON.stringify({ ok: false, error: "timeout", model: body.model ?? "", latencyMs: 1, attempts: [{ model: body.model ?? "", ok: false, error: "timeout", retries: 0, latencyMs: 1 }] }), { status: 200 });
  });
}

describe("the lab's worker and the command play the same tables for one seed", () => {
  it("asks the model the same first question of every deal, whichever door the trial came through", async () => {
    const version = trialDealsVersion();
    const config = { models: [MODEL], deals: 4, seed: SEED, parallel: 2, deadlineMs: 120_000 };

    // the lab: the worker, over the bridge
    const labPrompts: string[] = [];
    failingBridge(labPrompts);
    const w = await startWorker();
    w.send({ type: "run", config, stored: text(storeWithReference(SEED, version, 4)) });
    await w.until((m) => m.type === "done");
    const lastSave = [...w.posted].reverse().find((m): m is Extract<TrialWorkerOut, { type: "save" }> => m.type === "save")!;
    expect(w.posted.some((m) => m.type === "event" && m.event.type === "game")).toBe(true);

    // the command: a file, over a stub client
    const dir = mkdtempSync(path.join(tmpdir(), "vtes-same-"));
    try {
      mkdirSync(path.join(dir, "trials"));
      writeFileSync(path.join(dir, "trials", `trial-seed-${SEED}.json`), text(storeWithReference(SEED, version, 4)));
      const cliPrompts: string[] = [];
      const out: string[] = [];
      await trialMain(["--models", MODEL, "--deals", "4", "--seed", String(SEED), "--parallel", "2", "--timeout", "120"], {
        cwd: dir, out: (l) => out.push(l), err: (l) => out.push(l),
        llm: { rpm: null, transport: async (req) => { cliPrompts.push(req.prompt); return failedAnswer("timeout", MODEL); } },
      });
      expect(labPrompts).toHaveLength(4);
      expect(cliPrompts).toHaveLength(4);
      // the same four tables: each deal's first question is a function of the table alone
      expect([...labPrompts].sort()).toEqual([...cliPrompts].sort());
      expect(new Set(labPrompts).size).toBe(4);
      // and they kept the same results: four games set aside on the first request, none scored
      const store = parseStore(lastSave.text, SEED, version)!;
      expect(Object.keys(store.models[MODEL]!.partial).sort()).toEqual(["0", "1", "2", "3"]);
      // negative control: another seed deals other tables
      const other: string[] = [];
      failingBridge(other);
      vi.resetModules();
      const w2 = await startWorker();
      w2.send({ type: "run", config: { ...config, seed: SEED + 1 }, stored: text(storeWithReference(SEED + 1, version, 4)) });
      await w2.until((m) => m.type === "done");
      expect([...other].sort()).not.toEqual([...labPrompts].sort());
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }, 120_000);

  it("stops on a cancel message, saves the answers it has and says it was cancelled", async () => {
    const version = trialDealsVersion();
    let hung: (() => void) | null = null;
    vi.stubGlobal("fetch", (_url: string, init: RequestInit) => new Promise<Response>((_resolve, reject) => {
      hung = () => reject(new DOMException("Aborted", "AbortError"));
      init.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
    }));
    const w = await startWorker();
    w.send({ type: "run", config: { models: [MODEL], deals: 1, seed: SEED, parallel: 1 }, stored: text(storeWithReference(SEED, version, 1)) });
    for (let i = 0; i < 500 && hung === null; i++) await new Promise((r) => setTimeout(r, 10));
    expect(hung).not.toBeNull();
    w.send({ type: "cancel" });
    await w.until((m) => m.type === "done");
    expect(w.posted.find((m) => m.type === "done")).toEqual({ type: "done", cancelled: true });
    const last = [...w.posted].reverse().find((m): m is Extract<TrialWorkerOut, { type: "save" }> => m.type === "save")!;
    expect(parseStore(last.text, SEED, version)!.models[MODEL]!.partial[0]).toMatchObject({ state: "cancelled" });
  }, 60_000);
});
