/**
 * THE LLM BRIDGE (openspec boty-2-liga, D7): the Vite middleware `/__vtes_llm/*`.
 *
 * DEV SERVER ONLY (`apply: "serve"`): a production build contains no bridge, and
 * the browser agents report themselves unavailable there. It is the browser's
 * only way to the provider client, and it is built so the key stays here:
 *
 *  - every route runs the shared local-only guard first (scripts/local-guard.ts);
 *  - the keys (one per engine) are read from `.env.local` by `vite.config.ts` and
 *    handed to this plugin as `options.env`; no route returns one, and every answer
 *    is scrubbed of all of them as a last defence, so even a provider that echoes
 *    one back reaches no one. A request names an engine; it never carries an address;
 *  - an answer to the browser is the client's `LlmChatResult`, which holds a code
 *    and our own sentence, never a provider body, header or error message;
 *  - with no provider configured no route makes a request to anyone.
 *
 * Routes (all POST, JSON):
 *   /__vtes_llm/status  the engines (names, labels, models, paid marks) and which model each role uses (no network)
 *   /__vtes_llm/test    asks each engine's provider (or the one named) which models it offers
 *   /__vtes_llm/chat    one request through the client
 */

import type { Plugin } from "vite";
import { LLM_ENGINE_NAME, LLM_MODEL_NAME, LLM_ROLES, LLM_ERROR_TEXT, llmFailure, type LlmChatRequest, type LlmChatResult, type LlmProgress, type LlmEngineTest, type LlmErrorCode, type LlmRole, type LlmRoleTest, type LlmTestResult } from "../../src/ai/llm-types.ts";
import { guardedJson, type Reply } from "../local-guard.ts";
import { LlmClient, realClock, type Clock } from "./client.ts";
import { allEngines, allKeys, defaultEngineOf, modelForRole, publicStatus, resolveLlmConfig, scrubSecret } from "./env.ts";

export interface LlmBridgeOptions {
  /** The `VTES_LLM_*` variables, read by `vite.config.ts`. */
  env: Record<string, string>;
  /** For tests: the fetch the client uses. */
  fetch?: typeof fetch;
  /** For tests: the clock the client uses. */
  clock?: Clock;
  /** For tests: the clock the chat route's keep-alive spaces run on (default: `clock`, else real time). */
  heartbeatClock?: Clock;
  /** Where one safe line per request goes; defaults to the dev server's log. */
  log?: (line: string) => void;
}

const NAME = /^[A-Za-z0-9_-]{1,64}$/;

/** A request that has run this long starts sending a space this often. */
export const HEARTBEAT_MS = 20_000;

/** Read an optional per-role model override out of a request body. */
function overridesOf(body: unknown): Partial<Record<LlmRole, string | null>> {
  const raw = (body as { overrides?: Record<string, unknown> } | null)?.overrides;
  const out: Partial<Record<LlmRole, string | null>> = {};
  for (const role of LLM_ROLES) {
    const value = raw?.[role];
    if (typeof value === "string" && LLM_MODEL_NAME.test(value.trim())) out[role] = value.trim();
  }
  return out;
}

