import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ModelTrialPanel, parseModelList } from "../../src/ui/model-trial-panel.ts";
import { emptyStore, modelStore, serializeStore } from "../../src/ui/model-trial-store.ts";
import { played } from "./model-trial-helpers.ts";
import type { TrialWorkerIn, TrialWorkerOut } from "../../src/ui/model-trial-worker.ts";

const MODELS = "nvidia/nemotron-3-ultra-550b-a55b\nmoonshotai/kimi-k3.1-pro, z-ai/glm-5.3-flash";
const status = (over: Record<string, unknown> = {}) => ({ configured: true, host: "provider.test", hasKey: true, roles: { strategist: "m", playbook: "m" }, fallbackModels: [], problems: [], rpm: 30, ...over });

let storage: Map<string, string>;
let workers: FakeWorker[];
let chatCalls: number;

class FakeWorker {
  sent: TrialWorkerIn[] = [];
  onmessage: ((e: MessageEvent<TrialWorkerOut>) => void) | null = null;
  onerror: ((e: ErrorEvent) => void) | null = null;
  terminated = false;
  constructor() { workers.push(this); }
  postMessage(m: TrialWorkerIn): void { this.sent.push(m); }
  terminate(): void { this.terminated = true; }
  reply(m: TrialWorkerOut): void { this.onmessage!({ data: m } as MessageEvent<TrialWorkerOut>); }
}

function provider(answer: Record<string, unknown> | null): void {
  vi.stubGlobal("fetch", async (url: string) => {
    if (String(url).endsWith("/chat")) chatCalls++;
    return answer === null ? new Response("{}", { status: 404 }) : new Response(JSON.stringify(answer), { status: 200 });
  });
}

function make(busy = false): { panel: ModelTrialPanel; repaints: () => number; html: () => string; root: HTMLElement } {
  let repaints = 0;
  const panel = new ModelTrialPanel({ repaint: () => { repaints++; }, busy: () => busy });
  return { panel, repaints: () => repaints, html: () => panel.markup(), root: null as unknown as HTMLElement };
}
const settle = async (): Promise<void> => { for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0)); };
const enabled = (html: string, id: string): boolean => !new RegExp(`<button id="${id}"[^>]* disabled`).test(html);

