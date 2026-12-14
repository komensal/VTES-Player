/**
 * The browser's way to a language model: the local bridge `/__vtes_llm/*`.
 *
 * The bridge exists only on the dev server (`apply: "serve"`). Every route
 * name below sits inside `import.meta.env.DEV`, which a production build
 * replaces with `false`, so a static build carries no bridge route at all and
 * every function here reports "not available in this build" without a request.
 *
 * What comes back is checked before it is trusted: a result is rebuilt from
 * its known fields, with OUR sentence for its error code, so nothing a server
 * says (and nothing a provider said to it) is shown or logged as received.
 */

import {
  LLM_ENGINE_NAME, LLM_ERROR_TEXT, LLM_ROLES, llmFailure,
  type LlmAttempt, type LlmChatResult, type LlmEngineInfo, type LlmEngineTest, type LlmErrorCode, type LlmPublicStatus, type LlmRole, type LlmRoleTest, type LlmTestResult, type LlmTransport,
} from "./llm-types.ts";

/** True only where the dev server serves the game (a static build has no bridge). */
export function llmBridgeAvailable(): boolean {
  return import.meta.env.DEV === true;
}

type Route = "chat" | "status" | "test";

/** POST to a bridge route; null in a build that has no bridge. */
async function bridgePost(route: Route, body: unknown, signal?: AbortSignal, timeoutMs?: number): Promise<Response | null> {
  if (!import.meta.env.DEV) return null;
  const timeout = timeoutMs !== undefined ? AbortSignal.timeout(timeoutMs) : undefined;
  const combined = signal && timeout ? AbortSignal.any([signal, timeout]) : (signal ?? timeout);
  return fetch(`/__vtes_llm/${route}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    ...(combined ? { signal: combined } : {}),
  });
}

const isCode = (value: unknown): value is LlmErrorCode => typeof value === "string" && value in LLM_ERROR_TEXT;
const num = (value: unknown): number | undefined => (typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : undefined);

function cleanAttempt(raw: unknown): LlmAttempt | null {
  const a = raw as Record<string, unknown> | null;
  if (!a || typeof a["model"] !== "string" || typeof a["ok"] !== "boolean") return null;
  const cut = num(a["cut"]), status = num(a["status"]), prompt = num(a["promptTokens"]), completion = num(a["completionTokens"]);
  return {
    model: a["model"], ok: a["ok"], retries: num(a["retries"]) ?? 0, latencyMs: num(a["latencyMs"]) ?? 0,
    ...(a["ok"] === false && isCode(a["error"]) ? { error: a["error"] } : {}),
    ...(cut ? { cut } : {}), ...(status !== undefined ? { status } : {}), ...(prompt !== undefined ? { promptTokens: prompt } : {}),
    ...(completion !== undefined ? { completionTokens: completion } : {}), ...(a["skipped"] === true ? { skipped: true } : {}),
  };
}

/** A result from the bridge, rebuilt from its known fields; null when it is not one. */
export function readChatResult(raw: unknown): LlmChatResult | null {
  const r = raw as Record<string, unknown> | null;
  if (!r || typeof r["model"] !== "string" || !Array.isArray(r["attempts"])) return null;
  const attempts = r["attempts"].map(cleanAttempt).filter((a): a is LlmAttempt => a !== null);
  const latencyMs = num(r["latencyMs"]) ?? 0;
  const engine = typeof r["engine"] === "string" && (LLM_ENGINE_NAME.test(r["engine"]) || r["engine"] === "default") ? r["engine"] : undefined;
  if (r["ok"] === true) return { ok: true, value: r["value"], model: r["model"], latencyMs, attempts, ...(engine !== undefined ? { engine } : {}) };
  if (r["ok"] === false && isCode(r["error"])) return llmFailure(r["error"], r["model"], attempts, latencyMs, engine);
  return null;
}

/**
 * The transport browser-side agents use: one POST to `/__vtes_llm/chat`.
 *
 * It sets NO deadline of its own: only the caller's signal ends the fetch. A
 * trial's request may carry a deadline of ten minutes (`timeoutMs`), and the
 * deadline is the bridge's to keep, so nothing here may cut it shorter.
 */
export function browserLlmTransport(): LlmTransport {
  return async (request, signal) => {
    const model = request.model ?? "";
    let response: Response | null;
    try {
      response = await bridgePost("chat", request, signal);
    } catch {
      return llmFailure(signal?.aborted ? "aborted" : "network", model);
    }
    if (response === null) return llmFailure("unavailable_here", model);
    const data: unknown = await response.json().catch(() => null);
    return (response.ok ? readChatResult(data) : null) ?? llmFailure(response.status === 403 ? "unavailable_here" : "bad_request", model);
  };
}

/** Per-role model overrides from the settings; an empty one means "use the configured model". */
export type LlmOverrides = Partial<Record<LlmRole, string>>;

function overridesBody(overrides: LlmOverrides): { overrides: LlmOverrides } {
  const clean: LlmOverrides = {};
  for (const role of LLM_ROLES) if (overrides[role]) clean[role] = overrides[role]!;
  return { overrides: clean };
}

/** Which engines are configured, and which model does each role use? Null where there is no bridge. */
function cleanEngine(raw: unknown): LlmEngineInfo | null {
  const e = raw as Record<string, unknown> | null;
  if (!e || typeof e["name"] !== "string" || !(LLM_ENGINE_NAME.test(e["name"]) || e["name"] === "default") || typeof e["model"] !== "string") return null;
  return {
    name: e["name"], label: typeof e["label"] === "string" ? e["label"].slice(0, 40) : e["name"], model: e["model"],
    paid: e["paid"] === true, hasKey: e["hasKey"] === true, rpm: num(e["rpm"]) ?? 0,
  };
}

export async function llmBridgeStatus(overrides: LlmOverrides = {}, signal?: AbortSignal): Promise<LlmPublicStatus | null> {
  try {
    const response = await bridgePost("status", overridesBody(overrides), signal, 10_000);
    if (response === null || !response.ok) return null;
    const data = await response.json() as Partial<LlmPublicStatus> | null;
    if (!data || typeof data.configured !== "boolean") return null;
    const roleModel = (role: LlmRole): string | null => (typeof data.roles?.[role] === "string" ? data.roles[role] : null);
    return {
      configured: data.configured, host: typeof data.host === "string" ? data.host : null, hasKey: data.hasKey === true,
      engines: Array.isArray(data.engines) ? data.engines.map(cleanEngine).filter((e): e is LlmEngineInfo => e !== null) : [],
      roles: { strategist: roleModel("strategist"), tactician: roleModel("tactician"), playbook: roleModel("playbook") },
      fallbackModels: Array.isArray(data.fallbackModels) ? data.fallbackModels.filter((m): m is string => typeof m === "string") : [],
      problems: Array.isArray(data.problems) ? data.problems.filter((m): m is string => typeof m === "string") : [],
      ...(typeof data.rpm === "number" && Number.isFinite(data.rpm) && data.rpm > 0 ? { rpm: data.rpm } : {}),
    };
  } catch {
    return null;
  }
}

/** Ask the provider which models it offers, and report each role's. Null where there is no bridge. */
export async function llmBridgeTest(overrides: LlmOverrides = {}, signal?: AbortSignal, engine?: string): Promise<LlmTestResult | null> {
  try {
    const response = await bridgePost("test", { ...overridesBody(overrides), ...(engine !== undefined ? { engine } : {}) }, signal, 45_000);
    if (response === null || !response.ok) return null;
    const data = await response.json() as Partial<LlmTestResult> | null;
    if (!data || typeof data.configured !== "boolean") return null;
    const sentence = (value: unknown): string | null => (typeof value === "string" && Object.values(LLM_ERROR_TEXT).includes(value) ? value : null);
    const role = (value: unknown): LlmRoleTest | null => {
      const r = value as { model?: unknown; state?: unknown } | null;
      return r && typeof r.model === "string" && (r.state === "available" || r.state === "unavailable" || r.state === "unknown") ? { model: r.model, state: r.state } : null;
    };
    const engineTest = (value: unknown): LlmEngineTest | null => {
      const e = value as Record<string, unknown> | null;
      const state = e?.["state"];
      if (!e || typeof e["name"] !== "string" || !(LLM_ENGINE_NAME.test(e["name"]) || e["name"] === "default") || typeof e["model"] !== "string") return null;
      if (state !== "available" && state !== "unavailable" && state !== "unknown") return null;
      return { name: e["name"], label: typeof e["label"] === "string" ? e["label"].slice(0, 40) : e["name"], model: e["model"], reachable: e["reachable"] === true, message: sentence(e["message"]), state };
    };
    return {
      configured: data.configured, reachable: data.reachable === true,
      // Only one of our own sentences is shown, whatever the server sent.
      message: sentence(data.message),
      roles: { strategist: role(data.roles?.strategist), tactician: role(data.roles?.tactician), playbook: role(data.roles?.playbook) },
      engines: Array.isArray(data.engines) ? data.engines.map(engineTest).filter((e): e is LlmEngineTest => e !== null) : [],
    };
  } catch {
    return null;
  }
}
