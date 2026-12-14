/**
 * Tasks 4.10b and 4.10c (openspec boty-2-liga): no fixed temperature, and named
 * engines. Everything here runs on a stubbed fetch or a local fake provider:
 * no test touches the network.
 */
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServer } from "vite";
import type { AddressInfo } from "node:net";
import { llmBridge } from "../../scripts/llm/bridge.ts";
import { LlmClient } from "../../scripts/llm/client.ts";
import { allKeys, engineOf, modelChain, publicStatus, resolveLlmConfig, scrubSecret, type LlmConfig } from "../../scripts/llm/env.ts";
import { FAKE_KEY, FakeClock, SCHEMA, answer, completion, config, request, stubFetch, type Call } from "./helpers.ts";
import { FakeProvider, chatAnswer, json } from "./fake-provider.ts";

const KEY_A = "sk-AAAA-engine-a-key-0123456789";
const KEY_B = "sk-BBBB-engine-b-key-0123456789";
const KEY_C = "sk-CCCC-engine-c-key-0123456789";

/** The environment of three engines on three hosts: the default and two named ones. */
const ENV = {
  VTES_LLM_BASE_URL: "https://a.test/v1", VTES_LLM_MODEL: "a/main", VTES_LLM_API_KEY: KEY_A, VTES_LLM_FALLBACK_MODELS: "a/backup",
  VTES_LLM_MODEL_STRATEGIST: "a/strategist", VTES_LLM_RPM: "6000",
  VTES_LLM_ENGINES: "muse,super-vl",
  VTES_LLM_ENGINE_MUSE_BASE_URL: "https://b.test/v1", VTES_LLM_ENGINE_MUSE_MODEL: "b/muse", VTES_LLM_ENGINE_MUSE_API_KEY: KEY_B,
  VTES_LLM_ENGINE_MUSE_LABEL: "Muse Ember", VTES_LLM_ENGINE_MUSE_PAID: "true",
  VTES_LLM_ENGINE_SUPER_VL_BASE_URL: "https://c.test/v1", VTES_LLM_ENGINE_SUPER_VL_MODEL: "c/vl", VTES_LLM_ENGINE_SUPER_VL_API_KEY: KEY_C,
};

const cfgOf = (extra: Record<string, string> = {}): LlmConfig => resolveLlmConfig({ ...ENV, ...extra }).config!;

function makeClient(cfg: LlmConfig, fetchImpl: typeof fetch, clock = new FakeClock()) {
  return { client: new LlmClient({ config: cfg, fetch: fetchImpl, clock, random: () => 0.5 }), clock };
}

const header = (call: Call, name: string): string | undefined =>
  Object.entries(call.init.headers as Record<string, string>).find(([k]) => k.toLowerCase() === name.toLowerCase())?.[1];

/** Which key each host was sent, and which keys reached a host that is not theirs. */
function misdelivered(calls: Call[], owners: Record<string, string>): string[] {
  const out: string[] = [];
  for (const call of calls) {
    const host = new URL(call.url).host;
    const auth = header(call, "authorization") ?? "";
    for (const [h, key] of Object.entries(owners)) if (auth.includes(key) && h !== host) out.push(`${key} reached ${host}`);
    if (auth !== "" && owners[host] === undefined) out.push(`a key reached the unknown host ${host}`);
    if (JSON.stringify(call.body).includes("sk-")) out.push(`a key is in a body sent to ${host}`);
  }
  return out;
}
const OWNERS = { "a.test": KEY_A, "b.test": KEY_B, "c.test": KEY_C };