/** The chat request in a body, or why it is not one. */
function parseChat(body: unknown): { ok: true; request: LlmChatRequest } | { ok: false; error: string } {
  const b = body as Record<string, unknown> | null;
  if (!b || typeof b !== "object") return { ok: false, error: "Invalid request." };
  if (!LLM_ROLES.includes(b["role"] as LlmRole)) return { ok: false, error: "Invalid role." };
  if (typeof b["prompt"] !== "string" || b["prompt"].length < 1 || b["prompt"].length > 600_000) return { ok: false, error: "Invalid prompt." };
  if (b["system"] !== undefined && (typeof b["system"] !== "string" || b["system"].length > 50_000)) return { ok: false, error: "Invalid system text." };
  const schema = b["schema"] as { name?: unknown; schema?: unknown } | undefined;
  if (!schema || typeof schema.name !== "string" || !NAME.test(schema.name) || typeof schema.schema !== "object" || schema.schema === null || Array.isArray(schema.schema) || JSON.stringify(schema.schema).length > 300_000) {
    return { ok: false, error: "Invalid schema." };
  }
  if (b["engine"] !== undefined && (typeof b["engine"] !== "string" || !(LLM_ENGINE_NAME.test(b["engine"]) || b["engine"] === "default"))) return { ok: false, error: "Invalid engine name." };
  if (b["model"] !== undefined && (typeof b["model"] !== "string" || !LLM_MODEL_NAME.test(b["model"]))) return { ok: false, error: "Invalid model name." };
  if (b["noBackup"] !== undefined && typeof b["noBackup"] !== "boolean") return { ok: false, error: "Invalid backup flag." };
  if (b["maxTokens"] !== undefined && (typeof b["maxTokens"] !== "number" || !Number.isInteger(b["maxTokens"]) || b["maxTokens"] < 1 || b["maxTokens"] > 64_000)) return { ok: false, error: "Invalid token limit." };
  if (b["kind"] !== undefined && (typeof b["kind"] !== "string" || !/^[\w.-]{0,40}$/.test(b["kind"]))) return { ok: false, error: "Invalid kind." };
  if (b["timeoutMs"] !== undefined && (typeof b["timeoutMs"] !== "number" || !Number.isInteger(b["timeoutMs"]) || b["timeoutMs"] < 1000 || b["timeoutMs"] > 3_600_000)) return { ok: false, error: "Invalid deadline." };
  if (b["patient"] !== undefined && typeof b["patient"] !== "boolean") return { ok: false, error: "Invalid patience flag." };
  if (b["maxTries"] !== undefined && (typeof b["maxTries"] !== "number" || !Number.isInteger(b["maxTries"]) || b["maxTries"] < 1 || b["maxTries"] > 10)) return { ok: false, error: "Invalid try count." };
  const request: LlmChatRequest = {
    role: b["role"] as LlmRole, prompt: b["prompt"], schema: { name: schema.name, schema: schema.schema as Record<string, unknown> },
    ...(typeof b["system"] === "string" ? { system: b["system"] } : {}),
    ...(typeof b["engine"] === "string" ? { engine: b["engine"] } : {}),
    ...(typeof b["model"] === "string" ? { model: b["model"] } : {}),
    ...(typeof b["noBackup"] === "boolean" ? { noBackup: b["noBackup"] } : {}),
    ...(typeof b["maxTokens"] === "number" ? { maxTokens: b["maxTokens"] } : {}),
    ...(typeof b["kind"] === "string" ? { kind: b["kind"] } : {}),
    // A trial's own deadline and patience pass through whole: the bridge never cuts a request shorter than its sender asked.
    ...(typeof b["timeoutMs"] === "number" ? { timeoutMs: b["timeoutMs"] } : {}),
    ...(typeof b["patient"] === "boolean" ? { patient: b["patient"] } : {}),
    ...(typeof b["maxTries"] === "number" ? { maxTries: b["maxTries"] } : {}),
  };
  return { ok: true, request };
}

