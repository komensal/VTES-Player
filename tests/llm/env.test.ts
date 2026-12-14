import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadEnv } from "vite";
import { llmEnvFrom, loadLlmConfig, modelChain, modelForRole, publicStatus, resolveLlmConfig, scrubSecret } from "../../scripts/llm/env.ts";
import { FAKE_KEY } from "./helpers.ts";

const BASE = { VTES_LLM_BASE_URL: "https://provider.test/v1/", VTES_LLM_MODEL: "main/model", VTES_LLM_API_KEY: FAKE_KEY };
const cfg = (extra: Record<string, string> = {}) => resolveLlmConfig({ ...BASE, ...extra }).config!;

describe("provider configuration", () => {
  it("uses the default model for a role without one of its own", () => {
    const config = cfg({ VTES_LLM_MODEL_PLAYBOOK: "play/model" });
    expect(modelForRole(config, "strategist")).toBe("main/model");
    expect(modelForRole(config, "playbook")).toBe("play/model");
    // a valid settings override wins, an invalid one is ignored
    expect(modelForRole(config, "strategist", "mine/override")).toBe("mine/override");
    expect(modelForRole(config, "strategist", "bad model!")).toBe("main/model");
    expect(config.baseUrl).toBe("https://provider.test/v1");
  });

  it("orders the backups after the main model, once each, and drops them for a measurement", () => {
    const config = cfg({ VTES_LLM_FALLBACK_MODELS: " b1 , b2,b1,main/model," });
    expect(modelChain(config, "strategist")).toEqual(["main/model", "b1", "b2"]);
    expect(modelChain(config, "strategist", "b2")).toEqual(["b2", "b1", "main/model"]);
    expect(modelChain(config, "strategist", "b2", true)).toEqual(["b2"]);
  });

  it("reads pacing and the timeout, with sensible defaults", () => {
    expect(cfg()).toMatchObject({ rpm: 30, rpmTotal: null, timeoutMs: 300_000 });
    expect(cfg({ VTES_LLM_RPM: "12", VTES_LLM_RPM_TOTAL: "40", VTES_LLM_TIMEOUT_MS: "45000" })).toMatchObject({ rpm: 12, rpmTotal: 40, timeoutMs: 45_000 });
  });

  it("reads the settings for cut-off answers, all off by default", () => {
    expect(cfg()).toMatchObject({ tryTimeoutMs: null, maxTokens: 24_000, providerOrder: [], cutDir: null });
    expect(cfg({ VTES_LLM_TRY_TIMEOUT_MS: "180000", VTES_LLM_MAX_TOKENS: "64000", VTES_LLM_PROVIDER_ORDER: " meta, google-vertex,", VTES_LLM_CUT_DIR: "logs/llm-cut" }))
      .toMatchObject({ tryTimeoutMs: 180_000, maxTokens: 64_000, providerOrder: ["meta", "google-vertex"], cutDir: "logs/llm-cut" });
    expect(resolveLlmConfig({ ...BASE, VTES_LLM_PROVIDER_ORDER: "meta;google" }).config).toBeNull();
    expect(resolveLlmConfig({ ...BASE, VTES_LLM_MAX_TOKENS: "lots" }).config).toBeNull();
  });

  it("accepts a local server with no key", () => {
    const { config } = resolveLlmConfig({ VTES_LLM_BASE_URL: "http://127.0.0.1:11434/v1", VTES_LLM_MODEL: "qwen3:8b" });
    expect(config).toMatchObject({ apiKey: null, baseUrl: "http://127.0.0.1:11434/v1" });
  });

  it("is simply not configured without a base URL", () => {
    expect(resolveLlmConfig({})).toEqual({ config: null, problems: [] });
    expect(publicStatus(resolveLlmConfig({}))).toMatchObject({ configured: false, host: null });
  });

  it("refuses an unusable configuration and never repeats a value in the problem", () => {
    const secretUrl = `https://user:${FAKE_KEY}@provider.test/v1`;
    for (const bad of ["ftp://provider.test", "not a url", secretUrl, "https://provider.test/v1?key=abc", "file:///etc/passwd"]) {
      const result = resolveLlmConfig({ ...BASE, VTES_LLM_BASE_URL: bad });
      expect(result.config, bad).toBeNull();
      expect(result.problems.length, bad).toBeGreaterThan(0);
      expect(JSON.stringify(result)).not.toContain(FAKE_KEY);
    }
    expect(resolveLlmConfig({ VTES_LLM_BASE_URL: BASE.VTES_LLM_BASE_URL }).problems).toEqual(["VTES_LLM_MODEL is missing."]);
    expect(resolveLlmConfig({ ...BASE, VTES_LLM_RPM: "fast" }).config).toBeNull();
    expect(resolveLlmConfig({ ...BASE, VTES_LLM_MODEL: "bad model" }).config).toBeNull();
  });

  it("tells the browser who is configured, never the key", () => {
    const status = publicStatus(resolveLlmConfig({ ...BASE, VTES_LLM_MODEL_PLAYBOOK: "play/model", VTES_LLM_FALLBACK_MODELS: "b1" }), { strategist: "mine/s" });
    expect(status).toMatchObject({ configured: true, host: "provider.test", hasKey: true, roles: { strategist: "mine/s", playbook: "play/model" }, fallbackModels: ["b1"] });
    expect(JSON.stringify(status)).not.toContain(FAKE_KEY);
  });

  it("scrubs a key out of any text, and ignores a secret too short to be one", () => {
    expect(scrubSecret(`a ${FAKE_KEY} b ${FAKE_KEY}`, FAKE_KEY)).toBe("a [key] b [key]");
    expect(scrubSecret("abc", "")).toBe("abc");
    expect(scrubSecret("abc", "ab")).toBe("abc");
  });
});

