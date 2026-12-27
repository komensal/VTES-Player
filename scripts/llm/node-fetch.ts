/**
 * THE PROVIDER CLIENT'S DEFAULT TRANSPORT (openspec boty-2-liga, D7).
 *
 * Node's built-in `fetch` (undici) gives up on a response whose headers do not
 * arrive within 300 s. A reasoning model can think longer than that, so the
 * client took the give-up for a dropped connection and asked again, burning its
 * whole deadline and the owner's request quota. This is a small `fetch` on
 * `node:http` / `node:https` that has NO timeout of its own: only the caller's
 * signal ends a request, and the client's deadline fires that signal.
 *
 *  - It never follows a redirect: a 3xx is returned as it is, and the client
 *    makes it the "redirect" failure.
 *  - TLS verification is Node's default; nothing is switched off.
 *  - An error carries no message of its own: a socket error can name the host,
 *    and the client discards error text anyway.
 *  - The body is a stream the client reads with its own size cap; cancelling it
 *    closes the socket.
 *
 * Only what the client uses is implemented (`status`, `headers`, `body`, `ok`,
 * `type`, `text()`).
 */

import http from "node:http";
import https from "node:https";

function abortError(): Error {
  const error = new Error("aborted");
  error.name = "AbortError";
  return error;
}

/** A status that must not carry a body in a `Response`. */
const NO_BODY = new Set([101, 204, 205, 304]);

export const nodeFetch: typeof fetch = (input, init) => new Promise<Response>((resolve, reject) => {
  const signal = init?.signal ?? undefined;
  if (signal?.aborted) { reject(abortError()); return; }
  let url: URL;
  try { url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : (input as Request).url); } catch { reject(new Error("network")); return; }
  const transport = url.protocol === "https:" ? https : url.protocol === "http:" ? http : null;
  if (!transport) { reject(new Error("network")); return; }

  const headers: Record<string, string> = {};
  new Headers(init?.headers).forEach((value, key) => { headers[key] = value; });
  const body = typeof init?.body === "string" ? init.body : undefined;
  if (body !== undefined) headers["content-length"] = String(Buffer.byteLength(body));

  let settled = false;
  const onAbort = (): void => { request.destroy(); if (!settled) { settled = true; reject(abortError()); } };
  const request = transport.request(url, { method: init?.method ?? "GET", headers, agent: false }, (res) => {
    if (settled) { res.destroy(); return; }
    settled = true;
    const out = new Headers();
    for (const [key, value] of Object.entries(res.headers)) {
      if (value === undefined) continue;
      try { out.append(key, Array.isArray(value) ? value.join(", ") : value); } catch { /* a header Headers refuses is dropped */ }
    }
    const status = res.statusCode ?? 0;
    let stream: ReadableStream<Uint8Array> | null = null;
    if (!NO_BODY.has(status)) {
      stream = new ReadableStream<Uint8Array>({
        start(controller) {
          res.on("data", (chunk: Buffer) => { controller.enqueue(new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.length)); if (controller.desiredSize !== null && controller.desiredSize <= 0) res.pause(); });
          res.on("end", () => { signal?.removeEventListener("abort", onAbort); try { controller.close(); } catch { /* already closed */ } });
          res.on("error", () => { try { controller.error(new Error("network")); } catch { /* already closed */ } });
          res.on("aborted", () => { try { controller.error(new Error("network")); } catch { /* already closed */ } });
        },
        pull() { res.resume(); },
        cancel() { signal?.removeEventListener("abort", onAbort); res.destroy(); },
      });
    } else { res.resume(); }
    // An abort while the body is read must end the stream with an error.
    if (signal) {
      signal.removeEventListener("abort", onAbort);
      signal.addEventListener("abort", () => res.destroy(), { once: true });
    }
    try { resolve(new Response(stream, { status, headers: out })); } catch { res.destroy(); reject(new Error("network")); }
  });
  request.on("error", () => { if (!settled) { settled = true; signal?.removeEventListener("abort", onAbort); reject(signal?.aborted ? abortError() : new Error("network")); } });
  signal?.addEventListener("abort", onAbort, { once: true });
  if (body !== undefined) request.write(body);
  request.end();
});
