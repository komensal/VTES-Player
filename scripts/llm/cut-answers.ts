/**
 * CUT-OFF ANSWERS (openspec boty-2-liga, D7): what a model was doing when it
 * never reached an answer.
 *
 * A model can reason until the token limit, or until the try's time is up. The
 * client asks again; with `VTES_LLM_CUT_DIR` set it also keeps what had arrived,
 * one file per cut, so the owner can see whether the model went in circles.
 *
 * The files hold a bot's own view and a model's text, so the folder must be one
 * git ignores (`logs/` is). The key is never in them: only the request body and
 * the answer's body are written, never a header, and the key is scrubbed from
 * both in case a provider echoed it. With several engines every engine's key is scrubbed.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { scrubSecret } from "./env.ts";

export interface CutAnswer {
  model: string;
  /** "truncated": the token limit; "timeout": the try's time. */
  reason: "truncated" | "timeout";
  /** Which cut of this question it is, from 1. */
  cut: number;
  latencyMs: number;
  /** The request as sent, so the question can be asked again. */
  request: string;
  /** Everything that arrived before the cut; may be empty. */
  text: string;
}

export type CutRecorder = (answer: CutAnswer) => void;

/** Write each cut answer to its own file in `dir`. A disk error never fails a request. */
export function cutFileRecorder(dir: string, secret: string | null | readonly string[]): CutRecorder {
  let n = 0;
  return (a) => {
    try {
      mkdirSync(dir, { recursive: true });
      const stamp = new Date().toISOString().replace(/[:.]/g, "-");
      const name = `${stamp}-${process.pid}-${++n}-${a.model.replace(/[^\w.-]+/g, "_")}-${a.reason}.txt`;
      const { request, text, ...head } = a;
      writeFileSync(join(dir, name), scrubSecret(`${JSON.stringify(head)}\n${request}\n\n${text}`, secret), "utf8");
    } catch { /* the record is a help, never a reason to lose the move */ }
  };
}

/**
 * Join a streamed answer (server-sent events) into the envelope an unstreamed
 * one has, so both are read by the same code. Comment lines and broken pieces
 * are skipped: an answer with too little left in it fails as malformed later.
 */
export function joinStream(text: string): Record<string, unknown> {
  let content: string | null = null;
  let finish: unknown = null;
  let usage: unknown;
  for (const line of text.split("\n")) {
    if (!line.startsWith("data:")) continue;
    let piece: { choices?: Array<{ delta?: { content?: unknown }; finish_reason?: unknown }>; usage?: unknown };
    try { piece = JSON.parse(line.slice(5)); } catch { continue; } // "[DONE]", or a line cut short
    const choice = piece?.choices?.[0];
    if (typeof choice?.delta?.content === "string") content = (content ?? "") + choice.delta.content;
    if (choice?.finish_reason) finish = choice.finish_reason;
    if (piece?.usage) usage = piece.usage;
  }
  return { choices: [{ message: { content }, finish_reason: finish }], usage };
}

/** Whether a response body is a stream of events rather than one JSON document. */
export const isStream = (text: string): boolean => /^\s*(data:|:)/.test(text);