describe("one reader for the dev server and the command line", () => {
  const saved: Record<string, string | undefined> = {};
  let dir = "";
  beforeEach(() => {
    for (const k of Object.keys(process.env)) if (k.startsWith("VTES_LLM_")) { saved[k] = process.env[k]; delete process.env[k]; }
    dir = mkdtempSync(join(tmpdir(), "vtes-env-"));
  });
  afterEach(() => {
    for (const [k, v] of Object.entries(saved)) if (v !== undefined) process.env[k] = v;
    rmSync(dir, { recursive: true, force: true });
  });

  it("reads the same values in both, including quotes and comments", () => {
    writeFileSync(join(dir, ".env.local"), [
      "# provider", "VTES_LLM_BASE_URL=https://provider.test/v1", `VTES_LLM_API_KEY="${FAKE_KEY}"`,
      "VTES_LLM_MODEL=main/model # the default", "VTES_LLM_MODEL_STRATEGIST='strat/model'",
      "VTES_LLM_FALLBACK_MODELS=b1,b2", "VITE_PUBLIC=ok", "OTHER=1",
    ].join("\n"));
    // what vite.config.ts does: loadEnv(mode, cwd, "") and hand over the VTES_LLM_* part
    const dev = resolveLlmConfig(llmEnvFrom(loadEnv("development", dir, "")));
    const cli = loadLlmConfig(dir);
    expect(cli).toEqual(dev);
    expect(cli.config).toMatchObject({ apiKey: FAKE_KEY, defaultModel: "main/model", roleModels: { strategist: "strat/model" }, fallbackModels: ["b1", "b2"] });
    expect(Object.keys(llmEnvFrom(loadEnv("development", dir, "")))).not.toContain("OTHER");
  });

  it("lets a variable set in the shell win over the file, in both", () => {
    writeFileSync(join(dir, ".env.local"), "VTES_LLM_BASE_URL=https://file.test/v1\nVTES_LLM_MODEL=from-file\n");
    process.env["VTES_LLM_MODEL"] = "from-shell";
    try {
      expect(loadLlmConfig(dir).config?.defaultModel).toBe("from-shell");
      expect(resolveLlmConfig(llmEnvFrom(loadEnv("development", dir, ""))).config?.defaultModel).toBe("from-shell");
    } finally { delete process.env["VTES_LLM_MODEL"]; }
  });

  it("never offers the browser a VTES_LLM_ variable: Vite exposes only VITE_ ones", () => {
    writeFileSync(join(dir, ".env.local"), `VTES_LLM_API_KEY=${FAKE_KEY}\nVITE_SHOWN=yes\n`);
    const exposed = loadEnv("development", dir, "VITE_");
    expect(exposed).toEqual({ VITE_SHOWN: "yes" });
    expect(JSON.stringify(exposed)).not.toContain(FAKE_KEY);
  });

  it("is a file git ignores", () => {
    // exit code 0 and the path echoed back mean "ignored"; a path git does not ignore exits 1
    expect(execFileSync("git", ["check-ignore", ".env.local"], { encoding: "utf8" }).trim()).toBe(".env.local");
    expect(() => execFileSync("git", ["check-ignore", "package.json"], { stdio: "pipe" })).toThrow();
  });
});
