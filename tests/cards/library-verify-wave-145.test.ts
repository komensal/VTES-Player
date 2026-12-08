/** Equipment verify: Shilmulo Tarot rival copy [ANK 20221028 / LSJ 20090428-1],
 *  stored-card limit [PIB 20110712-2]; Flaming Candle [LSJ 20060209]. */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(s: GameState, id: string): MinionState {
  return s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;
}
function equip(s: GameState, minion: string, id: string, name: string): PermanentInPlay {
  const h = testRegistry[name]!;
  const p: PermanentInPlay = { card: { id, name }, locked: false, usedThisPhase: false, statics: h.permanentStatics ?? {}, tags: h.permanentTags ?? [] };
  find(s, minion).attached.push(p);
  return p;
}
const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];

describe("Shilmulo Tarot — second copy [ANK 20221028, LSJ 20090428-1]", () => {
  it("ANK 20221028 / LSJ 20090428-1: a rival's copy is put into play, takes its 2 cards, THEN goes face down in the contest", () => {
    const state = threeSeatGame();
    const alice = state.seats[0]!;
    alice.pool = 10;
    Object.assign(find(state, "V1"), { clan: "Ravnos", blood: 6 });
    alice.hand.push({ id: "hand1", name: "Shilmulo Tarot" });
    alice.library.push({ id: "lib1", name: "Conditioning" }, { id: "lib2", name: "Conditioning" }, { id: "lib3", name: "Conditioning" });
    // Bob already has a copy in play.
    const bobMinion = state.seats[1]!.minions[0]!;
    equip(state, bobMinion.id, "bobcopy", "Shilmulo Tarot");
    const engine = new VtesEngine(state, testRegistry);
    const play = ids(engine).find((i) => i.startsWith("play:Shilmulo Tarot:") && i.includes(":V1:"));
    expect(play).toBeDefined();
    runTrace(engine, [["Alice", play!]]);
    for (let i = 0; i < 30 && engine.decision()?.window !== "turn.minion"; i++) {
      runTrace(engine, [[engine.decision()!.seat, "pass"]]);
    }
    const held = (alice.contested ?? []).find((c) => c.card.name === "Shilmulo Tarot");
    expect(held).toBeDefined();
    // lib1 is the replacement draw for the played card; the next two are stored
    expect(alice.hand.some((c) => c.id === "lib1")).toBe(true);
    expect((held!.permanent?.stored ?? []).map((c) => c.id).sort()).toEqual(["lib2", "lib3"]);
    expect(alice.library.some((c) => c.id === "lib2" || c.id === "lib3")).toBe(false);
    // both copies are face down; neither is attached to anyone
    expect(find(state, "V1").attached.some((p) => p.card.name === "Shilmulo Tarot")).toBe(false);
    expect((state.seats[1]!.contested ?? []).some((c) => c.card.name === "Shilmulo Tarot")).toBe(true);
  });
});

describe("Shilmulo Tarot — stored cards have no limit [PIB 20110712-2]", () => {
  it("PIB 20110712-2: with 7 cards already on it, the unlock-phase ability still stores the top card", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { clan: "Ravnos" });
    const tarot = equip(state, "V1", "tarot", "Shilmulo Tarot");
    tarot.stored = Array.from({ length: 7 }, (_, i) => ({ id: `s${i}`, name: "Conditioning" }));
    tarot.storedFaceUp = false;
    state.seats[0]!.library.push({ id: "l1", name: "Conditioning" });
    const tf = state.frames[0]!;
    if (tf.kind === "turn") {
      tf.seat = "Alice";
      tf.phase = "unlock";
      tf.unlockDone = true;
      tf.unlockAbilitiesDone = false;
    }
    const engine = new VtesEngine(state, testRegistry);
    const ADD = "ability:Shilmulo Tarot:tarot:addTop";
    expect(ids(engine)).toContain(ADD);
    runTrace(engine, [["Alice", ADD]]);
    expect(tarot.stored.length).toBe(8);
    expect(state.seats[0]!.library.length).toBe(0);
  });
});

describe("Flaming Candle — put into play by an effect [LSJ 20060209]", () => {
  it("LSJ 20060209: a copy attached bars the equip/play option, yet an effect can still put a second into play", () => {
    const state = threeSeatGame();
    state.seats[0]!.pool = 10;
    Object.assign(find(state, "V1"), { clan: "Tzimisce", blood: 6 });
    state.seats[0]!.hand.push({ id: "h1", name: "Flaming Candle" });
    equip(state, "V1", "c1", "Flaming Candle");
    const engine = new VtesEngine(state, testRegistry);
    expect(ids(engine).some((i) => i.startsWith("play:Flaming Candle:"))).toBe(false);
    // not an "equip" action: no uniqueness bar on the effect route
    state.seats[0]!.minions.push(makeMinion("V2", "Alice", { clan: "Brujah", blood: 6 }));
    engine.putPermanentInPlay({
      card: { id: "c2", name: "Flaming Candle" },
      seat: "Alice",
      attachTo: "V2",
      statics: {},
      tags: [],
    });
    expect(find(state, "V2").attached.some((p) => p.card.id === "c2")).toBe(true);
    // control: with no copy attached the hand copy IS offered
    const clean = threeSeatGame();
    clean.seats[0]!.pool = 10;
    Object.assign(find(clean, "V1"), { clan: "Tzimisce", blood: 6 });
    clean.seats[0]!.hand.push({ id: "h1", name: "Flaming Candle" });
    expect(ids(new VtesEngine(clean, testRegistry)).some((i) => i.startsWith("play:Flaming Candle:"))).toBe(true);
  });
});