describe("4.10b: no temperature in any request", () => {
  const noTemperature = (c: Call): void => {
    expect(c.body).not.toHaveProperty("temperature");
    expect(c.body).not.toHaveProperty("reasoning_effort");
    expect(c.body).not.toHaveProperty("reasoning");
  };

  it("sends none on the first try, the corrective repeat, and the repeat after a cut", async () => {
    // first try
    const first = stubFetch(() => answer("a"));
    const one = makeClient(config(), first.fn);
    await one.clock.settle(one.client.chat(request({ noBackup: true })));
    expect(first.calls).toHaveLength(1);
    first.calls.forEach(noTemperature);

    // corrective repeat: the first answer is not valid JSON
    const bad = stubFetch((_c, n) => (n === 0 ? completion("no json here") : answer("a")));
    const two = makeClient(config(), bad.fn);
    await two.clock.settle(two.client.chat(request({ noBackup: true })));
    expect(bad.calls).toHaveLength(2);
    expect(JSON.stringify(bad.calls[1]!.body["messages"])).toContain("not valid JSON"); // it really was the corrective one
    bad.calls.forEach(noTemperature);

    // repeat after a cut, twice (the second goes to the next company)
    const cut = stubFetch((_c, n) => (n < 2 ? completion("", {}, "length") : answer("a")));
    const three = makeClient(config({ providerOrder: ["p1", "p2"] }), cut.fn);
    await three.clock.settle(three.client.chat(request({ noBackup: true })));
    expect(cut.calls).toHaveLength(3);
    expect((cut.calls[2]!.body["provider"] as { order: string[] }).order[0]).toBe("p2"); // it really was the second repeat
    cut.calls.forEach(noTemperature);
  });

  it("leaves the token limit and the schema alone on every repeat: only the temperature went", async () => {
    const cut = stubFetch((_c, n) => (n === 0 ? completion("", {}, "length") : answer("a")));
    const { client, clock } = makeClient(config(), cut.fn);
    await clock.settle(client.chat(request({ noBackup: true })));
    expect(cut.calls[1]!.body).toEqual(cut.calls[0]!.body);
  });

  it("sends none to a named engine either", async () => {
    const s = stubFetch(() => answer("a"));
    const { client, clock } = makeClient(cfgOf(), s.fn);
    await clock.settle(client.chat(request({ engine: "muse" })));
    expect(s.calls).toHaveLength(1);
    noTemperature(s.calls[0]!);
  });

  it("negative control: the checker does notice a temperature", () => {
    expect(() => noTemperature({ body: { temperature: 0 } } as unknown as Call)).toThrow();
  });
});

