import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine, currentStealth } from "../../src/engine/index.ts";
import { makeMinion, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

// Chain of Command (3.316): "+1 stealth action. [dom] Put X younger vampires from your
// uncontrolled region in play with 1 blood from the blood bank each (and with any blood they
// already have). You cannot choose any unique vampires already in play. Those vampires must
// bleed. When one of them bleeds successfully, or when all that can bleed have, move them all
// to the bottom of your crypt. [DOM] As above, but move X+1 younger vampires." Cost: X blood.
// Rulings: LSJ 20040722 (no second copy of a unique vampire), LSJ 20040616 (a burned commanded
// vampire is not brought back), LSJ 20040518-2 (none can bleed: all go at once), group G00002
// LSJ 20041201 (crypt cards never go to the library). docs/chain-of-command-design.md

const find = (s: GameState, id: string): MinionState => s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;
const noBleed = { card: { id: "nb", name: "no bleed" }, locked: false, usedThisPhase: false, statics: { cannotBleed: true }, tags: [] };
function unc(id: string, capacity: number, counters = 0, extra: Partial<MinionState> = {}) {
  return { card: makeMinion(id, "Alice", { capacity, blood: 0, ...extra }), counters };
}
function setup(disc: "basic" | "superior" = "basic", blood = 5) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood, capacity: 6, disciplines: { dom: disc } });
  state.seats[0]!.hand = [{ id: "coc", name: "Chain of Command" }];
  state.seats[0]!.uncontrolled = [unc("U1", 3, 0), unc("U2", 4, 2), unc("U3", 5, 0), unc("U4", 7, 0)];
  return state;
}
const ids = (e: VtesEngine) => e.decision()!.options.map((o) => o.id);
const plays = (e: VtesEngine) => ids(e).filter((x) => x.startsWith("play:Chain of Command"));
const pick = (e: VtesEngine, id: string) => e.choose(`choice:Chain of Command:coc:prePlayPick:${id}`);
const passUntil = (e: VtesEngine, done: () => boolean, max = 60) => {
  for (let i = 0; i < max && e.decision() && !done(); i++) {
    const o = ids(e);
    e.choose(o.find((x) => x === "pass") ?? o[0]!);
  }
};
const inCrypt = (s: GameState, id: string) => s.seats[0]!.crypt.some((c) => c.id === id);
/** Play the card for X with the given picks and pass until the action is over. */
function play(state: GameState, mode: "basic" | "superior", x: number, picks: string[]) {
  const e = new VtesEngine(state, testRegistry);
  e.choose(`play:Chain of Command:${mode}:V1:${x}:coc`);
  for (const p of picks) pick(e, p);
  passUntil(e, () => !state.frames.some((f) => f.kind === "action") && state.eventLog.some((ev) => ev.type === "ActionAnnounced"));
  return e;
}

