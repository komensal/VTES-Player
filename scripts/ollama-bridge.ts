/** Dev-only bridge. The upstream is fixed to the local Ollama service. */
import type { Plugin } from "vite";
import { DECISION_SYSTEM_PROMPT } from "../src/ai/llm-prompt.ts";
import { guardedJson } from "./local-guard.ts";

const SYSTEM_PROMPT = DECISION_SYSTEM_PROMPT;

export function ollamaBridge(): Plugin {
  return {
    name: "vtes-local-ollama",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = (req.url ?? "").split("?", 1)[0];
        if (path !== "/__vtes_ollama/decide" && path !== "/__vtes_ollama/status") return next();
        // Never expose a GPU service to the LAN or a website via DNS rebinding:
        // the shared guard (scripts/local-guard.ts) refuses before anything is read.
        guardedJson(req, res, { what: "Ollama", maxBytes: 512 * 1024 }, async (parsed, reply) => {
          const body = parsed as { model?: unknown; prompt?: unknown; optionIds?: unknown; attempt?: unknown };
          if (typeof body?.model !== "string" || !/^[a-zA-Z0-9_.:/-]{1,120}$/.test(body.model)) { reply(400, { error: "Invalid Ollama model name." }); return; }
          if (path === "/__vtes_ollama/decide" && (typeof body.prompt !== "string" || body.prompt.length > 2_000_000)) { reply(400, { error: "Invalid decision prompt." }); return; }
          const ids = body.optionIds;
          if (ids !== undefined && (!Array.isArray(ids) || ids.length < 1 || ids.length > 2048 || ids.some((id) => typeof id !== "string" || id.length < 1 || id.length > 512))) {
            reply(400, { error: "Invalid option IDs." }); return;
          }
          const attempt = typeof body.attempt === "number" && Number.isInteger(body.attempt) ? Math.max(0, Math.min(2, body.attempt)) : 0;
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 90_000);
          res.on("close", () => controller.abort());
          try {
            if (path === "/__vtes_ollama/status") {
              const upstream = await fetch("http://127.0.0.1:11434/api/tags", { signal: controller.signal });
              if (!upstream.ok) throw new Error(`Ollama returned HTTP ${upstream.status}`);
              const data = await upstream.json() as { models?: Array<{ name?: string }> };
              const models = (data.models ?? []).map((m) => m.name).filter((n): n is string => typeof n === "string");
              const requested = body.model.includes(":") ? body.model : `${body.model}:latest`;
              reply(200, { available: models.includes(requested), models });
            } else {
              const upstream = await fetch("http://127.0.0.1:11434/api/chat", {
                method: "POST", headers: { "Content-Type": "application/json" }, signal: controller.signal,
                body: JSON.stringify({
                  model: body.model, stream: false, think: false,
                  format: Array.isArray(ids) ? { type: "object", properties: { id: { type: "string", enum: ids } }, required: ["id"], additionalProperties: false } : "json",
                  options: { temperature: attempt ? 0.2 : 0, num_predict: 128 * (2 ** attempt), num_ctx: 9500 },
                  messages: [{ role: "system", content: SYSTEM_PROMPT }, { role: "user", content: body.prompt }],
                }),
              });
              if (!upstream.ok) throw new Error(`Ollama returned HTTP ${upstream.status}. Is the selected model installed?`);
              const data = await upstream.json() as { message?: { content?: string }; done_reason?: string; prompt_eval_count?: number };
              let answer: { id?: unknown } | null;
              try { answer = JSON.parse(data.message?.content ?? "") as { id?: unknown } | null; }
              catch {
                const reason = data.done_reason === "length" ? " (output reached the token limit)" : "";
                reply(502, { error: `Ollama returned invalid JSON${reason}.`, retryable: true }); return;
              }
              if (!answer || typeof answer.id !== "string" || answer.id.length > 512 || (Array.isArray(ids) && !ids.includes(answer.id))) {
                reply(502, { error: "Ollama returned a missing or illegal option ID.", retryable: true }); return;
              }
              // Optional Ollama telemetry; it is not proof the whole input fit,
              // since some model/server versions may truncate it first.
              const count = data.prompt_eval_count;
              reply(200, { id: answer.id, ...(Number.isSafeInteger(count) && (count ?? -1) >= 0 ? { promptTokens: count } : {}) });
            }
          } catch (error) {
            reply(503, { error: `Local Ollama unavailable: ${error instanceof Error ? error.message : String(error)}` });
          } finally { clearTimeout(timer); }
        });
      });
    },
  };
}