describe("4.10c: reading the engines", () => {
  it("takes today's variables as the engine default and leaves a lone default working unchanged", () => {
    const alone = resolveLlmConfig({ VTES_LLM_BASE_URL: "https://a.test/v1/", VTES_LLM_MODEL: "a/main", VTES_LLM_API_KEY: KEY_A, VTES_LLM_RPM: "12", VTES_LLM_MODEL_PLAYBOOK: "a/play" });
    expect(alone.problems).toEqual([]);
    expect(alone.config).toMatchObject({ baseUrl: "https://a.test/v1", apiKey: KEY_A, defaultModel: "a/main", rpm: 12, roleModels: { playbook: "a/play" }, engines: [] });
    expect(engineOf(alone.config!, undefined)).toMatchObject({ name: "default", model: "a/main", apiKey: KEY_A });
    expect(engineOf(alone.config!, "default")).toMatchObject({ name: "default" });
    // a request without an engine still gets the role's model, else the default
    expect(modelChain(alone.config!, "playbook")).toEqual(["a/play"]);
    expect(modelChain(alone.config!, "tactician")).toEqual(["a/main"]);
  });

  it("reads each named engine, with its label, paid mark and its own settings", () => {
    const { config: c, problems } = resolveLlmConfig({
      ...ENV, VTES_LLM_ENGINE_MUSE_RPM: "7", VTES_LLM_ENGINE_MUSE_RPM_TOTAL: "9", VTES_LLM_ENGINE_MUSE_PROVIDER_ORDER: "x,y",
      VTES_LLM_ENGINE_MUSE_MAX_TOKENS: "9000", VTES_LLM_ENGINE_MUSE_TRY_TIMEOUT_MS: "60000", VTES_LLM_TRY_TIMEOUT_MS: "120000", VTES_LLM_MAX_TOKENS: "30000",
    });
    expect(problems).toEqual([]);
    const muse = engineOf(c!, "muse")!;
    expect(muse).toMatchObject({ name: "muse", label: "Muse Ember", paid: true, baseUrl: "https://b.test/v1", apiKey: KEY_B, model: "b/muse", rpm: 7, rpmTotal: 9, providerOrder: ["x", "y"], maxTokens: 9000, tryTimeoutMs: 60_000 });
    // an engine that sets none of them falls back to the global variables
    expect(engineOf(c!, "super-vl")).toMatchObject({ label: "super-vl", paid: false, rpm: 6000, maxTokens: 30_000, tryTimeoutMs: 120_000, providerOrder: [], rpmTotal: null });
  });

  it("never gives a named engine the default's key, address or model", () => {
    const { config: c, problems } = resolveLlmConfig({ ...ENV, VTES_LLM_ENGINE_SUPER_VL_API_KEY: "" });
    expect(problems).toEqual([]);
    expect(engineOf(c!, "super-vl")).toMatchObject({ apiKey: null, baseUrl: "https://c.test/v1" });
    // missing address or model: the engine is left out, not completed from the default
    const lost = resolveLlmConfig({ ...ENV, VTES_LLM_ENGINE_SUPER_VL_BASE_URL: "", VTES_LLM_ENGINE_MUSE_MODEL: "" });
    expect(lost.config!.engines).toEqual([]);
  });

  it("leaves out only the faulty engine, with a message that names it and holds no value", () => {
    const cases: Array<[string, Record<string, string>, string]> = [
      ["no model", { VTES_LLM_ENGINE_MUSE_MODEL: "" }, 'Engine "muse": VTES_LLM_ENGINE_MUSE_MODEL is missing.'],
      ["no base URL", { VTES_LLM_ENGINE_MUSE_BASE_URL: "" }, 'Engine "muse": VTES_LLM_ENGINE_MUSE_BASE_URL is missing.'],
      ["a bad base URL", { VTES_LLM_ENGINE_MUSE_BASE_URL: "ftp://x.test" }, 'Engine "muse": VTES_LLM_ENGINE_MUSE_BASE_URL must start'],
      ["a key in the URL", { VTES_LLM_ENGINE_MUSE_BASE_URL: "https://u:p@x.test" }, "must not contain a user name"],
      ["a bad model name", { VTES_LLM_ENGINE_MUSE_MODEL: "bad model" }, "is not a valid model name"],
      ["a bad pace", { VTES_LLM_ENGINE_MUSE_RPM: "fast" }, "VTES_LLM_ENGINE_MUSE_RPM must be a whole number"],
      ["a bad paid mark", { VTES_LLM_ENGINE_MUSE_PAID: "maybe" }, "VTES_LLM_ENGINE_MUSE_PAID must be 1 or true"],
      ["a bad label", { VTES_LLM_ENGINE_MUSE_LABEL: "<b>x</b>" }, "VTES_LLM_ENGINE_MUSE_LABEL must be at most 40"],
    ];
    for (const [what, extra, text] of cases) {
      const { config: c, problems } = resolveLlmConfig({ ...ENV, ...extra });
      expect(c, what).not.toBeNull();
      expect(c!.engines.map((e) => e.name), what).toEqual(["super-vl"]); // the other engine works
      expect(engineOf(c!, undefined), what).toMatchObject({ name: "default" }); // so does the default
      expect(engineOf(c!, "muse"), what).toBeNull();
      expect(problems.join("\n"), what).toContain(text);
      for (const key of [KEY_A, KEY_B, KEY_C]) expect(problems.join("\n"), what).not.toContain(key);
    }
  });

  it("leaves out a bad name, a name listed twice, and the reserved name; the others work", () => {
    const { config: c, problems } = resolveLlmConfig({ ...ENV, VTES_LLM_ENGINES: "muse,Bad_Name,super-vl,muse,default,bad name" });
    expect(c!.engines.map((e) => e.name)).toEqual(["super-vl"]);
    const text = problems.join("\n");
    expect(text).toContain('Engine "muse": it is listed more than once');
    expect(text).toContain('Engine "Bad_Name"');
    expect(text).toContain('Engine "default"');
    expect(text).toContain('Engine "bad name"');
    // positive control: the same list without the faults keeps both
    expect(resolveLlmConfig(ENV).config!.engines.map((e) => e.name)).toEqual(["muse", "super-vl"]);
  });

  it("works with named engines only, and with none usable the configuration is null", () => {
    const only = resolveLlmConfig({ ...ENV, VTES_LLM_BASE_URL: "", VTES_LLM_MODEL: "" });
    expect(only.config).toMatchObject({ baseUrl: "", defaultModel: "", engines: [{ name: "muse" }, { name: "super-vl" }] });
    expect(engineOf(only.config!, undefined)).toBeNull();
    expect(allKeys(only.config)).toEqual([KEY_B, KEY_C]);
    const none = resolveLlmConfig({ VTES_LLM_ENGINES: "muse" });
    expect(none.config).toBeNull();
    expect(none.problems.join("\n")).toContain('Engine "muse"');
  });

  it("gives a named engine its own model alone: no role model, no backup", () => {
    const c = cfgOf();
    expect(modelChain(c, "strategist")).toEqual(["a/strategist", "a/backup"]); // the default engine as before
    expect(modelChain(c, "strategist", null, false, "muse")).toEqual(["b/muse"]);
    expect(modelChain(c, "playbook", null, false, "super-vl")).toEqual(["c/vl"]);
    expect(modelChain(c, "strategist", "b/other", false, "muse")).toEqual(["b/other"]); // a trial's model under test
    expect(modelChain(c, "strategist", null, false, "nobody")).toEqual([]);
  });

  it("reads the tactician role's model for the default engine", () => {
    expect(modelChain(cfgOf({ VTES_LLM_MODEL_TACTICIAN: "a/tactician" }), "tactician", null, true)).toEqual(["a/tactician"]);
  });
});