export function llmBridge(options: LlmBridgeOptions): Plugin {
  const resolved = resolveLlmConfig(options.env);
  const config = resolved.config;
  const secrets = allKeys(config);
  const heartbeatClock = options.heartbeatClock ?? options.clock ?? realClock;
  return {
    name: "vtes-llm-bridge",
    apply: "serve",
    configureServer(server) {
      const log = options.log ?? ((line: string) => server.config.logger.info(`[vtes-llm] ${line}`));
      const client = config ? new LlmClient({ config, ...(options.fetch ? { fetch: options.fetch } : {}), ...(options.clock ? { clock: options.clock } : {}), log: (line) => log(scrubSecret(line, secrets)) }) : null;
      /** Every answer leaves through here, scrubbed of the key. */
      const send = (reply: Reply, status: number, data: unknown): void => {
        reply(status, JSON.parse(scrubSecret(JSON.stringify(data), secrets)));
      };

      server.middlewares.use((req, res, next) => {
        const path = (req.url ?? "").split("?", 1)[0];
        if (path !== "/__vtes_llm/chat" && path !== "/__vtes_llm/status" && path !== "/__vtes_llm/test") return next();
        guardedJson(req, res, { what: "The LLM bridge", maxBytes: 1024 * 1024 }, async (body, reply) => {
          if (path === "/__vtes_llm/status") { send(reply, 200, publicStatus(resolved, overridesOf(body))); return; }

          const controller = new AbortController();
          res.on("close", () => { if (!res.writableEnded) controller.abort(); });

          if (path === "/__vtes_llm/test") {
            const overrides = overridesOf(body);
            const asked = (body as { engine?: unknown } | null)?.engine;
            const none = { strategist: null, tactician: null, playbook: null };
            if (!config || !client) {
              send(reply, 200, { configured: false, reachable: false, message: LLM_ERROR_TEXT.not_configured, roles: none, engines: [] } satisfies LlmTestResult);
              return;
            }
            // One engine when the request names it (an unknown name is an error, never another engine); else every engine.
            let engines = allEngines(config);
            if (asked !== undefined) {
              engines = typeof asked === "string" ? engines.filter((e) => e.name === asked) : [];
              if (engines.length === 0) {
                send(reply, 200, { configured: true, reachable: false, message: LLM_ERROR_TEXT.unknown_engine, roles: none, engines: [] } satisfies LlmTestResult);
                return;
              }
            }
            const tested = await Promise.all(engines.map(async (engine): Promise<{ info: LlmEngineTest; models: string[] | null }> => {
              const listing = await client.listModels(controller.signal, engine.name);
              const model = engine.name === "default" ? modelForRole(config, "strategist", overrides.strategist) : engine.model;
              return {
                info: {
                  name: engine.name, label: engine.label, model, reachable: listing.ok,
                  message: listing.ok ? null : LLM_ERROR_TEXT[listing.error as LlmErrorCode],
                  state: listing.ok ? (listing.models.includes(model) ? "available" : "unavailable") : "unknown",
                },
                models: listing.ok ? listing.models : null,
              };
            }));
            const roles = { ...none } as Record<LlmRole, LlmRoleTest | null>;
            const mine = tested.find((t) => t.info.name === "default");
            if (mine && defaultEngineOf(config)) {
              for (const role of LLM_ROLES) {
                const model = modelForRole(config, role, overrides[role]);
                roles[role] = { model, state: mine.models ? (mine.models.includes(model) ? "available" : "unavailable") : "unknown" };
              }
            }
            const lead = mine ?? tested.find((t) => t.info.reachable) ?? tested[0]!;
            send(reply, 200, {
              configured: true, reachable: mine ? mine.info.reachable : tested.some((t) => t.info.reachable),
              message: mine ? mine.info.message : (tested.some((t) => t.info.reachable) ? null : lead.info.message),
              roles, engines: tested.map((t) => t.info),
            } satisfies LlmTestResult);
            return;
          }

          const parsed = parseChat(body);
          if (!parsed.ok) { reply(400, { error: parsed.error }); return; }
          // No provider configured: answer from here, so nothing leaves the machine.
          // A slow model can think for minutes, and a browser may drop a response that sends no
          // byte for that long. After HEARTBEAT_MS the headers go out (200, JSON: this path's
          // status is always 200) and a space follows every HEARTBEAT_MS until the answer; JSON
          // parsers ignore leading whitespace. The guard's refusals came before this point.
          //
          // A request that asks for progress (`"progress": true`, sent by the game's own
          // browser code) gets lines instead: one JSON object per line, `{"progress": ...}`
          // for each state change of the client, and the result as the last line, the same
          // JSON as without progress. Its heartbeat is an empty line. A reader that does not
          // ask gets the old body, a single JSON document, and never sees a progress line.
          const wantProgress = (body as { progress?: unknown } | null)?.progress === true;
          let started = false;
          let stop: () => void = () => undefined;
          const begin = (): void => {
            if (started) return;
            started = true;
            res.statusCode = 200;
            res.setHeader("Content-Type", wantProgress ? "application/x-ndjson; charset=utf-8" : "application/json; charset=utf-8");
            res.setHeader("Cache-Control", "no-store");
            res.flushHeaders?.();
          };
          const beat = (): void => {
            if (res.writableEnded || res.destroyed) return;
            begin();
            res.write(wantProgress ? "\n" : " ");
            stop = heartbeatClock.setTimer(HEARTBEAT_MS, beat);
          };
          stop = heartbeatClock.setTimer(HEARTBEAT_MS, beat);
          const onProgress = wantProgress
            ? (progress: LlmProgress): void => {
                if (res.writableEnded || res.destroyed) return;
                begin();
                res.write(`${scrubSecret(JSON.stringify({ progress }), secrets)}\n`);
              }
            : undefined;
          let result: LlmChatResult;
          try { result = client ? await client.chat(parsed.request, controller.signal, onProgress) : llmFailure("not_configured", ""); } catch { result = llmFailure("network", ""); } finally { stop(); }
          if (!started) { send(reply, 200, result); return; }
          if (!res.writableEnded && !res.destroyed) res.end(scrubSecret(JSON.stringify(result), secrets));
        });
      });
    },
  };
}