describe("Chain of Command — options and picks", () => {
  it("[dom] basic: X from 1 up to the blood the vampire can pay and the younger vampires there are (U1,U2,U3 younger than 6)", () => {
    const e = new VtesEngine(setup(), testRegistry);
    expect(plays(e).filter((x) => x.includes(":basic:"))).toEqual([
      "play:Chain of Command:basic:V1:1:coc",
      "play:Chain of Command:basic:V1:2:coc",
      "play:Chain of Command:basic:V1:3:coc",
    ]);
  });
  it("X is capped by the blood the vampire can pay (positive control: 5 blood allowed 3 above)", () => {
    const e = new VtesEngine(setup("basic", 2), testRegistry);
    expect(plays(e)).toContain("play:Chain of Command:basic:V1:2:coc");
    expect(plays(e).some((x) => x.includes(":3:coc"))).toBe(false);
  });
  it("[DOM] superior: X + 1 vampires, so X may be 0 and tops out one lower", () => {
    const e = new VtesEngine(setup("superior"), testRegistry);
    const sup = plays(e).filter((x) => x.includes(":superior:"));
    expect(sup).toEqual([
      "play:Chain of Command:superior:V1:0:coc",
      "play:Chain of Command:superior:V1:1:coc",
      "play:Chain of Command:superior:V1:2:coc",
    ]);
  });
  it("not offered without [dom], or with no younger vampire uncontrolled", () => {
    const none = setup();
    find(none, "V1").disciplines = {};
    expect(plays(new VtesEngine(none, testRegistry))).toEqual([]);
    const old = setup();
    old.seats[0]!.uncontrolled = [unc("U4", 7, 0), unc("U5", 6, 0)];
    expect(plays(new VtesEngine(old, testRegistry))).toEqual([]);
  });
  it("the picker offers only YOUNGER uncontrolled vampires (U4 is older, U5 the same capacity)", () => {
    const state = setup();
    state.seats[0]!.uncontrolled.push(unc("U5", 6, 0));
    const e = new VtesEngine(state, testRegistry);
    e.choose("play:Chain of Command:basic:V1:2:coc");
    const o = ids(e);
    for (const t of ["U1", "U2", "U3"]) expect(o).toContain(`choice:Chain of Command:coc:prePlayPick:${t}`);
    for (const t of ["U4", "U5"]) expect(o).not.toContain(`choice:Chain of Command:coc:prePlayPick:${t}`);
  });
  it("a unique vampire already in play (anywhere) cannot be chosen; positive control: its name differs", () => {
    const state = setup();
    state.seats[1]!.minions.push(makeMinion("Zed", "Bob", { name: "Ulysses" }));
    state.seats[0]!.uncontrolled = [unc("U1", 3, 0, { name: "Ulysses (G2)" }), unc("U2", 4, 0, { name: "Other" })];
    const e = new VtesEngine(state, testRegistry);
    expect(plays(e).filter((x) => x.includes(":basic:"))).toEqual(["play:Chain of Command:basic:V1:1:coc"]);
    e.choose("play:Chain of Command:basic:V1:1:coc");
    expect(ids(e)).not.toContain("choice:Chain of Command:coc:prePlayPick:U1");
    expect(ids(e)).toContain("choice:Chain of Command:coc:prePlayPick:U2");
  });
  it("LSJ 20040722: two copies of one vampire cannot both come out — the second copy is not offered after the first", () => {
    const state = setup();
    state.seats[0]!.uncontrolled = [
      unc("U1", 3, 0, { name: "Twin (G2)" }), unc("U2", 4, 0, { name: "Twin (G3)" }), unc("U3", 5, 0, { name: "Solo" }),
    ];
    const e = new VtesEngine(state, testRegistry);
    // Only two DISTINCT vampires exist: X = 3 is never offered.
    expect(plays(e).some((x) => x.includes(":3:coc"))).toBe(false);
    e.choose("play:Chain of Command:basic:V1:2:coc");
    pick(e, "U1");
    expect(ids(e)).not.toContain("choice:Chain of Command:coc:prePlayPick:U2");
    expect(ids(e)).toContain("choice:Chain of Command:coc:prePlayPick:U3");
  });
});

describe("Chain of Command — resolution", () => {
  it("puts the picks in play ready and unlocked with 1 blood + their counters, and X is paid by the actor", () => {
    const state = setup();
    const e = play(state, "basic", 2, ["U1", "U2"]);
    // Check right after the Chain action: the bleeds are still owed.
    expect(find(state, "U1")).toBeDefined();
    expect(find(state, "U1").blood).toBe(1);
    expect(find(state, "U2").blood).toBe(3); // 2 counters + 1 from the bank
    expect(find(state, "U1").locked).toBe(false);
    expect(find(state, "V1").blood).toBe(3); // paid X = 2
    expect(find(state, "U3")).toBeUndefined(); // not picked: still uncontrolled
    expect(state.seats[0]!.uncontrolled.map((u) => u.card.id)).toContain("U3");
    void e;
  });
  it("capacity caps the blood: a vampire with counters at capacity gets no more than capacity", () => {
    const state = setup();
    state.seats[0]!.uncontrolled = [unc("U1", 3, 3)];
    play(state, "basic", 1, ["U1"]);
    expect(find(state, "U1").blood).toBe(3);
  });
  it("[DOM] superior brings out X + 1 vampires for X blood", () => {
    const state = setup("superior");
    play(state, "superior", 1, ["U1", "U2"]);
    expect(find(state, "U1")).toBeDefined();
    expect(find(state, "U2")).toBeDefined();
    expect(find(state, "V1").blood).toBe(4);
  });
});

