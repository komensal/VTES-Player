import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { MODEL, failedAnswer, replayStub } from "../ui/model-trial-helpers.ts";
import { parseTrialArgs, trialMain, type TrialCliIo } from "../../scripts/trial-cli.ts";
import { FAKE_KEY } from "./helpers.ts";
import { FakeProvider, json } from "./fake-provider.ts";

const dirs: string[] = [];
const tmp = (): string => { const d = mkdtempSync(path.join(tmpdir(), "vtes-trial-")); dirs.push(d); return d; };
afterAll(() => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });

function io(cwd: string, llm: TrialCliIo["llm"], extra: Partial<TrialCliIo> = {}): { io: TrialCliIo; out: string[]; err: string[] } {
  const out: string[] = [], err: string[] = [];
  return { io: { cwd, out: (l) => out.push(l), err: (l) => err.push(l), llm, ...extra }, out, err };
}

describe("bots:trial arguments", () => {
  it("reads the options, with defaults, and says what is wrong with the rest", () => {
    expect(parseTrialArgs(["--models", "a/x, b/y", "--deals", "20", "--seed", "7", "--parallel", "2", "--timeout", "900", "--pilot", "--fresh", "--dir", "out"])).toEqual({
      ok: true, options: { models: ["a/x", "b/y"], deals: 20, tables: 0, seed: 7, parallel: 2, deadlineMs: 900_000, pilot: true, fresh: true, dir: "out" },
    });
    expect(parseTrialArgs(["--models", "a"])).toMatchObject({ ok: true, options: { deals: 100, seed: 4242, parallel: 4, deadlineMs: 600_000, pilot: false, dir: "trials" } });
    expect(parseTrialArgs(["--models", "a", "--tables", "2"])).toMatchObject({ ok: true, options: { deals: 10, tables: 2 } });
    for (const bad of [["--tables", "3"], ["--tables", "0"], ["--tables", "1", "--deals", "5"]]) expect(parseTrialArgs(["--models", "a", ...bad])).toMatchObject({ ok: false });
    expect(parseTrialArgs(["--help"])).toEqual({ ok: "help" });
    for (const bad of [[], ["--models", ""], ["--models", "a,a"], ["--models", "a b"], ["--models", "a", "--deals", "0"], ["--models", "a", "--deals", "x"], ["--models", "a", "--parallel", "99"],
      ["--models", "a", "--timeout", "5"], ["--models", "a", "--nope", "1"], ["--models", "a", "stray"], ["--models"]]) {
      expect(parseTrialArgs(bad)).toMatchObject({ ok: false });
    }
  });
});

describe("bots:trial without a provider", () => {
  it("says so and plays nothing", async () => {
    const dir = tmp();
    const r = io(dir, null);
    expect(await trialMain(["--models", "a/x"], r.io)).toBe(1);
    expect(r.err.join("\n")).toMatch(/No language-model provider is configured.*docs\/llm-provider-setup\.md/);
    expect(existsSync(path.join(dir, "trials"))).toBe(false);
  });

  it("starts from .env.local when it is there, and reports what is wrong with a bad one", async () => {
    const dir = tmp();
    writeFileSync(path.join(dir, ".env.local"), "VTES_LLM_BASE_URL=ftp://nowhere\nVTES_LLM_MODEL=a/x\n");
    const r = io(dir, undefined);
    expect(await trialMain(["--models", "a/x"], r.io)).toBe(1);
    expect(r.err.join("\n")).toMatch(/must start with http/);
  });
});

