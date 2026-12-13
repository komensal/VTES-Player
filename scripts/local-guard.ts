/**
 * THE ONE GUARD FOR EVERY LOCAL ENDPOINT (openspec boty-2-liga, D7).
 *
 * The dev server listens on every network interface (`host: "0.0.0.0"` in
 * vite.config.ts), so an endpoint that can spend the owner's GPU or API key
 * must refuse anyone but the game page open on this machine. Each check below
 * was inline in the Ollama bridge; the LLM bridge and the playbook save
 * endpoint need the same five, so they live here once.
 *
 *  1. the connection comes from a loopback address;
 *  2. its `Origin` is a localhost page whose host matches the request's
 *     `Host` (a page on another site, or DNS rebinding, fails here);
 *  3. the method is POST;
 *  4. the body is JSON;
 *  5. the body is within a size limit, checked while it is read.
 *
 * Refusals are 403 (1-3), 415 (4) and 413 (5), each with a short fixed message
 * of ours. Nothing is forwarded anywhere before every check has passed.
 */

import type { IncomingHttpHeaders, IncomingMessage, ServerResponse } from "node:http";

export interface GuardOptions {
  /** Names the endpoint in messages: "Ollama", "The LLM bridge". */
  what: string;
  /** Largest request body accepted, in bytes. */
  maxBytes: number;
}

/** The parts of a request the checks read, so a test can hand in a plain object. */
export interface GuardedRequest {
  method?: string | undefined;
  headers: IncomingHttpHeaders;
  socket: { remoteAddress?: string | undefined };
}

export interface GuardRefusal { status: number; error: string }

export function isLoopbackAddress(remote: string | undefined): boolean {
  return remote === "127.0.0.1" || remote === "::1" || remote === "::ffff:127.0.0.1";
}

/** Is `Origin` a localhost page served from the same host the request addressed? */
export function isLocalPageOrigin(originHeader: string | undefined, hostHeader: string | undefined): boolean {
  try {
    const origin = new URL(originHeader ?? "");
    return origin.host === (hostHeader ?? "")
      && (origin.hostname === "localhost" || origin.hostname === "127.0.0.1" || origin.hostname === "[::1]")
      && (origin.protocol === "http:" || origin.protocol === "https:");
  } catch {
    return false; // no Origin: not a same-origin browser request
  }
}

/** Why a request must be refused before its body is read, or null. */
export function localRequestProblem(req: GuardedRequest, options: GuardOptions): GuardRefusal | null {
  if (req.method !== "POST" || !isLoopbackAddress(req.socket.remoteAddress) || !isLocalPageOrigin(req.headers.origin, req.headers.host)) {
    return { status: 403, error: `${options.what} is available only from the local game page.` };
  }
  if (!(req.headers["content-type"] ?? "").toLowerCase().startsWith("application/json")) {
    return { status: 415, error: "Expected JSON." };
  }
  return null;
}

export type Reply = (status: number, data: unknown) => void;

/** A JSON reply that is never cached, and that does nothing once the response is over. */
export function jsonReply(res: ServerResponse): Reply {
  return (status, data) => {
    if (res.writableEnded || res.destroyed) return;
    res.statusCode = status;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.end(JSON.stringify(data));
  };
}

/**
 * Run `handler` with the parsed JSON body of a request that passed every
 * check. A refusal is answered here and the handler is never called.
 */
export function guardedJson(
  req: IncomingMessage, res: ServerResponse, options: GuardOptions,
  handler: (body: unknown, reply: Reply) => void | Promise<void>,
): void {
  const reply = jsonReply(res);
  const problem = localRequestProblem(req, options);
  if (problem) { reply(problem.status, { error: problem.error }); return; }
  let size = 0, tooLarge = false;
  const chunks: Buffer[] = [];
  req.on("data", (chunk: Buffer) => {
    size += chunk.length;
    if (size > options.maxBytes) {
      if (!tooLarge) reply(413, { error: `${options.what} request is too large.` });
      tooLarge = true;
      chunks.length = 0; // keep draining, keep nothing
      return;
    }
    if (!tooLarge) chunks.push(chunk);
  });
  req.on("end", () => {
    if (tooLarge) return;
    let body: unknown;
    try { body = JSON.parse(Buffer.concat(chunks).toString("utf8")); }
    catch { reply(400, { error: "Invalid JSON." }); return; }
    // A failure inside a handler must not leak its message, which may name a header or a key.
    void Promise.resolve().then(() => handler(body, reply)).catch(() => reply(500, { error: `${options.what} failed.` }));
  });
}
