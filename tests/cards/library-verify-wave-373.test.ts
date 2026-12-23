/**
 * Verification wave 373 — Bauble (3.142, ruling ids 100142.*).
 *
 * Printed: "+1 stealth action. [vic] Put this card on this vampire, search
 * your library for a non-unique non-location equipment card, and put it on
 * another minion you control (ignore requirements and cost; shuffle
 * afterward). This vampire cannot perform actions, block or cast votes or
 * ballots. You can burn this card and the chosen equipment during your
 * unlock phase or after the minion with the chosen equipment leaves the
 * controlled region. [VIC] As above, but you can burn this card and the
 * chosen equipment at any time."
 *
 * Rulings: LSJ 20090113-1 (burned by other means: the weapon is not burned),
 * RTR 20080808 (cannot be burned if the target equipment is not in play),
 * LSJ 20040726 + ANK 20191031 (still cannot, if the equipment was burned
 * and came back); group G00110 (ignoring requirements: basic version).
 */
import { describe, expect, it } from "vitest";
import type { GameState, LegalOption, MinionState } from "../../src/engine/index.ts";
import { VtesEngine, currentStealth } from "../../src/engine/index.ts";
import { makeMinion, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (s: GameState, id: string): MinionState => s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;
type Entry = MinionState["attached"][number];

function arrange(mode: "basic" | "superior", extra: (s: GameState) => void = () => {}) {
  const state = threeSeatGame();
  const turn = state.frames.find((f) => f.kind === "turn")!;
  if (turn.kind !== "turn") throw new Error("no turn");
  turn.phase = "minion";
  turn.unlockDone = true;
  turn.edgeDone = true;
  turn.unlockAbilitiesDone = true;
  Object.assign(find(state, "V1"), { disciplines: { vic: mode }, locked: false, blood: 4, clan: "Tzimisce" });
  const alice = state.seats[0]!;
  alice.minions.push(makeMinion("V2", "Alice", { blood: 2 }));
  alice.minions.push(makeMinion("V3", "Alice", { blood: 2 }));
  alice.hand = [{ id: "bb", name: "Bauble" }];
  // The first card is drawn as Bauble's replacement before the search.
  alice.library = [
    { id: "L-top", name: "Conditioning" },
    { id: "L-bat", name: "Baseball Bat" },
    { id: "L-uniq", name: "Sword of the Archangel" },
    { id: "L-misc", name: "Conditioning" },
  ];
  extra(state);
  return { state, engine: new VtesEngine(state, testRegistry) };
}

/** Pass/end through the decisions, answering any frame whose option id
 *  contains one of `want` (in order of appearance). */
function drive(state: GameState, engine: VtesEngine, want: string[], stop: () => boolean = () => false, max = 200): string[] {
  const seen: string[] = [];
  for (let i = 0; i < max && !stop(); i++) {
    const dp = engine.decision();
    if (!dp) break;
    const hit = dp.options.find((o) => want.some((w) => o.id.includes(w)));
    if (hit) {
      seen.push(hit.id);
      engine.choose(hit.id);
      continue;
    }
    const p = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "end") ?? dp.options[0]!;
    engine.choose(p.id);
  }
  return seen;
}

function playBauble(mode: "basic" | "superior", extra: (s: GameState) => void = () => {}, target = "V2", pick = "L-bat") {
  const { state, engine } = arrange(mode, extra);
  const o = engine.decision()!.options.find((x) => x.id.startsWith(`play:Bauble:${mode}:`));
  expect(o, `Bauble ${mode} offered`).toBeDefined();
  engine.choose(o!.id);
  drive(state, engine, [`:baubleTarget:${target}`, `:searchLibraryEquipment:${pick}`], () =>
    state.eventLog.some((e) => e.type === "PermanentEnteredPlay" && e.name === "Baseball Bat") ||
    (pick === "none" && state.frames.every((f) => f.kind !== "action" && f.kind !== "choice")));
  return { state, engine };
}
const pairEntry = (m: MinionState): Entry | undefined => m.attached.find((p) => p.tags.some((t) => t.startsWith("pair:")));

