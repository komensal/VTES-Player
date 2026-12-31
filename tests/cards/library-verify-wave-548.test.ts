/**
 * Wave 548 — Undue Influence (3.2064, 8522), Muricia's Call (3.1255), and the
 * open rulings of Falcon's Eye (7535, 7536) and Psychomachia (8128, 8129).
 *
 * Undue Influence: "+1 stealth action. Requires an Anarch. Choose a vampire
 * in your uncontrolled region. [chi] Ⓓ Move 1 blood from a crypt card in any
 * uncontrolled region to the chosen vampire. [pre] Ⓓ Bleed. If the bleed is
 * successful, add 1 blood to the chosen vampire. [qui] Add 1 blood to the
 * chosen vampire. If the amount of blood equals or exceeds their capacity,
 * move them to your ready region."
 * G00086 LSJ 20011204-3 / PIB 20130704: only the Discipline used counts.
 * G00076 LSJ 20060414 / ANK 20240118-2: affected by Blood Cult Awareness
 * Network — not applicable, BCAN is parked with the Imbued change (7165).
 *
 * Muricia's Call: "+1 stealth employ retainer action. [ani] Search your
 * library for a retainer that requires Animalism. This vampire employs that
 * retainer (pay cost as normal). Shuffle your library afterward. [ani][spi]
 * As [ani] above, and the retainer has an additional life. [ANI][SPI] As
 * [ani][spi] above, and unlock this acting vampire at the end of the turn."
 * G00132 ANK 20180817 (not the same action as playing the retainer): not
 * applicable — the card played is Muricia's Call, so no same-card latch
 * covers the retainer. G00132 LSJ 20100303 / LSJ 20100725: requirements of
 * the chosen card are not requirements of the action (asserted: the card is
 * offered with no legal find).
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine, currentStealth } from "../../src/engine/index.ts";
import { makeMinion, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type Lib = Array<{ id: string; name: string }>;
const find = (s: GameState, id: string): MinionState | undefined =>
  s.seats.flatMap((x) => x.minions).find((m) => m.id === id);
const v1 = (s: GameState) => find(s, "V1")!;
const ids = (e: VtesEngine): string[] => e.decision()?.options.map((o) => o.id) ?? [];
const unc = (s: GameState, seat: number, id: string) => s.seats[seat]!.uncontrolled.find((u) => u.card.id === id);

/** Pass (never block) until `done`. */
function until(e: VtesEngine, done: () => boolean) {
  for (let i = 0; i < 120 && !done(); i++) {
    const dp = e.decision()!;
    const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ??
      dp.options.find((x) => x.id === "strike:hand") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
    e.choose(o.id);
  }
  expect(done()).toBe(true);
}
/** Pass the "as it is played" windows so the action is on the table. */
const stealth = (e: VtesEngine) => {
  const f = e.state.frames.find((x) => x.kind === "action");
  return f?.kind === "action" ? currentStealth(e.state, f.actionId) : -1;
};
const announced = (e: VtesEngine) => until(e, () => e.state.frames.some((f) => f.kind === "action"));
const resolved = (e: VtesEngine) => until(e, () => e.state.frames.length === 1);

function base(card: string, disciplines: Record<string, "basic" | "superior">, sect: MinionState["sect"] = "anarch") {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  for (const s of state.seats) { s.hand = []; s.library = []; }
  state.seats[0]!.hand = [{ id: "a", name: card }];
  state.seats[0]!.library = [{ id: "f1", name: "Sermon of Caine" }, { id: "f2", name: "Sermon of Caine" }];
  Object.assign(v1(state), { capacity: 8, blood: 5, sect, disciplines, locked: false });
  return state;
}
const plays = (e: VtesEngine, card: string) => ids(e).filter((i) => i.startsWith(`play:${card}:`));