describe("4.10c: a request names its engine", () => {
  it("sends each engine's request to its own address with its own key, and no other", async () => {
    const s = stubFetch(() => answer("a"));
    const { client, clock } = makeClient(cfgOf(), s.fn);
    for (const engine of [undefined, "muse", "super-vl", "default", "muse"]) {
      const r = await clock.settle(client.chat(request(engine ? { engine } : {})));
      expect(r.ok, String(engine)).toBe(true);
    }
    expect(s.calls.map((c) => [new URL(c.url).host, header(c, "authorization"), c.body["model"]])).toEqual([
      ["a.test", `Bearer ${KEY_A}`, "a/strategist"],
      ["b.test", `Bearer ${KEY_B}`, "b/muse"],
      ["c.test", `Bearer ${KEY_C}`, "c/vl"],
      ["a.test", `Bearer ${KEY_A}`, "a/strategist"],
      ["b.test", `Bearer ${KEY_B}`, "b/muse"],
    ]);
    expect(misdelivered(s.calls, OWNERS)).toEqual([]);
    // positive control: the checker does catch a key sent to the wrong host
    const wrong = s.calls.map((c, i) => (i === 1 ? { ...c, url: "https://a.test/v1/chat/completions" } : c));
    expect(misdelivered(wrong, OWNERS)).toEqual([`${KEY_B} reached a.test`]);
    const strange = s.calls.map((c, i) => (i === 0 ? { ...c, url: "https://evil.test/v1/chat/completions" } : c));
    expect(misdelivered(strange, OWNERS).length).toBeGreaterThan(0);
  });

  it("sends the connection-test listing with the engine's own key too", async () => {
    const s = stubFetch(() => new Response(JSON.stringify({ data: [{ id: "b/muse" }] }), { status: 200 }));
    const { client, clock } = makeClient(cfgOf(), s.fn);
    expect(await clock.settle(client.listModels(undefined, "muse"))).toEqual({ ok: true, models: ["b/muse"] });
    expect(s.calls.map((c) => [c.url, header(c, "authorization")])).toEqual([["https://b.test/v1/models", `Bearer ${KEY_B}`]]);
    expect(await client.listModels(undefined, "nobody")).toEqual({ ok: false, error: "unknown_engine" });
    expect(s.calls).toHaveLength(1);
  });

  it("sends no authorization header to an engine without a key, and not the default's", async () => {
    const s = stubFetch(() => answer("a"));
    const { client, clock } = makeClient(cfgOf({ VTES_LLM_ENGINE_MUSE_API_KEY: "" }), s.fn);
    await clock.settle(client.chat(request({ engine: "muse" })));
    expect(header(s.calls[0]!, "authorization")).toBeUndefined();
  });

  it("an unknown engine is a clear error with no request, never another engine", async () => {
    const s = stubFetch(() => answer("a"));
    const { client, clock } = makeClient(cfgOf(), s.fn);
    for (const name of ["nobody", "MUSE", "", "muse "]) {
      const r = await clock.settle(client.chat(request({ engine: name })));
      expect(r, name).toMatchObject({ ok: false, error: "unknown_engine", message: "This engine is not configured.", engine: name });
    }
    expect(s.calls).toHaveLength(0);
    // an engine that was left out as faulty is unknown too, not replaced by the default
    const lost = makeClient(cfgOf({ VTES_LLM_ENGINE_MUSE_MODEL: "" }), s.fn);
    expect(await lost.clock.settle(lost.client.chat(request({ engine: "muse" })))).toMatchObject({ ok: false, error: "unknown_engine" });
    expect(s.calls).toHaveLength(0);
    // positive control: the same request to a configured engine does send
    await clock.settle(client.chat(request({ engine: "muse" })));
    expect(s.calls).toHaveLength(1);
  });

  it("with no default engine, a request without an engine fails as not configured; named ones work", async () => {
    const s = stubFetch(() => answer("a"));
    const { client, clock } = makeClient(cfgOf({ VTES_LLM_BASE_URL: "", VTES_LLM_MODEL: "" }), s.fn);
    expect(await clock.settle(client.chat(request()))).toMatchObject({ ok: false, error: "not_configured" });
    expect(s.calls).toHaveLength(0);
    expect(await clock.settle(client.chat(request({ engine: "super-vl" })))).toMatchObject({ ok: true, engine: "super-vl" });
  });

  it("does not use the default engine's backup models for a named engine, and skips none of them", async () => {
    const s = stubFetch((c) => (c.model === "b/muse" ? new Response("{}", { status: 503 }) : answer("a")));
    const { client, clock } = makeClient(cfgOf(), s.fn);
    const r = await clock.settle(client.chat(request({ engine: "muse" })));
    expect(r).toMatchObject({ ok: false, error: "overloaded", engine: "muse" });
    expect(new Set(s.calls.map((c) => c.model))).toEqual(new Set(["b/muse"]));
    // positive control: the default engine does fall back to its backup
    const d = stubFetch((c) => (c.model === "a/strategist" ? new Response("{}", { status: 503 }) : answer("a")));
    const m = makeClient(cfgOf(), d.fn);
    expect(await m.clock.settle(m.client.chat(request()))).toMatchObject({ ok: true, model: "a/backup" });
  });

  it("paces and cools down each engine apart", async () => {
    const s = stubFetch((c) => (new URL(c.url).host === "b.test" ? new Response("{}", { status: 503 }) : answer("a")));
    const { client, clock } = makeClient(cfgOf({ VTES_LLM_ENGINE_MUSE_RPM: "6000" }), s.fn);
    await clock.settle(client.chat(request({ engine: "muse" })));
    const before = s.calls.length;
    // the failed engine does not hold back the others
    expect(await clock.settle(client.chat(request({ engine: "super-vl" })))).toMatchObject({ ok: true });
    expect(await clock.settle(client.chat(request()))).toMatchObject({ ok: true });
    expect(s.calls.length).toBe(before + 2);
  });

  it("names the engine in the log line and in the result, with no key", async () => {
    const lines: string[] = [];
    const s = stubFetch(() => answer("a"));
    const client = new LlmClient({ config: cfgOf(), fetch: s.fn, clock: new FakeClock(), random: () => 0.5, log: (l) => lines.push(l) });
    const r = await client.chat(request({ engine: "super-vl" }));
    expect(r).toMatchObject({ ok: true, engine: "super-vl" });
    expect(lines.join("\n")).toContain("[super-vl]");
    expect(lines.join("\n") + JSON.stringify(r)).not.toMatch(/sk-/);
    // a request with no engine adds nothing to the result
    expect(await client.chat(request())).not.toHaveProperty("engine");
  });
});

