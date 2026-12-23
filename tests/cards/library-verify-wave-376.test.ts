import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (s: GameState, id: string): MinionState => s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;
function setup(clan = "Salubri antitribu") {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 4, clan, locked: true });
  state.seats[0]!.minions.push(
    makeMinion("V2", "Alice", { locked: true }),
    makeMinion("V3", "Alice", { locked: true }),
    makeMinion("V4", "Alice", { locked: true }),
  );
  state.seats[0]!.hand = [{ id: "bn", name: "Blessing of the Name" }];
  return state;
}
const ids = (e: VtesEngine) => e.decision()!.options.map((o) => o.id);
function passUntilBlessed(e: VtesEngine, state: GameState): void {
  for (let i = 0; i < 40 && e.decision() && state.seats[0]!.permanents.length === 0; i++) {
    const o = ids(e);
    e.choose(o.find((x) => x === "pass") ?? o[0]!);
  }
}
/** Plays it with V1 choosing `picks` in order (then "no more" if fewer than 2). */
function play(picks: string[], state = setup()) {
  const e = new VtesEngine(state, testRegistry);
  e.choose("play:Blessing of the Name:basic:V1:bn");
  for (const p of picks) e.choose(`choice:Blessing of the Name:bn:prePlayPick:${p}`);
  if (picks.length < 2) e.choose("choice:Blessing of the Name:bn:prePlayPick:done");
  passUntilBlessed(e, state);
  return { e, state };
}
const locked = (s: GameState) => ["V1", "V2", "V3", "V4"].map((id) => `${id}:${find(s, id).locked}`).join(" ");

describe("Blessing of the Name — printed text", () => {
  it("usable by a LOCKED Salubri antitribu: offered; positive control — a non-Salubri-antitribu vampire is not offered it", () => {
    const e = new VtesEngine(setup(), testRegistry);
    expect(ids(e)).toContain("play:Blessing of the Name:basic:V1:bn");
    const other = new VtesEngine(setup("Brujah"), testRegistry);
    expect(ids(other).some((x) => x.startsWith("play:Blessing of the Name"))).toBe(false);
  });
  it("an UNLOCKED Salubri antitribu may play it too (the same fixture, unlocked)", () => {
    const s = setup();
    find(s, "V1").locked = false;
    expect(ids(new VtesEngine(s, testRegistry))).toContain("play:Blessing of the Name:basic:V1:bn");
  });
  it("chooses this acting vampire plus up to two others: the picker offers the other vampires and 'no more', never the actor", () => {
    const e = new VtesEngine(setup(), testRegistry);
    e.choose("play:Blessing of the Name:basic:V1:bn");
    const o = ids(e);
    expect(o).toContain("choice:Blessing of the Name:bn:prePlayPick:V2");
    expect(o).toContain("choice:Blessing of the Name:bn:prePlayPick:done");
    expect(o.some((x) => x.endsWith(":V1"))).toBe(false);
  });
  it("two picks end the picker by themselves (up to TWO, not three)", () => {
    const { state } = play(["V2", "V3"]);
    const entry = state.seats[0]!.permanents.find((p) => p.card.name === "Blessing of the Name")!;
    expect(entry.chosenMinions).toEqual(["V1", "V2", "V3"]);
  });
  it("up to two: choosing none, one, or two others all work; the actor is always chosen", () => {
    const none = play([]).state.seats[0]!.permanents[0]!;
    expect(none.chosenMinions).toEqual(["V1"]);
    const one = play(["V3"]).state.seats[0]!.permanents[0]!;
    expect(one.chosenMinions).toEqual(["V1", "V3"]);
  });
  it("the chosen minions unlock; an unchosen locked minion stays locked", () => {
    const { state } = play(["V2"]);
    expect(locked(state)).toBe("V1:false V2:false V3:true V4:true");
  });
  it("costs 1 blood (paid by the acting vampire on success)", () => {
    const { state } = play(["V2"]);
    expect(find(state, "V1").blood).toBe(3);
  });
  it("the card sits in play with +1 intercept and +1 melee damage for the chosen minions only", () => {
    const { state } = play(["V2"]);
    const entry = state.seats[0]!.permanents[0]!;
    expect(entry.statics.chosenMinionsIntercept).toBe(1);
    expect(entry.statics.chosenMeleeDamage).toBe(1);
    expect(entry.chosenMinions).toEqual(["V1", "V2"]);
    expect(entry.chosenMinions).not.toContain("V3");
  });
  it("You may not play this card if you have a Blessing of the Name in play", () => {
    const { state } = play(["V2"]);
    state.seats[0]!.hand = [{ id: "bn2", name: "Blessing of the Name" }];
    find(state, "V3").locked = false;
    Object.assign(find(state, "V3"), { clan: "Salubri antitribu", blood: 3 });
    const e = new VtesEngine(state, testRegistry);
    while (e.decision() && e.decision()!.seat !== "Alice") e.choose(ids(e)[0]!);
    expect(ids(e).some((x) => x.startsWith("play:Blessing of the Name"))).toBe(false);
  });
  it("positive control: another Methuselah's copy in play does not stop me", () => {
    const state = setup();
    state.seats[1]!.permanents.push({
      card: { id: "theirs", name: "Blessing of the Name" }, controller: "Bob", owner: "Bob", locked: false,
      usedThisPhase: false, statics: {}, tags: ["Blessing of the Name"],
    } as never);
    expect(ids(new VtesEngine(state, testRegistry))).toContain("play:Blessing of the Name:basic:V1:bn");
  });
});