describe("Chain of Command — action text", () => {
  it("+1 stealth, at basic and superior", () => {
    for (const mode of ["basic", "superior"] as const) {
      const state = setup(mode);
      const e = new VtesEngine(state, testRegistry);
      e.choose(`play:Chain of Command:${mode}:V1:1:coc`);
      pick(e, "U1");
      if (mode === "superior") pick(e, "U2");
      passUntil(e, () => state.eventLog.some((x) => x.type === "ActionAnnounced"));
      const ev = [...state.eventLog].reverse().find((x) => x.type === "ActionAnnounced");
      if (ev?.type !== "ActionAnnounced") throw new Error("no action");
      expect(currentStealth(state, ev.actionId as never)).toBe(1);
    }
  });
  it("a vampire made unfit between announcement and resolution (a copy entered play) is not brought out", () => {
    const state = setup();
    const e = new VtesEngine(state, testRegistry);
    e.choose("play:Chain of Command:basic:V1:2:coc");
    pick(e, "U1");
    pick(e, "U2");
    state.seats[1]!.minions.push(makeMinion("Zed", "Bob", { name: "U1" }));
    passUntil(e, () => !state.frames.some((f) => f.kind === "action") && state.eventLog.some((x) => x.type === "ActionAnnounced"));
    expect(find(state, "U2")).toBeDefined();
    expect(state.seats[0]!.uncontrolled.map((u) => u.card.id)).toContain("U1");
    expect(state.seats[0]!.minions.some((m) => m.id === "U1")).toBe(false);
  });
});

describe("Chain of Command — group ruling", () => {
  it("LSJ 20041201: crypt cards never go to the library — the vampires land in the crypt, the library keeps its cards", () => {
    const state = setup();
    state.seats[0]!.library = [{ id: "L1", name: "Conditioning" }];
    play(state, "basic", 1, ["U1"]);
    const e = new VtesEngine(state, testRegistry);
    e.choose("bleed:U1");
    passUntil(e, () => inCrypt(state, "U1"));
    expect(inCrypt(state, "U1")).toBe(true);
    // (L1 was drawn to replace the played card; no vampire went to library or hand.)
    const library = [...state.seats[0]!.library, ...state.seats[0]!.hand].map((c) => c.id);
    expect(library).toContain("L1");
    expect(library.some((id) => id === "U1" || id === "U2")).toBe(false);
  });
});