describe("Undue Influence (102067)", () => {
  const NAME = "Undue Influence";
  function game(disc: Record<string, "basic" | "superior">, mine: Array<[string, number, number]> = [["U1", 3, 0]],
    theirs: Array<[string, number, number]> = [], sect: MinionState["sect"] = "anarch") {
    const state = base(NAME, disc, sect);
    for (const [id, capacity, counters] of mine) {
      state.seats[0]!.uncontrolled.push({ card: makeMinion(id, "Alice", { capacity, blood: 0 }), counters });
    }
    for (const [id, capacity, counters] of theirs) {
      state.seats[1]!.uncontrolled.push({ card: makeMinion(id, "Bob", { capacity, blood: 0 }), counters });
    }
    return new VtesEngine(state, testRegistry);
  }
  const all = { chi: "basic", pre: "basic", qui: "basic" } as const;

  it("requires an Anarch (positive control: the same vampire as an Anarch)", () => {
    expect(plays(game(all, [["U1", 3, 0]], [["B1", 5, 2]], "camarilla"), NAME)).toEqual([]);
    expect(plays(game(all, [["U1", 3, 0]], [["B1", 5, 2]]), NAME).length).toBeGreaterThan(0);
  });

  it("LSJ 20060623: cannot be played with no vampire in the uncontrolled region", () => {
    expect(plays(game(all, [], [["B1", 5, 2]]), NAME)).toEqual([]);
  });

  it("offers every version under its own option id", () => {
    const offered = plays(game(all, [["U1", 3, 0]], [["B1", 5, 2]]), NAME);
    expect(new Set(offered).size).toBe(offered.length);
    for (const d of [":chi:", ":pre:", ":qui:"]) expect(offered.some((i) => i.includes(d))).toBe(true);
  });

  it("LSJ 20011204-3: each version needs only its own Discipline", () => {
    const e = game({ qui: "basic" }, [["U1", 3, 0]], [["B1", 5, 2]]);
    expect(plays(e, NAME)).toHaveLength(1);
    expect(plays(game({ dom: "basic" }, [["U1", 3, 0]], [["B1", 5, 2]]), NAME)).toEqual([]);
  });

  it("[chi] moves 1 blood from another Methuselah's crypt card, directed at them, +1 stealth", () => {
    const e = game({ chi: "basic" }, [["U1", 3, 0]], [["B1", 5, 2], ["B2", 5, 0]]);
    const offered = plays(e, NAME);
    expect(offered.some((i) => i.includes("B1"))).toBe(true);
    // An empty source has nothing to move.
    expect(offered.some((i) => i.includes("B2"))).toBe(false);
    e.choose(offered.find((i) => i.includes("B1"))!);
    announced(e);
    const af = e.state.frames.find((f) => f.kind === "action");
    expect(af?.kind === "action" && af.directed && af.target === "Bob").toBe(true);
    expect(stealth(e)).toBe(1);
    resolved(e);
    expect(unc(e.state, 0, "U1")!.counters).toBe(1);
    expect(unc(e.state, 1, "B1")!.counters).toBe(1);
  });

  it("[chi] from your own uncontrolled card is undirected and never takes from itself", () => {
    const e = game({ chi: "basic" }, [["U1", 3, 1], ["U2", 4, 2]]);
    const offered = plays(e, NAME);
    // U1 ← U2 and U2 ← U1 only.
    expect(offered).toHaveLength(2);
    e.choose(offered.find((i) => i.indexOf("U1") < i.indexOf("U2"))!);
    announced(e);
    const af = e.state.frames.find((f) => f.kind === "action");
    expect(af?.kind === "action" && af.directed).toBe(false);
    resolved(e);
    expect(unc(e.state, 0, "U1")!.counters).toBe(2);
    expect(unc(e.state, 0, "U2")!.counters).toBe(1);
  });

  it("[chi] does not move a full chosen vampire to the ready region", () => {
    const e = game({ chi: "basic" }, [["U1", 2, 1]], [["B1", 5, 2]]);
    e.choose(plays(e, NAME)[0]!);
    resolved(e);
    expect(unc(e.state, 0, "U1")!.counters).toBe(2);
    expect(find(e.state, "U1")).toBeUndefined();
  });

  it("[pre] bleeds for 1 and adds 1 blood to the chosen vampire on success", () => {
    const e = game({ pre: "basic" }, [["U1", 3, 0]]);
    e.choose(plays(e, NAME)[0]!);
    announced(e);
    expect(stealth(e)).toBe(1);
    resolved(e);
    expect(e.state.seats[1]!.pool).toBe(9);
    expect(unc(e.state, 0, "U1")!.counters).toBe(1);
  });

  it("[pre] adds nothing when the bleed is blocked", () => {
    const e = game({ pre: "basic" }, [["U1", 3, 0]]);
    Object.assign(find(e.state, "W")!, { locked: false });
    e.choose(plays(e, NAME)[0]!);
    // +1 stealth: a plain block fails, so give the blocker intercept.
    find(e.state, "W")!.attached.push({
      card: { id: "int", name: "Intercept" }, tags: [], statics: { intercept: 2 },
    } as never);
    until(e, () => ids(e).includes("block:W"));
    e.choose("block:W");
    resolved(e);
    expect(e.state.seats[1]!.pool).toBe(10);
    expect(unc(e.state, 0, "U1")!.counters).toBe(0);
  });

  it("[qui] adds 1 blood and leaves a vampire short of capacity where it is", () => {
    const e = game({ qui: "basic" }, [["U1", 3, 1]]);
    e.choose(plays(e, NAME)[0]!);
    announced(e);
    const af = e.state.frames.find((f) => f.kind === "action");
    expect(af?.kind === "action" && af.directed).toBe(false);
    resolved(e);
    expect(unc(e.state, 0, "U1")!.counters).toBe(2);
    expect(find(e.state, "U1")).toBeUndefined();
  });

  it("[qui] moves the vampire to the ready region when blood reaches capacity", () => {
    const e = game({ qui: "basic" }, [["U1", 2, 1]]);
    e.choose(plays(e, NAME)[0]!);
    resolved(e);
    expect(unc(e.state, 0, "U1")).toBeUndefined();
    expect(find(e.state, "U1")!.blood).toBe(2);
  });

  it("[qui] may choose an already-full vampire and moves it out", () => {
    const e = game({ qui: "basic" }, [["U1", 2, 2]]);
    e.choose(plays(e, NAME)[0]!);
    resolved(e);
    expect(find(e.state, "U1")!.blood).toBe(2);
  });
});