// ---------------------------------------------------------------------------
// While the card is in play: +1 intercept, +1 melee damage — chosen minions only.
// ---------------------------------------------------------------------------
import { currentIntercept, currentStealth } from "../../src/engine/index.ts";
import type { CombatFrame, PermanentInPlay } from "../../src/engine/index.ts";
import { runTrace } from "../engine/fixtures.ts";

function blessing(controller: string, chosen: string[], statics: PermanentInPlay["statics"] = { chosenMinionsIntercept: 1, chosenMeleeDamage: 1 }): PermanentInPlay {
  return {
    card: { id: "bl", name: "Blessing of the Name" }, controller, owner: controller, locked: false,
    usedThisPhase: false, statics, tags: ["Blessing of the Name"], chosenMinions: chosen,
  } as PermanentInPlay;
}
function actionIdOf(state: GameState): string {
  const ev = [...state.eventLog].reverse().find((e) => e.type === "ActionAnnounced");
  if (ev?.type !== "ActionAnnounced") throw new Error("no announced action");
  return ev.actionId;
}

describe("Blessing of the Name — +1 intercept for the chosen minions", () => {
  function interceptOf(chosen: string[], statics?: PermanentInPlay["statics"]) {
    const state = threeSeatGame();
    state.seats[1]!.permanents.push(blessing("Bob", chosen, statics));
    Object.assign(find(state, "V1"), { blood: 4 });
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("bleed:V1");
    const id = actionIdOf(state);
    return { W: currentIntercept(state, id as never, "W"), M: currentIntercept(state, id as never, "M") };
  }
  it("a chosen minion has +1 intercept; an unchosen one of the same controller has none", () => {
    expect(interceptOf(["W"])).toEqual({ W: 1, M: 0 });
  });
  it("positive control: without the card neither has any", () => {
    const state = threeSeatGame();
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("bleed:V1");
    expect(currentIntercept(state, actionIdOf(state) as never, "W")).toBe(0);
  });
  it("the amount is the card's own +1 (changing the static changes the result)", () => {
    expect(interceptOf(["W"], { chosenMinionsIntercept: 2 }).W).toBe(2);
  });
});

