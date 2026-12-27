/**
 * THE BROWSER HOST OF THE PLANNER (openspec siec-wartosci, D7 step 7, task 6.6).
 *
 * Talks to `planner-worker.ts` through a worker handed in by the caller (`new Worker(...)` lives in the
 * page code, where the bundler can see it). One plan at a time per request id; a request whose signal
 * fires is rejected with an AbortError at once and the worker is told to skip it if it has not begun.
 */

import type { PlanRequest, PlanResponse, PlannerHost } from "./planner-strategist.ts";
import type { WorkerIn, WorkerOut } from "./planner-worker.ts";

/** The part of `Worker` this host uses (a test hands in a stand-in). */
export interface WorkerLike {
  postMessage(message: WorkerIn): void;
  addEventListener(type: "message", listener: (e: MessageEvent<WorkerOut>) => void): void;
  addEventListener(type: "error", listener: (e: ErrorEvent) => void): void;
  terminate(): void;
}

export class WorkerPlannerHost implements PlannerHost {
  private worker: WorkerLike | null = null;
  private nextId = 1;
  private readonly waiting = new Map<number, (r: PlanResponse) => void>();
  private loaded: Promise<void> | null = null;
  private loadSettled: { resolve: () => void; reject: (e: Error) => void } | null = null;

  constructor(
    private readonly makeWorker: () => WorkerLike,
    private readonly model: unknown,
  ) {}

  private start(): WorkerLike {
    if (this.worker) return this.worker;
    const w = this.makeWorker();
    this.worker = w;
    w.addEventListener("message", (e) => {
      const m = e.data;
      if (m.type === "loaded") this.loadSettled?.resolve();
      else if (m.type === "load-failed") this.loadSettled?.reject(new Error(m.reason));
      else if (m.type === "plan") {
        const done = this.waiting.get(m.id);
        this.waiting.delete(m.id);
        done?.(m.result);
      }
    });
    w.addEventListener("error", (e) => {
      const reason = e.message || "the planner worker failed";
      this.loadSettled?.reject(new Error(reason));
      for (const [id, done] of this.waiting) {
        this.waiting.delete(id);
        done({ ok: false, reason, failures: 0, work: 0 });
      }
      this.worker = null;
      this.loaded = null;
    });
    this.loaded = new Promise<void>((resolve, reject) => {
      this.loadSettled = { resolve, reject };
    });
    w.postMessage({ type: "load", model: this.model });
    return w;
  }

  async plan(request: PlanRequest, signal: AbortSignal): Promise<PlanResponse> {
    if (signal.aborted) throw new DOMException("Aborted", "AbortError");
    const w = this.start();
    try {
      await this.loaded;
    } catch (e) {
      return { ok: false, reason: e instanceof Error ? e.message : "the model could not be loaded", failures: 0, work: 0 };
    }
    const id = this.nextId++;
    return new Promise<PlanResponse>((resolve, reject) => {
      const onAbort = (): void => {
        this.waiting.delete(id);
        w.postMessage({ type: "cancel", id });
        reject(new DOMException("Aborted", "AbortError"));
      };
      signal.addEventListener("abort", onAbort, { once: true });
      this.waiting.set(id, (r) => {
        signal.removeEventListener("abort", onAbort);
        resolve(r);
      });
      w.postMessage({ type: "plan", id, request });
    });
  }

  /** Stop the worker (the page is going away, or the model changed). */
  dispose(): void {
    this.worker?.terminate();
    this.worker = null;
    this.loaded = null;
  }
}