describe("Muricia's Call (101255)", () => {
  const NAME = "Muricia's Call";
  const library: Lib = [
    { id: "rs", name: "Raven Spy" }, { id: "sd", name: "Stone Dog" }, { id: "gr", name: "Ghoul Retainer" },
    { id: "f1", name: "Sermon of Caine" },
  ];
  const key = (pick: string) => `choice:${NAME}:a:searchHandOrLibraryPlay:${pick}`;
  function game(disc: Record<string, "basic" | "superior">, hand: Lib = [], lib: Lib = library) {
    const state = base(NAME, disc, "sabbat");
    state.seats[0]!.hand.push(...hand);
    // The top card is drawn to replace Muricia's Call as it is played.
    state.seats[0]!.library = [{ id: "top", name: "Sermon of Caine" }, ...lib.map((c) => ({ ...c }))];
    return new VtesEngine(state, testRegistry);
  }
  const choosing = (e: VtesEngine) => until(e, () => e.decision()!.options.some((o) => o.kind === "answerChoice"));
  const retainer = (s: GameState) => v1(s).attached.find((p) => p.card.name === "Raven Spy");
  /** Announce the version, resolve to the search, take `pick`, finish. */
  function run(e: VtesEngine, part: string, pick: string) {
    e.choose(plays(e, NAME).find((i) => i.includes(part))!);
    choosing(e);
    const id = ids(e).find((i) => i.startsWith(key(pick)))!;
    expect(id).toBeDefined();
    e.choose(id);
    resolved(e);
  }

  it("is offered only with Animalism; the combo versions need Spiritus too", () => {
    expect(plays(game({ spi: "superior" }), NAME)).toEqual([]);
    expect(plays(game({ ani: "basic" }), NAME)).toHaveLength(1);
    expect(plays(game({ ani: "basic", spi: "basic" }), NAME)).toHaveLength(2);
    expect(plays(game({ ani: "superior", spi: "superior" }), NAME)).toHaveLength(3);
    expect(plays(game({ ani: "superior", spi: "basic" }), NAME).some((i) => i.includes(":superior:"))).toBe(false);
  });

  it("G00132: an employ action, so a vampire who cannot employ retainers cannot take it", () => {
    const state = base(NAME, { ani: "basic" }, "sabbat");
    v1(state).attached.push({
      card: { id: "V1", name: "V1" }, tags: [], statics: { cannotBeEquipped: { retainers: true } },
    } as never);
    expect(plays(new VtesEngine(state, testRegistry), NAME)).toEqual([]);
    expect(plays(game({ ani: "basic" }), NAME)).toHaveLength(1);
  });

  it("LSJ 20100303: offered even with no retainer to find; +1 stealth", () => {
    const e = game({ ani: "basic" }, [], [{ id: "f1", name: "Sermon of Caine" }]);
    e.choose(plays(e, NAME)[0]!);
    announced(e);
    expect(stealth(e)).toBe(1);
    choosing(e);
    expect(ids(e)).toEqual([key("none")]);
    e.choose(key("none"));
    resolved(e);
    expect(e.state.eventLog.some((x) => x.type === "LibraryShuffled" && x.seat === "Alice")).toBe(true);
  });

  it("searches the LIBRARY only, for retainers that require Animalism", () => {
    const e = game({ ani: "basic" }, [{ id: "hs", name: "Raven Spy" }]);
    e.choose(plays(e, NAME)[0]!);
    choosing(e);
    const picks = ids(e);
    expect(picks.some((i) => i.startsWith(key("rs")))).toBe(true);
    for (const other of ["hs", "sd", "gr", "f1"]) expect(picks.some((i) => i.startsWith(key(other)))).toBe(false);
  });

  it("TOM 19960130: it is an employ action; [ani] employs at cost with no extra life and no unlock", () => {
    const e = game({ ani: "basic" });
    expect(testRegistry[NAME]!.extraActionTypes?.("basic", "ani")).toContain("retainer");
    const blood = v1(e.state).blood;
    run(e, ":basic:", "rs");
    expect(retainer(e.state)!.life).toBe(1);
    expect(v1(e.state).blood).toBe(blood - testRegistry["Raven Spy"]!.bloodCost);
    expect(e.state.seats[0]!.library.some((c) => c.id === "rs")).toBe(false);
    expect(v1(e.state).locked).toBe(true);
    expect(e.state.eventLog.some((x) => x.type === "LibraryShuffled")).toBe(true);
  });

  it("[ani][spi] gives the retainer an additional life, still no unlock", () => {
    const e = game({ ani: "basic", spi: "basic" });
    run(e, "anispi", "rs");
    expect(retainer(e.state)!.life).toBe(2);
    until(e, () => e.state.eventLog.some((x) => x.type === "TurnBegan"));
    expect(e.state.eventLog.filter((x) => x.type === "MinionUnlocked" && x.minion === "V1")).toHaveLength(0);
  });

  it("[ANI][SPI] adds the life and unlocks the actor at the end of the turn, not before", () => {
    const e = game({ ani: "superior", spi: "superior" });
    run(e, ":superior:", "rs");
    expect(retainer(e.state)!.life).toBe(2);
    expect(v1(e.state).locked).toBe(true);
    until(e, () => e.state.eventLog.some((x) => x.type === "TurnBegan"));
    expect(v1(e.state).locked).toBe(false);
  });

  it("G00132: counts as a successful employ action (Szechenyi Jolán unlocks at the next discard phase)", () => {
    const e = game({ ani: "basic" });
    const card = "Szechenyi Jolán, Mother of Horrors (G3)";
    v1(e.state).attached.push({ card: { id: "V1", name: card }, tags: [], statics: {} } as never);
    run(e, ":basic:", "rs");
    expect(v1(e.state).locked).toBe(true);
    until(e, () => e.state.eventLog.some((x) => x.type === "TurnBegan"));
    expect(v1(e.state).locked).toBe(false);
    // Control: without the ability the same vampire stays locked.
    const plain = game({ ani: "basic" });
    run(plain, ":basic:", "rs");
    until(plain, () => plain.state.eventLog.some((x) => x.type === "TurnBegan"));
    expect(v1(plain.state).locked).toBe(true);
  });

  it("LSJ 20080803: the vampire picks the retainer's version by their own Disciplines", () => {
    const low = game({ ani: "basic" });
    low.choose(plays(low, NAME)[0]!);
    choosing(low);
    expect(ids(low).some((i) => i === key("rs:superior"))).toBe(false);
    const high = game({ ani: "superior" });
    run(high, ":basic:", "rs:superior");
    expect(retainer(high.state)!.life).toBe(2);
  });
});

