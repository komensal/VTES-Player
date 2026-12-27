/**
 * The lab's model trial, in a worker (openspec boty-2-liga, task 4.9).
 *
 * A worker has no page storage, so the page hands in the stored results and
 * every save goes back to the page as a message; the core never learns the
 * difference (`TrialStorage`). All games of the run use ONE transport, and the
 * pacing per model and per key lives in the bridge behind it, so it holds
 * across the games that run at once.
 */

import { browserLlmTransport } from "../ai/llm-browser-transport.ts";
import { runTrial, type TrialConfig, type TrialEvent } from "./model-trial.ts";

export type TrialWorkerIn =
  | { type: "run"; config: TrialConfig; stored: string | null }
  | { type: "cancel" };

export type TrialWorkerOut =
  | { type: "save"; text: string }
  | { type: "event"; event: TrialEvent }
  | { type: "done"; cancelled: boolean }
  | { type: "error"; error: string };

let controller: AbortController | null = null;

self.onmessage = (event: MessageEvent<TrialWorkerIn>) => {
  const message = event.data;
  if (message.type === "cancel") { controller?.abort(); return; }
  if (controller) return; // one run per worker
  controller = new AbortController();
  const post = (out: TrialWorkerOut): void => self.postMessage(out);
  const transport = browserLlmTransport();
  void (async () => {
    try {
      const result = await runTrial(message.config, {
        transport: () => transport,
        storage: { load: () => message.stored, save: (text) => post({ type: "save", text }) },
        signal: controller!.signal,
        onEvent: (e) => post({ type: "event", event: e }),
      });
      post({ type: "done", cancelled: result.cancelled });
    } catch (error) {
      post({ type: "error", error: error instanceof Error ? error.message : String(error) });
    }
  })();
};
