/**
 * GOOGLE'S DECISIONS API (`POST {base}/decisions`, models gemini-decision-*).
 *
 * Not chat: a request is one shared `input` and a map of questions, and a
 * `choice` question is answered with one of its `criteria` keys, never text.
 * Google's OpenAI-compatible endpoint has no such route (checked 2026-12-21),
 * so this is the translation from our `LlmChatRequest`:
 *
 *  - every property of the answer schema that is a string `enum` becomes one
 *    `choice` question over those values; a schema with anything else in it
 *    cannot be asked here at all;
 *  - the prompt is the shared input, the system prompt the instructions;
 *  - an option id is its own key; when an id breaks the API's key rules, all
 *    keys of that question are short aliases and the id is the description;
 *  - more than 255 options are asked in two rounds (`splitOptions`): one
 *    request with a question per group, then one over the winners.
 *
 * Pure: no network. The client sends, paces and retries.
 */

import type { LlmChatRequest, LlmSchema } from "../../src/ai/llm-types.ts";

export const MAX_DECISION_OPTIONS = 255;

/** The values of each question of a schema, by property; null when the schema is not only string enums. */
export function enumQuestions(schema: LlmSchema): Array<{ name: string; values: string[] }> | null {
  const properties = schema.schema["properties"] as Record<string, { enum?: unknown }> | undefined;
  if (!properties || typeof properties !== "object") return null;
  const out: Array<{ name: string; values: string[] }> = [];
  for (const [name, property] of Object.entries(properties)) {
    const values = property?.enum;
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(name) || !Array.isArray(values) || values.length === 0 || !values.every((v) => typeof v === "string")) return null;
    out.push({ name, values: [...new Set(values as string[])] });
  }
  return out.length > 0 ? out : null;
}

/** Evenly sized groups of at most 255, so none is left with a single option. */
export function splitOptions(values: string[], max = MAX_DECISION_OPTIONS): string[][] {
  const groups = Math.ceil(values.length / max);
  return Array.from({ length: groups }, (_, i) => values.slice(Math.floor((i * values.length) / groups), Math.floor(((i + 1) * values.length) / groups)));
}

/** A schema asking one enum question per entry. */
export function enumSchema(name: string, questions: Array<{ name: string; values: string[] }>): LlmSchema {
  return {
    name,
    schema: {
      type: "object", additionalProperties: false, required: questions.map((q) => q.name),
      properties: Object.fromEntries(questions.map((q) => [q.name, { type: "string", enum: q.values }])),
    },
  };
}

/** The API's rules for an option key: 1-128 characters, at most 512 bytes, no outer spaces, no control characters. */
function isKey(id: string): boolean {
  return id.length >= 1 && id.length <= 128 && new TextEncoder().encode(id).length <= 512 && id === id.trim() && !/[\u0000-\u001f\u007f]/.test(id);
}

/** Key → option id, in the order the options were offered. */
function keysOf(values: string[]): Array<[string, string]> {
  const plain = values.every(isKey);
  return values.map((id, i) => [plain ? id : `opt${String(i + 1).padStart(3, "0")}`, id]);
}

export function decisionsBody(model: string, request: LlmChatRequest, reference?: string): Record<string, unknown> {
  const instructions = [request.system, "Choose the one best option."].filter((s): s is string => !!s).join("\n\n");
  const questions = Object.fromEntries((enumQuestions(request.schema) ?? []).map((q) => [q.name, {
    type: "choice",
    instructions,
    // `fromEntries` defines own properties, so no option id can touch the prototype.
    criteria: Object.fromEntries(keysOf(q.values).map(([key, id]) => {
      const label = request.labels && Object.hasOwn(request.labels, id) ? request.labels[id]! : "";
      return [key, key === id ? label : label ? `${id}: ${label}` : id];
    })),
  }]));
  const input = reference ? `RULES REFERENCE (the official rulebook):\n${reference}\n\nTHE DECISION:\n${request.prompt}` : request.prompt;
  return { model, input, questions };
}

type Tokens = { promptTokens?: number; completionTokens?: number };

/** The chosen option ids by question, or `malformed`; never anything else from the response. */
export function readDecisions(text: string, request: LlmChatRequest): { kind: "ok"; value: unknown; tokens: Tokens } | { kind: "malformed"; tokens: Tokens } {
  let envelope: { answers?: Record<string, { type?: unknown; choice?: unknown }>; usage?: { total_input_tokens?: unknown; total_output_tokens?: unknown } };
  try { envelope = JSON.parse(text) ?? {}; } catch { return { kind: "malformed", tokens: {} }; }
  const count = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n >= 0;
  const tokens: Tokens = {
    ...(count(envelope.usage?.total_input_tokens) ? { promptTokens: envelope.usage.total_input_tokens } : {}),
    ...(count(envelope.usage?.total_output_tokens) ? { completionTokens: envelope.usage.total_output_tokens } : {}),
  };
  const value: Record<string, string> = {};
  for (const q of enumQuestions(request.schema) ?? []) {
    const choice = envelope.answers?.[q.name]?.choice;
    const id = keysOf(q.values).find(([key]) => key === choice)?.[1];
    if (id === undefined) return { kind: "malformed", tokens };
    value[q.name] = id;
  }
  return { kind: "ok", value, tokens };
}