describe("Falcon's Eye (100694) — [spi superior] rulings", () => {
  function game(tweak?: (s: GameState) => void) {
    const state = base("Sermon of Caine", {});
    state.seats[0]!.hand = [];
    state.seats[2]!.hand = [{ id: "fe", name: "Falcon's Eye" }, { id: "fe2", name: "Falcon's Eye" }];
    Object.assign(find(state, "N")!, { disciplines: { spi: "superior" }, locked: false });
    tweak?.(state);
    const e = new VtesEngine(state, testRegistry);
    e.choose("bleed:V1");
    return e;
  }
  /** Walk the action to its end; how many times was Carol offered the card? */
  function walk(e: VtesEngine, take: boolean) {
    let offers = 0;
    let played = 0;
    for (let i = 0; i < 120 && e.state.frames.length > 1; i++) {
      const dp = e.decision()!;
      const o = dp.options.find((x) => x.id.startsWith("play:Falcon's Eye:superior"));
      if (o) offers++;
      if (o && take && played === 0) { played++; e.choose(o.id); continue; }
      const q = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ??
        dp.options.find((x) => x.id === "strike:hand") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
      e.choose(q.id);
    }
    return { offers, played };
  }

  it("RTR 19950413 / LSJ 20020112 / RTR 20020501: lifts who may block, not a vampire's own inability to block", () => {
    expect(walk(game(), false).offers).toBeGreaterThan(0);
    // A Seduction-style "cannot block this action" mark on the action is kept.
    const barred = game();
    const af = barred.state.frames.find((f) => f.kind === "action");
    if (af?.kind !== "action") throw new Error("no action");
    af.blockRestrictions.cannotBlock.push("N");
    expect(walk(barred, false).offers).toBe(0);
    // Blood Bond: "cannot block this acting vampire".
    const bonded = game((s) => {
      find(s, "N")!.attached.push({
        card: { id: "bb", name: "Blood Bond" }, tags: [], linkedMinion: "V1", statics: { cannotBlockLinked: true },
      } as never);
    });
    expect(walk(bonded, false).offers).toBe(0);
  });

  it("LSJ 20020112: a decision not to block stands — offered only while blocks are still being declared", () => {
    const e = game();
    const steps: string[] = [];
    for (let i = 0; i < 120 && e.state.frames.length > 1; i++) {
      const dp = e.decision()!;
      const f = e.state.frames.find((x) => x.kind === "action");
      if (f?.kind === "action" && dp.options.some((x) => x.id.startsWith("play:Falcon's Eye:superior"))) steps.push(f.step);
      const q = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
      e.choose(q.id);
    }
    expect(steps.length).toBeGreaterThan(0);
    expect(steps.every((s) => s === "A")).toBe(true);
    expect(e.state.seats[1]!.pool).toBe(9);
  });

  it("LSJ 20030227: one card is one block attempt, even when that attempt fails", () => {
    // V1 has +1 stealth, so the attempt fails and the action goes on.
    const e = game((s) => {
      find(s, "V1")!.attached.push({ card: { id: "st", name: "Stealth" }, tags: [], statics: { stealth: 1 } } as never);
    });
    expect(walk(e, true).played).toBe(1);
    const attempts = e.state.eventLog.filter((x) => x.type === "BlockDeclared" && x.blocker === "N");
    expect(attempts).toHaveLength(1);
    expect(e.state.seats[1]!.pool).toBe(9);
  });
});