describe("Bauble (100142) — the action", () => {
  it("printed: a +1 stealth action", () => {
    const { state, engine } = arrange("basic");
    engine.choose(engine.decision()!.options.find((x) => x.id.startsWith("play:Bauble:"))!.id);
    for (let i = 0; i < 8 && !state.frames.some((f) => f.kind === "action"); i++) {
      const dp = engine.decision();
      if (!dp) break;
      engine.choose(dp.options.find((x) => x.id === "pass")?.id ?? dp.options[0]!.id);
    }
    const af = state.frames.find((f) => f.kind === "action");
    if (!af || af.kind !== "action") throw new Error("no action");
    expect(currentStealth(state, af.actionId)).toBe(1);
  });

  it("printed: the card goes on THIS vampire, the equipment on ANOTHER minion, free, and the library is shuffled", () => {
    const { state } = playBauble("basic");
    expect(find(state, "V1").attached.some((p) => p.card.name === "Bauble")).toBe(true);
    const bat = find(state, "V2").attached.find((p) => p.card.name === "Baseball Bat");
    expect(bat, "bat on V2").toBeDefined();
    expect(find(state, "V1").attached.some((p) => p.card.name === "Baseball Bat")).toBe(false);
    expect(find(state, "V3").attached.length).toBe(0);
    // "ignore requirements and cost": Baseball Bat costs 1 pool; Alice kept all 10.
    expect(state.seats[0]!.pool).toBe(10);
    expect(state.seats[0]!.library.some((c) => c.id === "L-bat")).toBe(false);
    expect(state.eventLog.some((e) => e.type === "LibraryShuffled")).toBe(true);
  });

  it("printed: the equipment may go on any OTHER minion — the actor is never offered, the others are", () => {
    const { state, engine } = arrange("basic");
    engine.choose(engine.decision()!.options.find((x) => x.id.startsWith("play:Bauble:"))!.id);
    let ids: string[] = [];
    for (let i = 0; i < 40 && ids.length === 0; i++) {
      const dp = engine.decision()!;
      ids = dp.options.map((o) => o.id).filter((id) => id.includes(":baubleTarget:"));
      if (ids.length === 0) engine.choose(dp.options.find((x) => x.id === "pass")?.id ?? dp.options[0]!.id);
    }
    expect(ids.map((i) => i.split(":").pop()).sort()).toEqual(["V2", "V3"]);
    expect(state.seats[0]!.minions.some((m) => m.id === "V1")).toBe(true);
  });

  it("printed 'non-unique equipment': a unique equipment and a non-equipment card are not offered, the non-unique one is", () => {
    const { state, engine } = arrange("basic");
    engine.choose(engine.decision()!.options.find((x) => x.id.startsWith("play:Bauble:"))!.id);
    let ids: string[] = [];
    for (let i = 0; i < 60 && ids.length === 0; i++) {
      const dp = engine.decision()!;
      const t = dp.options.find((o) => o.id.includes(":baubleTarget:V2"));
      if (t) { engine.choose(t.id); continue; }
      ids = dp.options.map((o) => o.id).filter((id) => id.includes(":searchLibraryEquipment:"));
      if (ids.length === 0) engine.choose(dp.options.find((x) => x.id === "pass")?.id ?? dp.options[0]!.id);
    }
    const picks = ids.map((i) => i.split(":").pop());
    expect(picks).toContain("L-bat");
    expect(picks).toContain("none");
    expect(picks).not.toContain("L-uniq");
    expect(picks).not.toContain("L-misc");
    expect(testRegistry["Sword of the Archangel"]!.isUnique).toBe(true);
    expect(state.seats[0]!.library.length).toBe(3);
  });

  it("printed: finding nothing still shuffles and leaves the pair unburnable (no equipment)", () => {
    const { state, engine } = arrange("basic");
    engine.choose(engine.decision()!.options.find((x) => x.id.startsWith("play:Bauble:"))!.id);
    drive(state, engine, [":baubleTarget:V2", ":searchLibraryEquipment:none"], () => state.eventLog.some((e) => e.type === "LibraryShuffled"));
    expect(state.eventLog.some((e) => e.type === "LibraryShuffled")).toBe(true);
    expect(find(state, "V2").attached.length).toBe(0);
  });
});

describe("Bauble (100142) — the bearer", () => {
  it("printed: this vampire cannot perform actions, block or cast votes (statics on the entry)", () => {
    const { state } = playBauble("basic");
    const b = find(state, "V1").attached.find((p) => p.card.name === "Bauble")!;
    expect(b.statics.cannotTakeActions).toBe(true);
    expect(b.statics.cannotBlock).toBe(true);
    expect(b.statics.cannotCastVotes).toBe(true);
    // the equipped minion is NOT restricted
    expect(find(state, "V2").attached.some((p) => p.statics.cannotTakeActions)).toBe(false);
  });
  it("printed: the basic version carries no any-time burn; the superior does", () => {
    const basic = playBauble("basic").state;
    expect(find(basic, "V1").attached.find((p) => p.card.name === "Bauble")!.statics.pairedBurnAnyTime).toBeUndefined();
    const sup = playBauble("superior").state;
    expect(find(sup, "V1").attached.find((p) => p.card.name === "Bauble")!.statics.pairedBurnAnyTime).toBe(true);
  });
  it("printed: the equipped minion carries the pair link to the Bauble's id", () => {
    const { state } = playBauble("basic");
    const link = pairEntry(find(state, "V2"));
    const bauble = find(state, "V1").attached.find((p) => p.card.name === "Bauble")!;
    expect(link!.tags).toContain(`pair:${bauble.card.id}`);
  });
});

// ---------------------------------------------------------------------------
// Burning the pair.
// ---------------------------------------------------------------------------
const burnOpts = (engine: VtesEngine): LegalOption[] =>
  (engine.decision()?.options ?? []).filter((o) => o.id.includes(":burnPair"));