beforeEach(() => {
  storage = new Map(); workers = []; chatCalls = 0;
  vi.stubGlobal("localStorage", { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => { storage.set(k, v); }, removeItem: (k: string) => { storage.delete(k); } });
  vi.stubGlobal("Worker", FakeWorker);
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("model trial panel: models and provider", () => {
  it("reads a typed list of models, one per line or separated by commas, without duplicates", () => {
    expect(parseModelList(MODELS)).toEqual(["nvidia/nemotron-3-ultra-550b-a55b", "moonshotai/kimi-k3.1-pro", "z-ai/glm-5.3-flash"]);
    expect(parseModelList(" a ,\n\n b, a ")).toEqual(["a", "b"]);
    expect(parseModelList("")).toEqual([]);
  });

  it("says there is no provider, and starts nothing", async () => {
    provider(status({ configured: false, host: null, hasKey: false, problems: [] }));
    const { panel, html, repaints } = make();
    panel.prefs.models = MODELS;
    expect(html()).toContain("Checking the provider");
    await settle();
    expect(repaints()).toBeGreaterThan(0);
    const text = html();
    expect(text).toContain("No provider is configured, so a trial cannot start");
    expect(text).toContain("docs/llm-provider-setup.md");
    for (const id of ["trial-pilot", "trial-start", "trial-resume", "trial-extend"]) expect(enabled(text, id)).toBe(false);
    // even pressing it does nothing: no worker, no request to the model
    await (panel as unknown as { run(k: string): Promise<void> }).run("pilot");
    expect(workers).toHaveLength(0);
    expect(chatCalls).toBe(0);
  });

  it("says a build with no bridge cannot run a trial", async () => {
    vi.stubEnv("DEV", false);
    const { panel, html } = make();
    panel.prefs.models = MODELS;
    html();
    await settle();
    const text = html();
    expect(text).toContain("not available in this build");
    expect(enabled(text, "trial-pilot")).toBe(false);
    await (panel as unknown as { run(k: string): Promise<void> }).run("pilot");
    expect(workers).toHaveLength(0);
  });

  it("refuses an empty or malformed model list before asking anything", async () => {
    provider(status());
    const { panel, html } = make();
    html(); await settle();
    expect(enabled(html(), "trial-pilot")).toBe(false); // no model typed
    panel.prefs.models = "ok/model\nnot a model!";
    expect(enabled(html(), "trial-pilot")).toBe(false);
    await (panel as unknown as { run(k: string): Promise<void> }).run("pilot");
    expect(workers).toHaveLength(0);
    expect(html()).toContain('&quot;not a model!&quot; is not a valid model name.');
  });
});

describe("model trial panel: pilot, start, resume, extend, cancel", () => {
  const run = (panel: ModelTrialPanel, kind: string): Promise<void> => (panel as unknown as { run(k: string): Promise<void> }).run(kind);

  async function ready() {
    provider(status());
    const h = make();
    h.panel.prefs.models = MODELS;
    h.html(); await settle();
    return h;
  }

  it("starts with the pilot: one game per model, and Start waits for it", async () => {
    const { panel, html } = await ready();
    expect(enabled(html(), "trial-pilot")).toBe(true);
    expect(enabled(html(), "trial-start")).toBe(false);
    expect(html()).toContain("Play the pilot game first");
    await run(panel, "start"); // refused: no estimate yet
    expect(workers).toHaveLength(0);
    await run(panel, "pilot");
    expect(workers).toHaveLength(1);
    expect(workers[0]!.sent[0]).toEqual({ type: "run", config: { models: parseModelList(MODELS), deals: 1, seed: 4242, parallel: 4, deadlineMs: 600_000 }, stored: null });
    // while it runs, the fields and the other buttons are locked and Cancel is open
    const during = html();
    expect(enabled(during, "trial-cancel")).toBe(true);
    expect(enabled(during, "trial-pilot")).toBe(false);
    expect(during).toMatch(/<textarea id="trial-models"[^>]* disabled/);
  });

  it("keeps what the worker saves, shows the estimate and the report, and opens Start", async () => {
    const { panel, html } = await ready();
    await run(panel, "pilot");
    const w = workers[0]!;
    const store = emptyStore(4242, "x");
    store.reference[0] = played(0, { vp: 2 });
    for (const m of parseModelList(MODELS)) {
      modelStore(store, m).games[0] = played(0, { vp: 3, asked: 70, usage: [{ kind: "direct", role: "strategist", model: m, requests: 70, failures: 0, retries: 0, fallbacks: 0, answered: 70, latencyMs: 70 * 30_000, tokenReports: 0, promptTokens: 0, completionTokens: 0 }] });
    }
    w.reply({ type: "save", text: serializeStore(store) });
    w.reply({ type: "done", cancelled: false });
    expect(storage.get("vtes.modelTrial.store.4242")).toBe(serializeStore(store));
    expect(w.terminated).toBe(true);
    const text = html();
    expect(text).toContain("Estimate for 100 deals");
    expect(text).toMatch(/nvidia\/nemotron-3-ultra-550b-a55b<\/td><td>99<\/td><td>70<\/td><td>6,930<\/td>/);
    expect(text).toContain("30.0 s");
    expect(text).toContain("trial-report"); // the report table
    expect(text).toContain("The pilot game is finished");
    expect(enabled(text, "trial-start")).toBe(true);
    expect(enabled(text, "trial-resume")).toBe(true);
    expect(enabled(text, "trial-extend")).toBe(true); // 100 deals asked, none run yet
  });

  it("resumes with the deals of the last run, and extends only to a larger number", async () => {
    const { panel, html } = await ready();
    const store = emptyStore(4242, "x");
    store.reference[0] = played(0);
    for (const m of parseModelList(MODELS)) modelStore(store, m).games[0] = played(0, { asked: 70, usage: [{ kind: "direct", role: "strategist", model: m, requests: 70, failures: 0, retries: 0, fallbacks: 0, answered: 70, latencyMs: 2000, tokenReports: 0, promptTokens: 0, completionTokens: 0 }] });
    storage.set("vtes.modelTrial.store.4242", serializeStore(store));

    panel.prefs.deals = 40;
    await run(panel, "start");
    expect(workers[0]!.sent[0]).toMatchObject({ type: "run", config: { deals: 40 } });
    expect((workers[0]!.sent[0] as { stored: string }).stored).toBe(serializeStore(store)); // the earlier results go in
    workers[0]!.reply({ type: "done", cancelled: true });
    expect(html()).toContain("Stopped. The games in progress keep their answers");

    // resume goes on with the 40 deals of the run that was stopped, whatever the field says now
    panel.prefs.deals = 10;
    await run(panel, "resume");
    expect(workers[1]!.sent[0]).toMatchObject({ config: { deals: 40 } });
    workers[1]!.reply({ type: "done", cancelled: false });

    // extend: a number that is not larger is refused with no worker, a larger one plays the new deals only
    panel.prefs.deals = 40;
    await run(panel, "extend");
    expect(workers).toHaveLength(2);
    expect(html()).toContain("Enter a larger number of deals");
    panel.prefs.deals = 80;
    await run(panel, "extend");
    expect(workers[2]!.sent[0]).toMatchObject({ config: { deals: 80 } });
    expect(panel.prefs.runDeals).toBe(80);
  });

  it("cancels by telling the worker, and leaving the lab does the same", async () => {
    const { panel } = await ready();
    await run(panel, "pilot");
    panel.cancel();
    expect(workers[0]!.sent.at(-1)).toEqual({ type: "cancel" });
    workers[0]!.reply({ type: "done", cancelled: true });
    await run(panel, "pilot");
    panel.leave();
    expect(workers[1]!.sent.at(-1)).toEqual({ type: "cancel" });
    // negative control: nothing running, nothing sent
    workers[1]!.reply({ type: "done", cancelled: true });
    panel.leave();
    expect(workers[1]!.sent.filter((m) => m.type === "cancel")).toHaveLength(1);
  });

  it("does not start while another lab run is going, and forgets results only on a second click", async () => {
    provider(status());
    const busy = make(true);
    busy.panel.prefs.models = MODELS;
    busy.html(); await settle();
    expect(enabled(busy.html(), "trial-pilot")).toBe(false);
    await run(busy.panel, "pilot");
    expect(workers).toHaveLength(0);

    const { panel, html } = await ready();
    const store = emptyStore(4242, "x");
    modelStore(store, "a/x").games[0] = played(0);
    storage.set("vtes.modelTrial.store.4242", serializeStore(store));
    const press = (panel as unknown as { forget(): void }).forget.bind(panel);
    press();
    expect(html()).toContain("Click again to forget");
    expect(storage.has("vtes.modelTrial.store.4242")).toBe(true);
    press();
    expect(storage.has("vtes.modelTrial.store.4242")).toBe(false);
  });

  it("keeps what was typed across a reload", async () => {
    const { panel } = await ready();
    panel.prefs.deals = 30; panel.prefs.seed = 9;
    (panel as unknown as { savePrefs(): void }).savePrefs();
    const again = new ModelTrialPanel({ repaint: () => undefined, busy: () => false });
    expect(again.prefs).toMatchObject({ models: MODELS, deals: 30, seed: 9, parallel: 4, deadlineSeconds: 600 });
    // a damaged entry is forgotten, not trusted
    storage.set("vtes.modelTrial.prefs", '{"deals":-5,"seed":"x","models":7}');
    expect(new ModelTrialPanel({ repaint: () => undefined, busy: () => false }).prefs).toMatchObject({ models: "", deals: 100, seed: 4242 });
  });
});