describe("Blessing of the Name — +1 damage with melee weapons for the chosen minions", () => {
  const combatOf = (state: GameState): CombatFrame | undefined => {
    const f = state.frames.find((x) => x.kind === "combat");
    return f?.kind === "combat" ? f : undefined;
  };
  const idsT = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];
  function passive(e: VtesEngine) {
    const dp = e.decision()!;
    const pick = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "press:end") ??
      dp.options.find((o) => o.id === "strike:hand") ?? dp.options.find((o) => o.id === "end") ?? dp.options[0]!;
    runTrace(e, [[dp.seat, pick.id]]);
  }
  /** Bob's W blocks Alice's V1 bleed, strikes with `how`; returns V1's blood afterwards. */
  function wStrike(how: "bat" | "hand", chosen: string[] | null, statics?: PermanentInPlay["statics"]): number {
    const state = threeSeatGame();
    const bat = testRegistry["Baseball Bat"]!;
    if (how === "bat") {
      find(state, "W").attached.push({
        card: { id: "bat", name: "Baseball Bat" }, locked: false, usedThisPhase: false,
        statics: bat.permanentStatics ?? {}, tags: bat.permanentTags ?? [],
      });
    }
    if (chosen) state.seats[1]!.permanents.push(blessing("Bob", chosen, statics));
    for (const s of state.seats) s.library = [{ id: `${s.id}f`, name: "Sermon of Caine" }];
    Object.assign(find(state, "V1"), { capacity: 8, blood: 6, locked: false });
    Object.assign(find(state, "W"), { capacity: 8, blood: 6, locked: false });
    const e = new VtesEngine(state, testRegistry);
    runTrace(e, [["Alice", "bleed:V1"]]);
    for (let i = 0; i < 40 && !idsT(e).includes("block:W"); i++) passive(e);
    runTrace(e, [["Bob", "block:W"]]);
    for (let i = 0; i < 40 && !combatOf(state); i++) passive(e);
    expect(combatOf(state), "combat began").toBeDefined();
    const want = how === "bat" ? "ability:Baseball Bat:bat:strike" : "strike:hand";
    for (let i = 0; i < 80 && combatOf(state); i++) {
      const dp = e.decision()!;
      const hit = dp.seat === "Bob" ? dp.options.find((o) => o.id.includes(want)) : undefined;
      if (hit && !state.eventLog.some((ev) => ev.type === "CombatStrike" as never)) { runTrace(e, [["Bob", hit.id]]); break; }
      passive(e);
    }
    for (let i = 0; i < 120 && combatOf(state); i++) passive(e);
    return find(state, "V1").blood;
  }
  it("control: a Baseball Bat strike (Strength+1 = 2) hurts V1 by 2 with no Blessing", () => {
    expect(wStrike("bat", null)).toBe(4);
  });
  it("a chosen minion's MELEE weapon strike inflicts +1 damage (3)", () => {
    expect(wStrike("bat", ["W"])).toBe(3);
  });
  it("the amount is the card's own +1 (a +2 static inflicts 4)", () => {
    expect(wStrike("bat", ["W"], { chosenMeleeDamage: 2 })).toBe(2);
  });
  it("an unchosen minion's melee strike gets nothing (the card names someone else)", () => {
    expect(wStrike("bat", ["M"])).toBe(4);
  });
  it("only MELEE WEAPONS: a chosen minion's hand strike is unchanged (1 damage, with or without)", () => {
    expect(wStrike("hand", ["W"])).toBe(wStrike("hand", null));
  });
});

// ---------------------------------------------------------------------------
// "During your unlock phase, burn this card and lock the chosen minions."
// ---------------------------------------------------------------------------
describe("Blessing of the Name — during your unlock phase: burn this card, lock the chosen minions", () => {
  function unlockPhase(turnSeat: "Alice" | "Bob") {
    const state = setup();
    const unlocked = ["V1", "V2", "V3", "V4"];
    for (const id of unlocked) find(state, id).locked = true;
    state.seats[0]!.hand = [];
    state.seats[0]!.permanents.push(blessing("Alice", ["V1", "V2"]));
    const turn = state.frames.find((f) => f.kind === "turn")!;
    if (turn.kind !== "turn") throw new Error("no turn");
    turn.seat = turnSeat;
    turn.phase = "unlock";
    turn.unlockDone = false;
    turn.unlockAbilitiesDone = false;
    const e = new VtesEngine(state, testRegistry);
    for (let i = 0; i < 6 && e.decision() && !state.frames.some((f) => f.kind === "turn" && f.phase === "master"); i++) {
      const o = ids(e);
      e.choose(o.find((x) => x === "pass") ?? o.find((x) => x === "end") ?? o[0]!);
    }
    return state;
  }
  it("in YOUR unlock phase the card burns and the chosen minions end locked; the others unlocked", () => {
    const state = unlockPhase("Alice");
    expect(state.seats[0]!.permanents.some((p) => p.card.name === "Blessing of the Name")).toBe(false);
    expect(locked(state)).toBe("V1:true V2:true V3:false V4:false");
  });
  it("in another Methuselah's unlock phase it stays in play (positive control above burns it)", () => {
    const state = unlockPhase("Bob");
    expect(state.seats[0]!.permanents.some((p) => p.card.name === "Blessing of the Name")).toBe(true);
  });
});

