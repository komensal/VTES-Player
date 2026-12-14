/**
 * The Node side of `LlmTransport`: agents in a command-line run call the
 * provider client directly, with no bridge, and the same `.env.local`
 * (scripts/llm/env.ts) the dev server reads.
 */

import { llmFailure, type LlmTransport } from "../../src/ai/llm-types.ts";
import { LlmClient, type LlmClientOptions } from "./client.ts";
import { loadLlmConfig, type LlmConfigResult } from "./env.ts";

/** A transport over one client. */
export function clientTransport(client: LlmClient): LlmTransport {
  return (request, signal, onProgress) => client.chat(request, signal, onProgress);
}

export interface NodeLlm {
  transport: LlmTransport;
  /** Null when no provider is configured; the transport then fails every request without a call. */
  client: LlmClient | null;
  /** What was read: the configuration, or the problems with it. Holds the key; never print it. */
  loaded: LlmConfigResult;
}

/** Read `.env.local` from `cwd` and build the transport a CLI hands its agents. */
export function nodeLlm(cwd: string = process.cwd(), options: Omit<LlmClientOptions, "config"> = {}): NodeLlm {
  const loaded = loadLlmConfig(cwd);
  if (!loaded.config) return { transport: async (request) => llmFailure("not_configured", request.model ?? ""), client: null, loaded };
  const client = new LlmClient({ ...options, config: loaded.config });
  return { transport: clientTransport(client), client, loaded };
}
