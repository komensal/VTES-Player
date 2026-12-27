/** Porto de Santos: gain 1 pool; every Methuselah moves one of their top 3 crypt cards to uncontrolled, the rest to the bottom. */
import { describe, expect, it } from "vitest";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";
import type { GameState } from "../../src/engine/index.ts";

const N = "Porto de Santos";
function table() {
  const s = threeSeatGame();
  s.seats[0]!.hand = [{ id: "ps", name: N }, { id: "ps2", name: N }];
  s.seats[0]!.pool = 10;
  for (const [i, seat] of s.seats.entries()) {
    seat.crypt = ["a", "b", "c", "d"].map((k) => ({ id: `${seat.id}-${k}`, name: `${seat.id} ${k}`, crypt: true, clan: "Brujah", capacity: 4, disciplines: {} } as never));
    seat.uncontrolled = [];
    void i;
  }
  const t = s.frames[0]!;
  if (t.kind === "turn") { t.phase = "master"; t.masterActionsLeft = 2; }
  return { s, e: new VtesEngine(s, testRegistry) };
}
const playId = (e: VtesEngine) => e.decision()!.options.find((o) => o.id.startsWith(`play:${N}`))?.id;
describe(N, () => {
  it("every Methuselah chooses among their top 3; the pick goes uncontrolled, the others to the bottom in order", () => {
    const { s, e } = table();
    const pool = s.seats[0]!.pool;
    runTrace(e, [["Alice", playId(e)!]]);
    for (let i = 0; i < 40 && e.decision()?.window !== "turn.master" || (e.decision()?.options.some((o) => o.id.startsWith("choice:Porto"))); i++) {
      const dp = e.decision()!;
      const picks = dp.options.filter((o) => o.id.startsWith("choice:Porto"));
      if (picks.length) {
        expect(picks.length).toBe(3); // top 3 of 4 only
        expect(picks.some((o) => o.id.endsWith("-d"))).toBe(false);
        runTrace(e, [[dp.seat, picks[1]!.id]]); // pick the second
      } else runTrace(e, [[dp.seat, dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id]]);
    }
    for (const seat of s.seats) {
      expect(seat.uncontrolled.map((u) => u.card.id)).toEqual([`${seat.id}-b`]);
      expect(seat.crypt.map((c) => c.id)).toEqual([`${seat.id}-d`, `${seat.id}-a`, `${seat.id}-c`]);
    }
    expect(s.seats[0]!.pool).toBe(pool + 1);
  });
  it("negative: a Methuselah who has played one cannot play a second (the limit is per Methuselah)", () => {
    const { s, e } = table();
    runTrace(e, [["Alice", playId(e)!]]);
    for (let i = 0; i < 40; i++) {
      const dp = e.decision()!;
      if (dp.window === "turn.master" && dp.seat === "Alice" && !dp.options.some((o) => o.id.startsWith("choice:"))) break;
      const pick = dp.options.find((o) => o.id.startsWith("choice:Porto"));
      runTrace(e, [[dp.seat, (pick ?? dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
    }
    expect(playId(e)).toBeUndefined();
    void (s as GameState);
  });
});
