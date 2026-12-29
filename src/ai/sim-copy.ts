/**
 * A PRIVATE COPY OF A GAME STATE FOR A SIMULATION (docs/deep-search-design.md §3).
 *
 * Value search copies the masked state once per candidate move, and the copy was
 * 47% of a decision's time (stage A profile, 2026-12-28): `structuredClone` of the
 * whole state, the game's full event and command logs included.
 *
 * Two facts make it cheaper and still private:
 *  - The state is JSON by design (principle 2: saved games are JSON and load into
 *    the engine), so a JSON round trip is a faithful copy, and it is faster than
 *    `structuredClone` here.
 *  - The logs are append-only: a simulation pushes new events and commands but
 *    never changes an old one in place. So each copy gets its OWN arrays holding
 *    the SAME old entries — a simulation's pushes stay in its copy, and the shared
 *    entries are never written.
 *
 * Everything else — seats, minions, frames, cards — is deep-copied, so nothing a
 * simulation does can reach the live game or the masked projection it came from.
 */

import type { GameState } from "../engine/state.ts";

export function simCopy(state: GameState): GameState {
  // Empty logs in the logs' OWN places (a spread keeps an overridden key where it
  // was), so the copy keeps the state's key order and serialises byte for byte
  // the same as a full clone would.
  const copy = JSON.parse(JSON.stringify({ ...state, eventLog: [], commandLog: [] })) as GameState;
  copy.eventLog = state.eventLog.slice();
  copy.commandLog = state.commandLog.slice();
  return copy;
}
