/**
 * LINES A BOT WANTS IN THE GAME LOG (openspec boty-2-liga, tasks 7.10, 7.11).
 *
 * A bot cannot reach the log: only the transport can (docs/game-log-design.md).
 * So a bot queues entries and the transport drains them after each decision,
 * the way it drains the safety layer's notices.
 *
 *  - `say`     the bot's own line, shown on the table and written to the log
 *              (a strategist's reason for its plan);
 *  - `notice`  something went wrong and a fallback played (shown and logged);
 *  - `comment` written to the log file only, as a comment line the replay
 *              parser ignores (the plan's JSON).
 */

export interface BotLogEntry {
  kind: "say" | "notice" | "comment";
  text: string;
}

/** The queued entries of any agent, or none for an agent that queues none. */
export function drainBotLog(agent: unknown): BotLogEntry[] {
  const drain = (agent as { drainBotLog?: () => BotLogEntry[] } | null)?.drainBotLog;
  return typeof drain === "function" ? drain.call(agent) : [];
}

/** Does this agent queue log entries of its own (so the transport's generic fallback line is not needed)? */
export function hasBotLog(agent: unknown): boolean {
  return typeof (agent as { drainBotLog?: unknown } | null)?.drainBotLog === "function";
}
