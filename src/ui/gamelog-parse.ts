/**
 * Read a game log back (the inverse of `GameLog`, src/ui/gamelog.ts).
 *
 * A log is one game: a header, the SETUP, and the decisions in the order they
 * were made. An undo writes a `~~ rewound to decision N ~~` marker and the
 * decisions that follow continue from N, so the decisions the log really
 * stands for are what is left after every marker has cut the list back to N.
 *
 * A log written before the `bots` line existed is read as having `unknown`
 * kinds, never rejected (docs/ai-blunder-detection-design.md §6).
 */

import type { CommandLogEntry } from "../engine/state.ts";
import type { GameSetup } from "./decks.ts";

export interface ParsedLog {
  setup: GameSetup;
  /** The decisions the game stands for, markers applied. `seq` is the
   *  decision's index (the log does not carry the engine's own counter). */
  commands: CommandLogEntry[];
  /** `seat -> kind` from the header (`human`, a bot kind), or null for a log
   *  that has no such line. */
  bots: Record<string, string> | null;
  /** How many times the game was rewound, and to where. */
  rewinds: number[];
  /** The log ends with a GAME OVER block. */
  finished: boolean;
  /** Things that look wrong in the file, said rather than hidden. */
  warnings: string[];
}

/** Read one game log. Throws only when there is no SETUP line to replay. */
export function parseGameLog(text: string): ParsedLog {
  const lines = text.split(/\r?\n/);
  let setup: GameSetup | null = null;
  let bots: Record<string, string> | null = null;
  let commands: CommandLogEntry[] = [];
  const rewinds: number[] = [];
  const warnings: string[] = [];
  let finished = false;
  let pendingSeat: { index: number; seat: string } | null = null;

  for (const line of lines) {
    if (setup === null && line.startsWith("bots      ")) {
      bots = {};
      for (const part of line.slice("bots      ".length).split(", ")) {
        const eq = part.indexOf("=");
        if (eq > 0) bots[part.slice(0, eq)] = part.slice(eq + 1);
      }
      continue;
    }
    if (setup === null && line.startsWith("SETUP ")) {
      setup = JSON.parse(line.slice("SETUP ".length)) as GameSetup;
      continue;
    }
    if (setup === null) continue;

    // A comment (a strategist's plan as JSON, task 7.10): not part of the game.
    if (/^\s*;/.test(line)) continue;

    const rewound = /^\s*~~ rewound to decision (\d+) ~~\s*$/.exec(line);
    if (rewound) {
      const to = Number(rewound[1]);
      rewinds.push(to);
      commands = commands.slice(0, to);
      pendingSeat = null;
      finished = false;
      continue;
    }
    const decision = /^#\s*(\d+)\s{2}(.+)$/.exec(line);
    if (decision) {
      pendingSeat = { index: Number(decision[1]), seat: decision[2]! };
      continue;
    }
    if (pendingSeat !== null && /^\s+> /.test(line)) {
      const option = line.replace(/^\s+> /, "");
      if (pendingSeat.index !== commands.length) {
        warnings.push(`decision #${pendingSeat.index} follows ${commands.length} decisions: the log has a gap or a repeat`);
      }
      commands.push({ seq: pendingSeat.index, seat: pendingSeat.seat, option });
      pendingSeat = null;
      continue;
    }
    if (line.startsWith("GAME OVER")) finished = true;
  }

  if (setup === null) throw new Error("that file has no SETUP line, so it cannot be replayed");
  return { setup, commands, bots, rewinds, finished, warnings };
}
