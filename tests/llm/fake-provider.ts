/** A fake OpenAI-compatible provider on 127.0.0.1, started and stopped by the test. */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

export interface Seen { method: string; path: string; headers: IncomingMessage["headers"]; body: string }

export class FakeProvider {
  server: Server;
  seen: Seen[] = [];
  port = 0;
  /** Answers every request; replace it per test. */
  handler: (seen: Seen, res: ServerResponse) => void = (_s, res) => { res.statusCode = 404; res.end("{}"); };

  constructor() {
    this.server = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (c: Buffer) => chunks.push(c));
      req.on("end", () => {
        const seen: Seen = { method: req.method ?? "", path: req.url ?? "", headers: req.headers, body: Buffer.concat(chunks).toString("utf8") };
        this.seen.push(seen);
        this.handler(seen, res);
      });
    });
  }

  async start(): Promise<this> {
    await new Promise<void>((resolve) => this.server.listen(0, "127.0.0.1", resolve));
    this.port = (this.server.address() as AddressInfo).port;
    return this;
  }

  get baseUrl(): string { return `http://127.0.0.1:${this.port}/v1`; }

  async stop(): Promise<void> {
    this.server.closeAllConnections();
    await new Promise<void>((resolve) => this.server.close(() => resolve()));
  }
}

export const json = (res: ServerResponse, status: number, data: unknown, headers: Record<string, string> = {}): void => {
  res.writeHead(status, { "Content-Type": "application/json", ...headers });
  res.end(JSON.stringify(data));
};

export const chatAnswer = (content: string) => ({ choices: [{ message: { content }, finish_reason: "stop" }], usage: { prompt_tokens: 7, completion_tokens: 3 } });