describe("Chain of Command — they must bleed, then all go to the crypt", () => {
  it("the commanded vampires owe a bleed before any other action: only bleeds are offered", () => {
    const state = setup();
    play(state, "basic", 2, ["U1", "U2"]);
    const e = new VtesEngine(state, testRegistry);
    const o = e.decision()!.options.map((x) => x.id);
    expect(o).toContain("bleed:U1");
    expect(o).toContain("bleed:U2");
    expect(o).not.toContain("end");
    expect(o.some((x) => x.startsWith("hunt:"))).toBe(false);
    expect(o).not.toContain("bleed:V1");
  });
  it("when one of them bleeds successfully, ALL go to the bottom of the crypt (blood 0, nothing attached)", () => {
    const state = setup();
    state.seats[0]!.crypt = [makeMinion("K1", "Alice"), makeMinion("K2", "Alice")];
    play(state, "basic", 2, ["U1", "U2"]);
    const e = new VtesEngine(state, testRegistry);
    e.choose("bleed:U1");
    passUntil(e, () => inCrypt(state, "U1"));
    expect(state.seats[0]!.crypt.map((c) => c.id)).toEqual(["K1", "K2", "U1", "U2"]);
    expect(find(state, "U1")).toBeUndefined();
    expect(find(state, "U2")).toBeUndefined();
    const back = state.seats[0]!.crypt.find((c) => c.id === "U2")!;
    expect(back.blood).toBe(0);
    expect(back.attached).toEqual([]);
    expect(back.commandGroup).toBeUndefined();
    // Bob's pool paid for the bleed; the library is untouched (G00002).
    expect(state.seats[1]!.pool).toBe(9);
    expect(state.seats[0]!.library).toEqual([]);
  });
  it("positive control for the success test: a bleed that is BLOCKED does not send them back", () => {
    const state = setup();
    play(state, "basic", 2, ["U1", "U2"]);
    const e = new VtesEngine(state, testRegistry);
    e.choose("bleed:U1");
    for (let i = 0; i < 30 && !ids(e).includes("block:M"); i++) {
      const o = ids(e);
      e.choose(o.find((x) => x === "pass") ?? o[0]!);
    }
    expect(ids(e)).toContain("block:M");
    e.choose("block:M");
    passUntil(e, () => state.frames.every((f) => f.kind === "turn"), 120);
    // U1's bleed failed; U2 still owes its bleed, so nobody is in the crypt yet.
    expect(inCrypt(state, "U1")).toBe(false);
    expect(find(state, "U2")).toBeDefined();
    expect(ids(e)).toContain("bleed:U2");
  });
  it("when ALL that can bleed have (all blocked), they all go to the bottom of the crypt", () => {
    const state = setup();
    state.seats[0]!.uncontrolled = [unc("U1", 3, 0)];
    play(state, "basic", 1, ["U1"]);
    const e = new VtesEngine(state, testRegistry);
    e.choose("bleed:U1");
    for (let i = 0; i < 30 && !ids(e).includes("block:M"); i++) {
      const o = ids(e);
      e.choose(o.find((x) => x === "pass") ?? o[0]!);
    }
    e.choose("block:M");
    passUntil(e, () => inCrypt(state, "U1"), 120);
    expect(inCrypt(state, "U1")).toBe(true);
    expect(find(state, "U1")).toBeUndefined();
  });
  it("LSJ 20040518-2: if none of them can bleed, they all go to the bottom of the crypt at once", () => {
    const state = setup();
    state.seats[0]!.uncontrolled = [unc("U1", 3, 0, { attached: [noBleed] }), unc("U2", 4, 0, { attached: [{ ...noBleed, card: { id: "nb2", name: "no bleed" } }] })];
    play(state, "basic", 2, ["U1", "U2"]);
    expect(inCrypt(state, "U1")).toBe(true);
    expect(inCrypt(state, "U2")).toBe(true);
    expect(find(state, "U1")).toBeUndefined();
    // …and the cards on them burned (nothing attached in the crypt).
    expect(state.seats[0]!.crypt.find((c) => c.id === "U1")!.attached).toEqual([]);
    expect(state.seats[0]!.ashHeap?.map((c) => c.id)).toEqual(expect.arrayContaining(["nb", "nb2"]));
  });
  it("positive control: if only SOME cannot bleed, the others still owe their bleed and stay in play", () => {
    const state = setup();
    state.seats[0]!.uncontrolled = [unc("U1", 3, 0, { attached: [noBleed] }), unc("U2", 4, 0)];
    play(state, "basic", 2, ["U1", "U2"]);
    expect(find(state, "U1")).toBeDefined();
    expect(find(state, "U2")).toBeDefined();
    const e = new VtesEngine(state, testRegistry);
    expect(ids(e)).toContain("bleed:U2");
    expect(ids(e)).not.toContain("bleed:U1");
  });
  it("LSJ 20040616: a commanded vampire that is burned is not brought back to the crypt", () => {
    const state = setup();
    state.seats[0]!.crypt = [makeMinion("K1", "Alice")];
    play(state, "basic", 2, ["U1", "U2"]);
    const e = new VtesEngine(state, testRegistry);
    e.burnMinion("U1");
    e.choose("bleed:U2");
    passUntil(e, () => inCrypt(state, "U2"));
    expect(inCrypt(state, "U2")).toBe(true);
    expect(inCrypt(state, "U1")).toBe(false);
    expect(state.seats[0]!.crypt.map((c) => c.id)).toEqual(["K1", "U2"]);
  });
});
