/**
 * Verification wave 146 — the eight "A–I" hunting grounds (3.15, 3.49, 3.108,
 * 3.136, 3.288, 3.426, 3.724, 3.996). Printed clauses pinned per card:
 * clan icon = requirement (p. 10), unique location, own unlock phase only,
 * ready vampire only, a vampire full to capacity cannot gain, one ground per
 * vampire per turn, blood comes from the bank (gain, no pool change).
 */
import { describe, expect, it } from "vitest";
import type { GameState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const GROUNDS: Array<[number, string, string]> = [
  [100015, "Academic Hunting Ground", "Tremere"],
  [100049, "Amusement Park Hunting Ground", "Brujah antitribu"],
  [100108, "Asylum Hunting Ground", "Malkavian"],
  [100136, "Base Hunting Ground", "Osebo"],
  [100288, "Campground Hunting Ground", "Gangrel antitribu"],
  [100426, "Corporate Hunting Ground", "Ventrue antitribu"],
  [100724, "Fetish Club Hunting Ground", "Toreador antitribu"],
  [100996, "Institution Hunting Ground", "Malkavian antitribu"],
];

function hg(id: string, name: string): PermanentInPlay {
  return { card: { id, name }, locked: false, usedThisPhase: false, statics: {}, tags: ["location", "huntingGround"] };
}
function toPhase(state: GameState, seat: string, p: "unlock" | "master"): void {
  const tf = state.frames[0]!;
  if (tf.kind !== "turn") throw new Error("no turn frame");
  tf.seat = seat;
  tf.phase = p;
  if (p === "unlock") {
    tf.unlockDone = false;
    tf.unlockAbilitiesDone = false;
  } else tf.masterActionsLeft = 1;
}
const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];

describe("A–I hunting grounds (wave 146)", () => {
  for (const [, name, clan] of GROUNDS) {
    describe(name, () => {
      it("is playable only with a ready vampire of its clan (p. 10), then enters play", () => {
        const wrong = threeSeatGame();
        toPhase(wrong, "Alice", "master");
        wrong.seats[0]!.minions[0]!.clan = "Nosferatu";
        wrong.seats[0]!.hand.push({ id: "hgc", name });
        expect(ids(new VtesEngine(wrong, testRegistry)).some((i) => i.startsWith(`play:${name}:`))).toBe(false);

        const state = threeSeatGame();
        toPhase(state, "Alice", "master");
        state.seats[0]!.minions[0]!.clan = clan;
        state.seats[0]!.hand.push({ id: "hgc", name });
        const engine = new VtesEngine(state, testRegistry);
        const play = ids(engine).find((i) => i.startsWith(`play:${name}:`));
        expect(play).toBeDefined();
        runTrace(engine, [["Alice", play!], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
        expect(state.seats[0]!.permanents.some((p) => p.card.id === "hgc")).toBe(true);
      });

      it("is unique: a second copy cannot be played while one is in play", () => {
        const state = threeSeatGame();
        toPhase(state, "Alice", "master");
        state.seats[0]!.minions[0]!.clan = clan;
        state.seats[0]!.permanents.push(hg("hg1", name));
        state.seats[0]!.hand.push({ id: "hgc2", name });
        expect(ids(new VtesEngine(state, testRegistry)).some((i) => i.startsWith(`play:${name}:`))).toBe(false);
      });

      it("a ready vampire gains exactly 1 blood in the owner's unlock phase; pool untouched", () => {
        const state = threeSeatGame();
        toPhase(state, "Alice", "unlock");
        state.seats[0]!.minions[0]!.blood = 2;
        const pool = state.seats[0]!.pool;
        state.seats[0]!.permanents.push(hg("hg1", name));
        const engine = new VtesEngine(state, testRegistry);
        runTrace(engine, [["Alice", `ability:${name}:hg1:gain:V1`]]);
        expect(state.seats[0]!.minions[0]!.blood).toBe(3);
        expect(state.seats[0]!.pool).toBe(pool);
      });

      it("offers nothing for a vampire in torpor, a full vampire, or in another seat's unlock", () => {
        const state = threeSeatGame();
        toPhase(state, "Alice", "unlock");
        const v1 = state.seats[0]!.minions[0]!;
        v1.inTorpor = true; // "ready" = in the ready region, not unlocked
        v1.blood = 2;
        state.seats[0]!.minions.push(makeMinion("V9", "Alice", { blood: 5, capacity: 5 }));
        state.seats[0]!.permanents.push(hg("hg1", name));
        const engine = new VtesEngine(state, testRegistry);
        expect(ids(engine).some((i) => i.startsWith(`ability:${name}:hg1:gain:V1`))).toBe(false);
        expect(ids(engine).some((i) => i.startsWith(`ability:${name}:hg1:gain:V9`))).toBe(false);

        // A LOCKED vampire is still ready (p. 44) and may gain.
        const lockedState = threeSeatGame();
        toPhase(lockedState, "Alice", "unlock");
        lockedState.seats[0]!.minions[0]!.locked = true;
        lockedState.seats[0]!.minions[0]!.blood = 2;
        lockedState.seats[0]!.permanents.push(hg("hg1", name));
        expect(ids(new VtesEngine(lockedState, testRegistry)).some((i) => i.startsWith(`ability:${name}:hg1:gain:V1`))).toBe(true);

        const other = threeSeatGame();
        toPhase(other, "Bob", "unlock");
        other.seats[0]!.minions[0]!.blood = 2;
        other.seats[0]!.permanents.push(hg("hg1", name));
        const e2 = new VtesEngine(other, testRegistry);
        expect(ids(e2).some((i) => i.startsWith(`ability:${name}:`))).toBe(false);
      });
    });
  }

  it("one hunting ground per vampire per turn across two different grounds from this batch", () => {
    const state = threeSeatGame();
    toPhase(state, "Alice", "unlock");
    state.seats[0]!.minions[0]!.blood = 2;
    state.seats[0]!.permanents.push(hg("a", "Asylum Hunting Ground"), hg("b", "Base Hunting Ground"));
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "ability:Asylum Hunting Ground:a:gain:V1"]]);
    expect(ids(engine).some((i) => i.startsWith("ability:Base Hunting Ground:b:gain:V1"))).toBe(false);
    expect(state.seats[0]!.minions[0]!.blood).toBe(3);
  });
});