describe("Blessing of the Name — +1 stealth action", () => {
  it("the action is announced at +1 stealth", () => {
    const state = setup();
    const e = new VtesEngine(state, testRegistry);
    e.choose("play:Blessing of the Name:basic:V1:bn");
    e.choose("choice:Blessing of the Name:bn:prePlayPick:done");
    for (let i = 0; i < 8 && !state.frames.some((f) => f.kind === "action"); i++) e.choose(ids(e).find((x) => x === "pass") ?? ids(e)[0]!);
    expect(currentStealth(state, actionIdOf(state) as never)).toBe(1);
  });
  it("positive control: a plain bleed carries no stealth (0), so the +1 is the card's", () => {
    const state = threeSeatGame();
    const e = new VtesEngine(state, testRegistry);
    e.choose("bleed:V1");
    expect(currentStealth(state, actionIdOf(state) as never)).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Test gaps: Blood Feast / Blood Hunt "Requires a ready <title>", Black Hand Ritual.
// ---------------------------------------------------------------------------
function offersCard(state: GameState, name: string): boolean {
  return ids(new VtesEngine(state, testRegistry)).some((x) => x.startsWith(`play:${name}:`));
}
function titled(title: string, mutate: (v: MinionState) => void = () => {}): GameState {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { title, sect: "sabbat", capacity: 8, blood: 3 });
  mutate(find(state, "V1"));
  return state;
}

describe("Blood Feast — 'Requires a ready archbishop, priscus, cardinal or regent'", () => {
  const withCard = (title: string, mutate?: (v: MinionState) => void) => {
    const s = titled(title, mutate);
    s.seats[0]!.hand = [{ id: "bf", name: "Blood Feast" }];
    return s;
  };
  it("a ready archbishop, priscus, cardinal and regent each may play it", () => {
    for (const t of ["archbishop", "priscus", "cardinal", "regent"]) expect(offersCard(withCard(t), "Blood Feast"), t).toBe(true);
  });
  it("a baron (another title) may not", () => {
    expect(offersCard(withCard("baron"), "Blood Feast")).toBe(false);
  });
  it("READY: the same archbishop in torpor, or locked, may not (the positive control above is the ready one)", () => {
    expect(offersCard(withCard("archbishop", (v) => { v.inTorpor = true; }), "Blood Feast")).toBe(false);
    expect(offersCard(withCard("archbishop", (v) => { v.locked = true; }), "Blood Feast")).toBe(false);
  });
  it("the ACTING vampire must be the titled one: an untitled ready vampire may not, even beside a ready archbishop", () => {
    const s = withCard("archbishop");
    s.seats[0]!.minions.push(makeMinion("V9", "Alice", { sect: "sabbat", capacity: 6, blood: 3 }));
    const options = ids(new VtesEngine(s, testRegistry)).filter((x) => x.startsWith("play:Blood Feast:"));
    expect(options.some((x) => x.includes(":V1:"))).toBe(true);
    expect(options.some((x) => x.includes(":V9:"))).toBe(false);
  });
});

describe("Blood Hunt — 'Requires a ready prince or justicar'", () => {
  const withCard = (title: string, mutate?: (v: MinionState) => void) => {
    const s = titled(title, mutate);
    s.seats[0]!.hand = [{ id: "bh", name: "Blood Hunt" }];
    return s;
  };
  it("a ready prince and a ready justicar each may play it", () => {
    for (const t of ["prince", "justicar"]) expect(offersCard(withCard(t), "Blood Hunt"), t).toBe(true);
  });
  it("a primogen may not", () => {
    expect(offersCard(withCard("primogen"), "Blood Hunt")).toBe(false);
  });
  it("READY: the same prince in torpor, or locked, may not", () => {
    expect(offersCard(withCard("prince", (v) => { v.inTorpor = true; }), "Blood Hunt")).toBe(false);
    expect(offersCard(withCard("prince", (v) => { v.locked = true; }), "Blood Hunt")).toBe(false);
  });
  it("the ACTING vampire must be the prince: an untitled ready vampire may not, even beside a ready prince", () => {
    const s = withCard("prince");
    s.seats[0]!.minions.push(makeMinion("V9", "Alice", { capacity: 6, blood: 3 }));
    const options = ids(new VtesEngine(s, testRegistry)).filter((x) => x.startsWith("play:Blood Hunt:"));
    // The id is play:<card>:<mode>:<ACTING minion>:<target>:<card id> — V9 may be a TARGET.
    expect(options.some((x) => x.startsWith("play:Blood Hunt:basic:V1:"))).toBe(true);
    expect(options.some((x) => x.startsWith("play:Blood Hunt:basic:V9:"))).toBe(false);
  });
});

describe("Black Hand Ritual — 'Any \"Do not replace until\" directive on that card is ended (and the controller draws to replace it, if it hadn't been replaced yet)'", () => {
  function ritual(delayed: "discard" | "none" | "unlock") {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blackHand: true, blood: 3, capacity: 6 });
    state.seats[0]!.hand = [{ id: "bhr", name: "Black Hand Ritual" }];
    state.seats[1]!.library = [{ id: "lib1", name: "Sermon of Caine" }, { id: "lib2", name: "Sermon of Caine" }];
    const name = delayed === "unlock" ? "Dragonbound" : "Becoming of Ennoia";
    state.seats[1]!.permanents.push(
      { card: { id: "ev1", name }, controller: "Bob", owner: "Bob", locked: false, usedThisPhase: false, statics: {}, tags: ["event", "gehenna"] } as never,
    );
    if (delayed === "discard") state.seats[1]!.delayedDrawsDiscard = 1;
    if (delayed === "unlock") state.seats[1]!.delayedDraws = 1;
    const handBefore = state.seats[1]!.hand.length;
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "play:Black Hand Ritual:basic:V1:burn:ev1:bhr"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    return { state, drew: state.seats[1]!.hand.length - handBefore };
  }
  it("the burned card's 'until your next discard phase' wait is ended and its owner draws the replacement NOW", () => {
    const { state, drew } = ritual("discard");
    expect(state.seats[1]!.permanents.some((p) => p.card.id === "ev1")).toBe(false);
    expect(drew).toBe(1);
    expect(state.seats[1]!.delayedDrawsDiscard ?? 0).toBe(0);
  });
  it("it was burned by ANOTHER Methuselah's action: the draw is the card's controller's, not the actor's", () => {
    const { state } = ritual("discard");
    expect(state.seats[0]!.hand.map((c) => c.name)).not.toContain("Sermon of Caine");
  });
  it("'if it hadn't been replaced yet': a card already replaced (no wait pending) draws nothing more", () => {
    const { state, drew } = ritual("none");
    expect(state.seats[1]!.permanents.some((p) => p.card.id === "ev1")).toBe(false);
    expect(drew).toBe(0);
  });
  it("a card with another kind of wait: 'as long as in play' is released at the burn (Dragonbound), the unlock counter is not touched", () => {
    const { drew, state } = ritual("unlock");
    expect(state.seats[1]!.permanents.some((p) => p.card.id === "ev1")).toBe(false);
    expect(state.seats[1]!.delayedDraws).toBe(1);
    expect(drew).toBe(0);
  });
});

// Ruling ids of Blessing of the Name (group G00148, "Adding damage to strikes"):
// RTR 19960221: not applicable as a separate case — the +1 melee damage is added behind the
//   `amount > 0` gate in the weapon-damage step, so a strike that deals none stays at none.
// RTR 19970630 / TOM 19960225: not applicable — the +1 rides on the strike's own amount, so it
//   inherits that strike's properties (the same step the other weaponDamageBonus statics use).