describe("4.10c: no key is ever shown, whichever engine it belongs to", () => {
  it("scrubs every engine's key, the longest first", () => {
    const text = `a ${KEY_A} b ${KEY_B} c ${KEY_C} d ${KEY_A}x`;
    expect(scrubSecret(text, allKeys(cfgOf()))).toBe("a [key] b [key] c [key] d [key]x");
    expect(scrubSecret(`${KEY_A}-longer ${KEY_A}`, [KEY_A, `${KEY_A}-longer`])).toBe("[key] [key]");
    // negative control: scrubbing one key leaves the others (the old single-secret behaviour)
    expect(scrubSecret(text, KEY_A)).toContain(KEY_B);
  });

  it("keeps every engine's key out of the files of cut answers", async () => {
    const dir = mkdtempSync(join(tmpdir(), "vtes-engine-cut-"));
    try {
      // a provider echoes the keys of ALL engines inside a cut answer; every one must go from the file
      const s = stubFetch((c) => completion(`reasoning with ${KEY_A} and ${KEY_B} and ${KEY_C} at ${c.url}`, {}, "length"));
      const client = new LlmClient({ config: cfgOf({ VTES_LLM_CUT_DIR: dir }), fetch: s.fn, clock: new FakeClock(), random: () => 0.5, maxCuts: 0 });
      expect(await client.chat(request({ engine: "muse", noBackup: true }))).toMatchObject({ ok: false, error: "truncated" });
      const files = readdirSync(dir);
      expect(files.length).toBeGreaterThan(0);
      for (const f of files) {
        const text = readFileSync(join(dir, f), "utf8");
        for (const key of [KEY_A, KEY_B, KEY_C]) expect(text).not.toContain(key);
        expect(text).toContain("[key]");
      }
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it("gives the browser names, labels, models and paid marks, and no key or address", () => {
    const status = publicStatus(resolveLlmConfig({ ...ENV, VTES_LLM_ENGINE_SUPER_VL_BASE_URL: "https://c.test/secret-path/v1" }), { strategist: "mine/s" });
    expect(status.engines).toEqual([
      { name: "default", label: "default", model: "a/main", paid: false, hasKey: true, rpm: 6000 },
      { name: "muse", label: "Muse Ember", model: "b/muse", paid: true, hasKey: true, rpm: 6000 },
      { name: "super-vl", label: "super-vl", model: "c/vl", paid: false, hasKey: true, rpm: 6000 },
    ]);
    expect(status.roles).toEqual({ strategist: "mine/s", tactician: "a/main", playbook: "a/main" });
    const text = JSON.stringify(status);
    for (const secret of [KEY_A, KEY_B, KEY_C, "b.test", "c.test", "secret-path", "https://"]) expect(text, secret).not.toContain(secret);
    // problems name the engine, never a value
    const bad = publicStatus(resolveLlmConfig({ ...ENV, VTES_LLM_ENGINE_MUSE_MODEL: "" }));
    expect(bad.engines.map((e) => e.name)).toEqual(["default", "super-vl"]);
    expect(bad.problems.join(" ")).toContain('Engine "muse"');
  });
});

describe("4.10c: through the bridge", () => {
  const first = new FakeProvider();
  const second = new FakeProvider();
  let base = "";
  let close: () => Promise<void>;
  let lines: string[] = [];
  let received: string[] = [];

  const post = async (path: string, data: unknown) => {
    const response = await fetch(`${base}${path}`, { method: "POST", headers: { "content-type": "application/json", origin: base }, body: JSON.stringify(data) });
    const text = await response.text();
    received.push(text);
    return { status: response.status, json: (() => { try { return JSON.parse(text); } catch { return null; } })() as any };
  };
  const chat = (over: Record<string, unknown> = {}) => ({ role: "strategist", prompt: "pick", schema: SCHEMA, ...over });

  beforeAll(async () => {
    await first.start(); await second.start();
    const env = {
      VTES_LLM_BASE_URL: first.baseUrl, VTES_LLM_MODEL: "a/main", VTES_LLM_API_KEY: KEY_A, VTES_LLM_RPM: "6000", VTES_LLM_TIMEOUT_MS: "20000",
      VTES_LLM_ENGINES: "muse", VTES_LLM_ENGINE_MUSE_BASE_URL: second.baseUrl, VTES_LLM_ENGINE_MUSE_MODEL: "b/muse", VTES_LLM_ENGINE_MUSE_API_KEY: KEY_B,
      VTES_LLM_ENGINE_MUSE_LABEL: "Muse Ember", VTES_LLM_ENGINE_MUSE_PAID: "1",
    };
    const server = await createServer({ configFile: false, logLevel: "silent", server: { host: "127.0.0.1", port: 0 }, plugins: [llmBridge({ env, log: (l) => lines.push(l) })] });
    await server.listen();
    base = `http://127.0.0.1:${(server.httpServer!.address() as AddressInfo).port}`;
    close = () => server.close();
    for (const p of [first, second]) p.handler = (_s, res) => json(res, 200, chatAnswer('{"id":"a"}'));
  });
  afterAll(async () => { await close(); await first.stop(); await second.stop(); });

  it("routes by engine name, each key to its own host, and tells the browser neither key", async () => {
    first.seen = []; second.seen = []; received = []; lines = [];
    const a = await post("/__vtes_llm/chat", chat());
    const b = await post("/__vtes_llm/chat", chat({ engine: "muse" }));
    expect(a.json).toMatchObject({ ok: true, model: "a/main" });
    expect(b.json).toMatchObject({ ok: true, model: "b/muse", engine: "muse" });
    expect(first.seen).toHaveLength(1);
    expect(second.seen).toHaveLength(1);
    expect(first.seen[0]!.headers["authorization"]).toBe(`Bearer ${KEY_A}`);
    expect(second.seen[0]!.headers["authorization"]).toBe(`Bearer ${KEY_B}`);
    expect(JSON.parse(second.seen[0]!.body).model).toBe("b/muse");
    // nothing the browser or the log saw holds a key or an address
    const everything = received.join("\n") + lines.join("\n");
    for (const secret of [KEY_A, KEY_B, String(first.port), String(second.port)]) expect(everything, secret).not.toContain(secret);
    expect(lines.join("\n")).toContain("[muse]");
  });

  it("refuses an unknown or malformed engine name without calling anybody", async () => {
    first.seen = []; second.seen = [];
    const unknown = await post("/__vtes_llm/chat", chat({ engine: "nobody" }));
    expect(unknown.status).toBe(200);
    expect(unknown.json).toMatchObject({ ok: false, error: "unknown_engine", engine: "nobody" });
    for (const bad of ["Muse", "has space", "a".repeat(40), 5, "http://evil.test/v1", ""]) {
      expect((await post("/__vtes_llm/chat", chat({ engine: bad }))).status, JSON.stringify(bad)).toBe(400);
    }
    expect(first.seen).toHaveLength(0);
    expect(second.seen).toHaveLength(0);
  });

  it("scrubs a key the other provider echoes: a key of any engine never reaches the browser", async () => {
    first.seen = []; second.seen = []; received = [];
    // the default engine's provider answers with ENGINE B's key in the model's own text
    first.handler = (_s, res) => json(res, 200, chatAnswer(JSON.stringify({ note: `leak ${KEY_B} and ${KEY_A}` })));
    const r = await post("/__vtes_llm/chat", chat({ schema: { name: "free", schema: { type: "object" } } }));
    expect(r.json.value.note).toBe("leak [key] and [key]");
    first.handler = (_s, res) => json(res, 200, chatAnswer('{"id":"a"}'));
    // an error from the named engine that echoes the key
    second.handler = (_s, res) => json(res, 401, { error: `bad ${KEY_B} / ${KEY_A}` });
    const e = await post("/__vtes_llm/chat", chat({ engine: "muse" }));
    expect(e.json).toMatchObject({ ok: false, error: "key_rejected", engine: "muse" });
    expect(received.join("\n")).not.toMatch(/sk-/);
    second.handler = (_s, res) => json(res, 200, chatAnswer('{"id":"a"}'));
  });

  it("lists the engines in the status, with no key and no address", async () => {
    received = []; first.seen = []; second.seen = [];
    const r = await post("/__vtes_llm/status", {});
    expect(r.json.engines).toEqual([
      { name: "default", label: "default", model: "a/main", paid: false, hasKey: true, rpm: 6000 },
      { name: "muse", label: "Muse Ember", model: "b/muse", paid: true, hasKey: true, rpm: 6000 },
    ]);
    expect(r.json.roles).toEqual({ strategist: "a/main", tactician: "a/main", playbook: "a/main" });
    expect(received.join("\n")).not.toMatch(/sk-|127\.0\.0\.1:\d+\/v1|https?:\/\//);
    expect(first.seen.length + second.seen.length).toBe(0); // the status asks nobody
  });

  it("tests every engine with its own key, or the one named", async () => {
    first.seen = []; second.seen = []; received = [];
    first.handler = (_s, res) => json(res, 200, { data: [{ id: "a/main" }] });
    second.handler = (_s, res) => json(res, 200, { data: [{ id: "some/other" }] });
    const all = await post("/__vtes_llm/test", {});
    expect(all.json).toMatchObject({ configured: true, reachable: true, roles: { strategist: { model: "a/main", state: "available" } } });
    expect(all.json.engines).toEqual([
      { name: "default", label: "default", model: "a/main", reachable: true, message: null, state: "available" },
      { name: "muse", label: "Muse Ember", model: "b/muse", reachable: true, message: null, state: "unavailable" },
    ]);
    expect(first.seen.map((s) => [s.path, s.headers["authorization"]])).toEqual([["/v1/models", `Bearer ${KEY_A}`]]);
    expect(second.seen.map((s) => [s.path, s.headers["authorization"]])).toEqual([["/v1/models", `Bearer ${KEY_B}`]]);

    // only the engine named; the other host hears nothing
    first.seen = []; second.seen = [];
    const one = await post("/__vtes_llm/test", { engine: "muse" });
    expect(one.json.engines).toHaveLength(1);
    expect(one.json.engines[0]).toMatchObject({ name: "muse", state: "unavailable" });
    expect(first.seen).toHaveLength(0);

    // an unknown engine is a clear answer, and nobody is asked
    first.seen = []; second.seen = [];
    const none = await post("/__vtes_llm/test", { engine: "nobody" });
    expect(none.json).toMatchObject({ configured: true, reachable: false, message: "This engine is not configured.", engines: [] });
    expect(first.seen.length + second.seen.length).toBe(0);

    // one engine failing does not hide the other; the message is ours, not the provider's
    second.handler = (_s, res) => json(res, 401, { error: `nope ${KEY_B}` });
    const mixed = await post("/__vtes_llm/test", {});
    expect(mixed.json.reachable).toBe(true);
    expect(mixed.json.engines[1]).toMatchObject({ name: "muse", reachable: false, state: "unknown", message: "The provider rejected the API key." });
    expect(received.join("\n")).not.toMatch(/sk-|nope/);
  });
});

describe("4.10c: the default engine and today's .env.local", () => {
  it("answers a request with no engine exactly as before: role model, then backups", async () => {
    const s = stubFetch((c) => (c.model === "a/strategist" ? new Response("{}", { status: 404 }) : answer("b")));
    const { client, clock } = makeClient(resolveLlmConfig({ VTES_LLM_BASE_URL: "https://a.test/v1", VTES_LLM_MODEL: "a/main", VTES_LLM_API_KEY: KEY_A, VTES_LLM_MODEL_STRATEGIST: "a/strategist", VTES_LLM_FALLBACK_MODELS: "a/backup" }).config!, s.fn);
    expect(await clock.settle(client.chat(request()))).toMatchObject({ ok: true, model: "a/backup" });
    expect(misdelivered(s.calls, { "a.test": KEY_A })).toEqual([]);
    expect(FAKE_KEY).toBeTruthy();
  });
});