describe("Psychomachia (101511) — [pre] rulings", () => {
  function blocked() {
    const state = base("Psychomachia", { pre: "basic" });
    Object.assign(find(state, "W")!, { capacity: 5, blood: 4, locked: false });
    const e = new VtesEngine(state, testRegistry);
    e.choose("bleed:V1");
    until(e, () => ids(e).includes("block:W"));
    e.choose("block:W");
    until(e, () => e.decision()!.seat === "Alice" && plays(e, "Psychomachia").length > 0);
    e.choose(plays(e, "Psychomachia")[0]!);
    resolved(e);
    return e;
  }

  it("LSJ 20030902-1: the blocker is not locked", () => {
    const e = blocked();
    expect(v1(e.state).locked).toBe(false);
    expect(find(e.state, "W")!.locked).toBe(false);
  });

  it("RTR 20020501 / LSJ 20070709: the action reached resolution, so it cannot be repeated (NRA)", () => {
    // An action card (rulebook: "the same action card ... once each turn"),
    // with a second copy in hand so only NRA can withhold it.
    const state = base("Psychomachia", { pre: "basic", qui: "basic" });
    Object.assign(find(state, "W")!, { capacity: 5, blood: 4, locked: false });
    state.seats[0]!.hand.push({ id: "u1", name: "Undue Influence" }, { id: "u2", name: "Undue Influence" });
    state.seats[0]!.uncontrolled.push({ card: makeMinion("U1", "Alice", { capacity: 5, blood: 0 }), counters: 0 });
    const e = new VtesEngine(state, testRegistry);
    e.choose(plays(e, "Undue Influence").find((i) => i.includes(":qui:"))!);
    until(e, () => ids(e).includes("block:W"));
    e.choose("block:W");
    // The action is at +1 stealth: give the blocker the intercept to reach it.
    find(e.state, "W")!.attached.push({ card: { id: "int", name: "Intercept" }, tags: [], statics: { intercept: 2 } } as never);
    until(e, () => e.decision()!.seat === "Alice" && plays(e, "Psychomachia").length > 0);
    e.choose(plays(e, "Psychomachia")[0]!);
    resolved(e);
    expect(v1(e.state).locked).toBe(false);
    expect(ids(e)).toContain("bleed:V1");
    expect(e.state.seats[0]!.hand.some((c) => c.name === "Undue Influence")).toBe(true);
    expect(plays(e, "Undue Influence")).toEqual([]);
  });
});