describe("bots:trial: a pilot, a run, an extension, a resume", () => {
  const dir = tmp();
  const seed = "11";
  const file = path.join(dir, "trials", `trial-seed-${seed}.json`);
  const calm = replayStub();
  const llm: TrialCliIo["llm"] = { transport: async () => failedAnswer(), factory: calm.factory, rpm: 30 };
  let pilot: ReturnType<typeof io>;
  let more: ReturnType<typeof io>;

  it("plays one game per model and prints the estimate only", async () => {
    pilot = io(dir, llm);
    expect(await trialMain(["--models", `${MODEL},stub/second`, "--seed", seed, "--pilot", "--parallel", "2"], pilot.io)).toBe(0);
    const text = pilot.out.join("\n");
    expect(text).toMatch(/Pilot: 2 models, 1 deal, seed 11/);
    expect(text).toMatch(/Estimate for 100 deals:/);
    for (const m of [MODEL, "stub/second"]) expect(text).toMatch(new RegExp(`${m}: 99 games still to play, about \\d+ requests each and [\\d,]+ in all; answers took 2\\.0 s on average\\. With 2 games at once that is about .* by the answers' time and .* by the limit of 30 requests a minute`));
    expect(text).not.toMatch(/MODEL TRIAL/); // no report from a pilot
    // the results are on disk, written whole
    expect(existsSync(file)).toBe(true);
    expect(readdirSync(path.dirname(file))).toEqual([`trial-seed-${seed}.json`]);
    expect(JSON.parse(readFileSync(file, "utf8"))).toMatchObject({ version: 1, seed: 11, order: [MODEL, "stub/second"] });
  }, 120_000);

  it("extends the same trial: only the new deal is played, progress lines tell how it goes, the report ends it", async () => {
    more = io(dir, llm);
    expect(await trialMain(["--models", `${MODEL},stub/second`, "--seed", seed, "--deals", "2", "--parallel", "2"], more.io)).toBe(0);
    const text = more.out.join("\n");
    expect(text).toMatch(/Results so far are in trials/);
    expect(text).toMatch(new RegExp(`\\[${MODEL}\\] deal 2 finished: 1 of 1 games done, 0 failed, mean answer 2\\.0 s`));
    // deal 1 was played in the pilot and not again: the stub saw only deal 2 (index 1)
    expect(new Set(calm.requests.filter((r) => r.n === 0).map((r) => r.deal))).toEqual(new Set([0, 1]));
    expect(calm.requests.filter((r) => r.deal === 1).length).toBeGreaterThan(0);
    expect(text).toMatch(/MODEL TRIAL: seed 11, 2 deals/);
    expect(text).toMatch(/Balanced +2\/2 .*reference/);
    expect(text).toMatch(new RegExp(`${MODEL} +2/2 .*kept`));
    expect(text).toMatch(/blunder hits:/);
    expect(text).toMatch(/Results file: trials/);
  }, 120_000);

  it("forgets a seed's results with --fresh", async () => {
    const fresh = io(dir, llm);
    // the pilot plays the same game again from nothing: the reference and each model's deal 1
    expect(await trialMain(["--models", MODEL, "--seed", seed, "--pilot", "--fresh"], fresh.io)).toBe(0);
    expect(JSON.parse(readFileSync(file, "utf8")).order).toEqual([MODEL]);
  }, 120_000);

  it("keeps a failed game's answers, and a second run resumes it", async () => {
    const d2 = tmp();
    const stalls = replayStub((_c, _r, n) => (n === 9 ? failedAnswer() : undefined));
    const first = io(d2, { transport: async () => failedAnswer(), factory: stalls.factory, rpm: null });
    expect(await trialMain(["--models", MODEL, "--seed", "5", "--deals", "1"], first.io)).toBe(0);
    const text = first.out.join("\n");
    expect(text).toMatch(/deal 1 stopped on a failed request \(The provider did not answer in time\.\): 1 of 1 games done, 1 failed/);
    expect(text).toMatch(/1 set aside after a failed request \(not scored; resume plays them again\)/);
    const stored = JSON.parse(readFileSync(path.join(d2, "trials", "trial-seed-5.json"), "utf8"));
    expect(stored.models[MODEL].partial[0]).toMatchObject({ state: "failed" });
    expect(stored.models[MODEL].partial[0].answers).toHaveLength(9);
    // the same command again, the provider back: it resumes and finishes
    const back = replayStub();
    const second = io(d2, { transport: async () => failedAnswer(), factory: back.factory, rpm: null });
    expect(await trialMain(["--models", MODEL, "--seed", "5", "--deals", "1"], second.io)).toBe(0);
    expect(second.out.join("\n")).toMatch(new RegExp(`${MODEL} +1/1 `));
    expect(JSON.parse(readFileSync(path.join(d2, "trials", "trial-seed-5.json"), "utf8")).models[MODEL].partial).toEqual({});
  }, 120_000);

  it("stops cleanly on a cancel, keeping the answers", async () => {
    const d3 = tmp();
    const controller = new AbortController();
    const stub = replayStub((ctx, _r, n) => {
      if (n === 6) { controller.abort(); return { ok: false, error: "aborted", message: "x", model: ctx.model, latencyMs: 0, attempts: [] }; }
      return undefined;
    });
    const r = io(d3, { transport: async () => failedAnswer(), factory: stub.factory, rpm: null }, { signal: controller.signal });
    expect(await trialMain(["--models", MODEL, "--seed", "6", "--deals", "1"], r.io)).toBe(130);
    expect(r.out.join("\n")).toMatch(/Cancelled\. The results so far are saved; run the same command again to resume\./);
    const stored = JSON.parse(readFileSync(path.join(d3, "trials", "trial-seed-6.json"), "utf8"));
    expect(stored.models[MODEL].partial[0]).toMatchObject({ state: "cancelled" });
    expect(stored.models[MODEL].partial[0].answers).toHaveLength(6);
  }, 120_000);
});

describe("bots:trial through the real client and a fake provider", () => {
  it("never prints or stores the key or what the provider wrote, whatever fails", async () => {
    const provider = await new FakeProvider().start();
    const dir = tmp();
    try {
      writeFileSync(path.join(dir, ".env.local"), `VTES_LLM_BASE_URL=${provider.baseUrl}\nVTES_LLM_MODEL=${MODEL}\nVTES_LLM_API_KEY=${FAKE_KEY}\nVTES_LLM_RPM=6000\n`);
      provider.handler = (_s, res) => json(res, 401, { error: `bad key ${FAKE_KEY} for account acct-9` }, { "x-echo": FAKE_KEY });
      const r = io(dir, undefined);
      expect(await trialMain(["--models", MODEL, "--seed", "9", "--deals", "1", "--timeout", "60"], r.io)).toBe(0);
      const shown = [...r.out, ...r.err].join("\n");
      expect(provider.seen.length).toBeGreaterThan(0); // it did ask
      expect(shown).toMatch(/stopped on a failed request/);
      expect(shown).toContain("The provider rejected the API key.");
      const stored = readFileSync(path.join(dir, "trials", "trial-seed-9.json"), "utf8");
      for (const text of [shown, stored]) {
        expect(text).not.toContain(FAKE_KEY);
        expect(text).not.toContain("acct-9");
        expect(text).not.toContain(provider.baseUrl);
        expect(text).not.toContain("127.0.0.1");
      }
    } finally { await provider.stop(); }
  }, 120_000);
});