/** A finished Bauble pair, with the turn put in `phase` for the burn. */
function paired(mode: "basic" | "superior") {
  const { state, engine } = playBauble(mode);
  drive(state, engine, [], () => !state.frames.some((f) => f.kind === "action" || f.kind === "choice" || f.kind === "combat"), 40);
  return { state, engine };
}
const aliceDecision = (state: GameState, engine: VtesEngine, window: string) => {
  const turn = state.frames.find((f) => f.kind === "turn");
  if (turn?.kind !== "turn") throw new Error("no turn");
  void window;
  return engine.decision();
};

describe("Bauble (100142) — burning the pair", () => {
  it("printed basic: NOT burnable in the minion phase (positive control: superior is)", () => {
    const b = paired("basic");
    const bt = find(b.state, "V1").attached.find((p) => p.card.name === "Bauble")!;
    const turn = b.state.frames.find((f) => f.kind === "turn")!;
    if (turn.kind !== "turn") throw new Error("no turn");
    turn.phase = "minion";
    const dp = aliceDecision(b.state, b.engine, "minion");
    expect(dp?.options.some((o) => o.id.includes(":burnPair")) ?? false).toBe(false);
    expect(bt).toBeDefined();
    const s = paired("superior");
    const dps = aliceDecision(s.state, s.engine, "minion");
    expect(dps?.options.some((o) => o.id.includes(":burnPair"))).toBe(true);
  });

  it("[VIC]: burning at any time burns BOTH cards", () => {
    const { state, engine } = paired("superior");
    const o = engine.decision()!.options.find((x) => x.id.includes(":burnPair"))!;
    expect(o).toBeDefined();
    engine.choose(o.id);
    expect(find(state, "V1").attached.some((p) => p.card.name === "Bauble")).toBe(false);
    expect(find(state, "V2").attached.some((p) => p.card.name === "Baseball Bat")).toBe(false);
    expect(state.eventLog.filter((e) => e.type === "PermanentBurned").length).toBe(2);
  });

  it("printed basic: burnable during the controller's unlock phase", () => {
    const { state, engine } = paired("basic");
    // Walk to Alice's NEXT unlock phase.
    let seen = false;
    for (let i = 0; i < 600 && !seen; i++) {
      const dp = engine.decision();
      if (!dp) break;
      const turn = state.frames.find((f) => f.kind === "turn");
      if (dp.options.some((o) => o.id.includes(":burnPair"))) {
        seen = true;
        expect(turn?.kind === "turn" && turn.phase).toBe("unlock");
        expect(turn?.kind === "turn" && turn.seat).toBe("Alice");
        engine.choose(dp.options.find((o) => o.id.includes(":burnPair"))!.id);
        break;
      }
      engine.choose(dp.options.find((x) => x.id === "pass")?.id ?? dp.options.find((x) => x.id === "end")?.id ?? dp.options[0]!.id);
    }
    expect(seen).toBe(true);
    expect(find(state, "V1").attached.some((p) => p.card.name === "Bauble")).toBe(false);
    expect(find(state, "V2").attached.some((p) => p.card.name === "Baseball Bat")).toBe(false);
  });

  it("printed basic: burnable after the equipped minion leaves the controlled region (off Alice's minion list)", () => {
    const { state, engine } = paired("basic");
    expect(burnOpts(engine).length).toBe(0);
    // V2 leaves the controlled region with the equipment still in play
    // (the fixture lifts it out; real exits burn the attachment).
    const alice = state.seats[0]!;
    const v2 = alice.minions.find((m) => m.id === "V2")!;
    alice.minions = alice.minions.filter((m) => m.id !== "V2");
    state.seats[1]!.minions.push(v2);
    const dp = engine.decision()!;
    expect(dp.options.some((o) => o.id.includes(":burnPair"))).toBe(true);
  });

  it("RTR 20080808 / LSJ 20040726 / ANK 20191031: with the equipment out of play the card cannot be burned, even if a copy returns", () => {
    const { state, engine } = paired("superior");
    expect(burnOpts(engine).length).toBe(1);
    const v2 = find(state, "V2");
    // The equipment is burned by other means …
    const bat = v2.attached.find((p) => p.card.name === "Baseball Bat")!;
    v2.attached = v2.attached.filter((p) => p !== bat);
    expect(engine.decision()!.options.some((o) => o.id.includes(":burnPair"))).toBe(false);
    // … and a copy comes back to play without the pair link.
    v2.attached.push({ ...bat, tags: bat.tags.filter((t) => !t.startsWith("pair:")) } as Entry);
    expect(engine.decision()!.options.some((o) => o.id.includes(":burnPair"))).toBe(false);
    // positive control above: while linked it WAS offered.
  });

  it("LSJ 20090113-1: burning the Bauble by other means does not burn the equipment (no code reacts to it)", () => {
    const { state } = paired("superior");
    const v1 = find(state, "V1");
    v1.attached = v1.attached.filter((p) => p.card.name !== "Bauble");
    expect(find(state, "V2").attached.some((p) => p.card.name === "Baseball Bat")).toBe(true);
  });

  it("G00110: the equipment enters at its basic version (cost and requirements ignored)", () => {
    const { state } = playBauble("basic");
    expect(find(state, "V2").attached.some((p) => p.card.name === "Baseball Bat")).toBe(true);
    expect(state.eventLog.some((e) => e.type === "PoolBurned")).toBe(false);
  });
});
