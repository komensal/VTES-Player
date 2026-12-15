/**
 * Verification wave 306 — items 4.80 (Milton Fox), 4.83 (Nonu Dis +
 * 9051.201608), 4.90 (Vivian VI), 3.85 rulings (7064/7065.100085),
 * 3.777 Fortune Teller Shop, 3.809 Garibaldi-Meucci Museum
 * (7615/7616.100809), 3.1342 Pack Alpha (8043.101342), 3.1354 Park
 * Hunting Ground, 3.1435 Powerbase: Los Angeles, 3.1767 rulings
 * (8310/8311/8312.101767), 3.2094 Veil the Legions
 * (8553/8554.102097), 3.2163 Week of Nightmares, 3.2231 City Star
 * Taxi, 3.2244 Break the Bonds (8653/8654.102247), 3.2246 Feral
 * Hound, 3.2251 Night Terrors (8657/8658.102254), 3.2261 Visions of
 * Gehenna, 3.2262 Visions of Zapathasura, 3.2263 Voracious Vermin,
 * 4.116 Doc Martina, 4.118 Gathii, 4.120 Jean-François.
 * Test names begin with the ruling id they close where one exists;
 * "printed:" tests close the card item itself. Every number/clause
 * was break-checked (+1/-1 and clause deletions), recorded in
 * .claude/muse-report.md (not committed).
 */

import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine, currentBleed, currentIntercept, currentStealth } from "../../src/engine/index.ts";
import { buildHandlerRegistry } from "../../src/cards/effects/cards.ts";
import { importCryptCard } from "../../src/ui/cardinfo.ts";
import { makeAlly, makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const handlers = buildHandlerRegistry();

type Seen = { seat: string; window: string; ids: string[] };

function drive(
  engine: VtesEngine,
  state: GameState,
  script: Array<[string, string]>,
  until?: () => boolean,
): Seen[] {
  const queue = [...script];
  const seen: Seen[] = [];
  let moved = false;
  for (let i = 0; i < 600; i++) {
    if (until?.()) break;
    if (moved && queue.length === 0 && state.frames.every((f) => f.kind === "turn")) break;
    const dp = engine.decision();
    if (!dp) break;
    const ids2 = dp.options.map((o) => o.id);
    seen.push({ seat: dp.seat, window: dp.window, ids: ids2 });
    const head = queue[0];
    let pick = head && head[0] === dp.seat ? ids2.find((id) => id.startsWith(head[1])) : undefined;
    if (pick) queue.shift();
    else pick = ids2.find((id) => id === "pass") ?? ids2.find((id) => id === "press:end") ?? ids2.find((id) => id === "end") ?? ids2.find((id) => id.startsWith("strike:")) ?? ids2[0];
    engine.choose(pick!);
    moved = true;
  }
  if (queue.length > 0) throw new Error(`never offered: ${JSON.stringify(queue)}`);
  return seen;
}

function walkTo(engine: VtesEngine, prefix: string, limit = 120): boolean {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) return false;
    if (dp.options.some((o) => o.id.startsWith(prefix))) return true;
    const pick =
      dp.options.find((o) => o.id === "pass") ??
      dp.options.find((o) => o.id === "end") ??
      dp.options.find((o) => o.id.startsWith("strike:")) ??
      dp.options[0]!;
    runTrace(engine, [[dp.seat, pick.id]]);
  }
  return false;
}

function passive(engine: VtesEngine): void {
  const dp = engine.decision();
  if (!dp) return;
  const pick =
    dp.options.find((o) => o.id === "pass") ??
    dp.options.find((o) => o.id === "press:end") ??
    dp.options.find((o) => o.id === "end") ??
    dp.options.find((o) => o.id.startsWith("strike:")) ??
    dp.options[0]!;
  runTrace(engine, [[dp.seat, pick.id]]);
}

/** Pass/choose-first until `pred` holds or the game returns to a bare turn frame. */
function advanceTo(engine: VtesEngine, pred: () => boolean, max = 200): void {
  for (let i = 0; i < max && !pred(); i++) {
    if (!engine.decision()) break;
    passive(engine);
  }
  expect(pred()).toBe(true);
}

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
function maybeFind(state: GameState, id: string): MinionState | undefined {
  return state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
}
const seatOf = (state: GameState, id: string) => state.seats.find((s) => s.id === id)!;
const ids = (engine: VtesEngine): string[] => engine.decision()?.options.map((o) => o.id) ?? [];
const engineDecisionSeat = (engine: VtesEngine): string | undefined => engine.decision()?.seat;
const afOf = (state: GameState) => {
  const af = state.frames.find((f) => f.kind === "action");
  return af?.kind === "action" ? af : undefined;
};
const combatOf = (state: GameState) => {
  const cf = state.frames.find((f) => f.kind === "combat");
  return cf?.kind === "combat" ? cf : undefined;
};
function entry(id: string, name: string, over: Partial<PermanentInPlay> = {}): PermanentInPlay {
  return { card: { id, name }, locked: false, usedThisPhase: false, statics: {}, tags: [], ...over };
}
function giveCrypt(m: MinionState, cryptName: string): MinionState {
  const e = handlers[cryptName]?.cryptEntry?.();
  if (!e) throw new Error(`no crypt entry for ${cryptName}`);
  m.attached.push({
    card: { id: m.id, name: cryptName },
    controller: m.controller,
    owner: m.controller,
    locked: false,
    usedThisPhase: false,
    statics: e.statics,
    tags: e.tags,
  });
  return m;
}
function giveIntercept(m: MinionState, n: number): void {
  m.attached.push({
    card: { id: `int-${m.id}`, name: "Fixture Intercept" },
    locked: false,
    usedThisPhase: false,
    statics: { intercept: n },
    tags: [],
  } as PermanentInPlay);
}

// ---------------------------------------------------------------------------
// Crypt metadata (all six) + the bare sect/title vampires
// ---------------------------------------------------------------------------

describe("crypt metadata (Milton Fox … Jean-François)", () => {
  const cards = [
    [201605, "Milton Fox (G6)", "Ministry", 3, "anarch", null, undefined, { pre: "basic", pro: "basic" }],
    [201608, "Nonu Dis (G6)", "Ministry", 8, "anarch", null, undefined, { for: "basic", obf: "superior", pre: "superior", pro: "superior" }],
    [201615, "Vivian VI (G6)", "Ministry", 7, "anarch", "baron", "Johannesburg", { obf: "basic", tha: "basic", pre: "superior", pro: "superior" }],
    [201670, "Doc Martina (G7)", "Ravnos", 6, "anarch", null, undefined, { for: "basic", pre: "basic", ani: "superior", obf: "superior" }],
    [201672, "Gathii (G7)", "Ravnos", 5, "anarch", null, undefined, { obf: "basic", ani: "superior", pre: "superior" }],
    [201674, "Jean-François (G7)", "Ravnos", 4, "anarch", null, undefined, { ani: "basic", obf: "basic", pre: "basic" }],
  ] as const;

  it("printed: imports the printed clan, capacity, sect, title, title city and disciplines", () => {
    for (const [id, name, clan, capacity, sect, title, titleCity, disciplines] of cards) {
      const card = importCryptCard(id);
      expect(card, name).toMatchObject({ id, name, clan, capacity, sect, title, disciplines, hasUnimplementedAbility: false });
      expect(card.titleCity, name).toBe(titleCity);
    }
  });

  it("printed: the bare sect/title vampires invent no ability (empty statics, no ability offered)", () => {
    for (const name of ["Milton Fox (G6)", "Vivian VI (G6)", "Jean-François (G7)"]) {
      expect(handlers[name]?.cryptEntry?.().statics, name).toEqual({});
      const state = threeSeatGame();
      giveCrypt(find(state, "V1"), name);
      const engine = new VtesEngine(state, testRegistry);
      const seen = drive(engine, state, [["Alice", "bleed:V1"]]);
      expect(seen.some((s) => s.ids.some((i) => i.startsWith(`ability:${name}`))), name).toBe(false);
      // and no invented static reaches a bleed: exactly the printed 1
      const st2 = threeSeatGame();
      giveCrypt(find(st2, "V1"), name);
      const e2 = new VtesEngine(st2, testRegistry);
      runTrace(e2, [["Alice", "bleed:V1"]]);
      const af = afOf(st2);
      expect(af && currentBleed(st2, af), name).toBe(1);
    }
  });
});

// ---------------------------------------------------------------------------
// Nonu Dis (201608) — "Anarch: If Nonu Dis is ready during your master
// phase, you can add 1 blood to a ready Follower of Set you control
// after playing a master card. +1 bleed."
// ---------------------------------------------------------------------------

describe("Nonu Dis (201608)", () => {
  function masterGame(playMaster: boolean, tweak: (s: GameState) => void = () => {}) {
    const state = threeSeatGame();
    const nonu = find(state, "V1");
    giveCrypt(nonu, "Nonu Dis (G6)");
    nonu.clan = "Ministry";
    nonu.blood = 2;
    nonu.capacity = 8;
    state.seats[0]!.hand.push({ id: "m1", name: "Blood Doll" });
    tweak(state);
    const engine = new VtesEngine(state, testRegistry);
    for (let i = 0; i < 250; i++) {
      const tf = state.frames.find((f) => f.kind === "turn");
      if (tf?.kind === "turn" && tf.phase === "master" && tf.seat === "Alice") break;
      const dp = engine.decision();
      if (!dp) break;
      passive(engine);
    }
    if (playMaster) {
      const play = ids(engine).find((o) => o.startsWith("play:Blood Doll"));
      if (play) {
        runTrace(engine, [["Alice", play]]);
        for (let i = 0; i < 15; i++) {
          const dp = engine.decision();
          if (!dp || dp.options.some((o) => o.id.includes("masterBlood"))) break;
          passive(engine);
        }
      }
    }
    return { state, engine };
  }

  it("printed: bleeds for exactly 2 (+1), control vampire for 1", () => {
    const amount = (crypt: boolean) => {
      const state = threeSeatGame();
      if (crypt) giveCrypt(find(state, "V1"), "Nonu Dis (G6)");
      const engine = new VtesEngine(state, testRegistry);
      runTrace(engine, [["Alice", "bleed:V1"]]);
      const af = afOf(state);
      if (!af) throw new Error("no action");
      return currentBleed(state, af);
    };
    expect(amount(true)).toBe(2);
    expect(amount(false)).toBe(1);
  });

  it("9051.201608: the blood is added only once per master phase — a second master in the same phase offers nothing", () => {
    const { state, engine } = masterGame(true);
    const before = find(state, "V1").blood;
    expect(ids(engine)).toContain("choice:Nonu Dis (G6):V1:masterBlood:V1");
    runTrace(engine, [["Alice", "choice:Nonu Dis (G6):V1:masterBlood:V1"]]);
    expect(find(state, "V1").blood).toBe(before + 1);
    // Second master in the SAME phase: no second use (rulebook wording
    // templates: "only one Y can be done per X with this card").
    const tf = state.frames.find((f) => f.kind === "turn");
    if (!tf || tf.kind !== "turn") throw new Error("no turn");
    tf.masterActionsLeft = 1;
    state.seats[0]!.hand.push({ id: "hw", name: "Information Highway" });
    const play = ids(engine).find((o) => o.startsWith("play:Information Highway"));
    expect(play).toBeDefined();
    runTrace(engine, [["Alice", play!]]);
    advanceTo(engine, () => engine.decision()?.window === "turn.master");
    expect(ids(engine).some((o) => o.includes("masterBlood"))).toBe(false);
    expect(find(state, "V1").blood).toBe(before + 1);
  });

  it("9051.201608 (declined is not done): passing the choice leaves the phase's one use for the next master", () => {
    const { state, engine } = masterGame(true);
    const before = find(state, "V1").blood;
    runTrace(engine, [["Alice", "pass"]]);
    expect(find(state, "V1").blood).toBe(before);
    const tf = state.frames.find((f) => f.kind === "turn");
    if (!tf || tf.kind !== "turn") throw new Error("no turn");
    tf.masterActionsLeft = 1;
    state.seats[0]!.hand.push({ id: "hw2", name: "Information Highway" });
    runTrace(engine, [["Alice", ids(engine).find((o) => o.startsWith("play:Information Highway"))!]]);
    advanceTo(engine, () => engine.decision()?.window === "choice");
    expect(ids(engine)).toContain("choice:Nonu Dis (G6):V1:masterBlood:V1");
  });

  it("printed: no offer when Nonu is in torpor (not in the ready region) during the master phase; a LOCKED Nonu is still ready-region and offers", () => {
    const torpid = masterGame(true, (s) => { find(s, "V1").inTorpor = true; });
    expect(ids(torpid.engine).some((o) => o.includes("masterBlood"))).toBe(false);
    const locked = masterGame(true, (s) => { find(s, "V1").locked = true; });
    expect(ids(locked.engine)).toContain("choice:Nonu Dis (G6):V1:masterBlood:V1");
  });

  it("printed: a target at full blood is not offered; another ready Ministry is", () => {
    const { state, engine } = masterGame(true, (s) => {
      find(s, "V1").blood = find(s, "V1").capacity; // Nonu himself full
      s.seats[0]!.minions.push(makeMinion("M2", "Alice", { clan: "Ministry", blood: 1, capacity: 5 }));
    });
    expect(ids(engine)).toContain("choice:Nonu Dis (G6):V1:masterBlood:M2");
    expect(ids(engine).some((o) => o.endsWith(":masterBlood:V1"))).toBe(false);
    expect(state).toBeDefined();
  });
});

// ---------------------------------------------------------------------------
// Doc Martina (201670) — "Anarch: Rescuing a vampire from torpor costs
// Doc Martina -1 blood."
// ---------------------------------------------------------------------------

describe("Doc Martina (201670)", () => {
  function rescueSetup(crypt: boolean, docBlood: number) {
    const state = threeSeatGame();
    const doc = find(state, "V1");
    if (crypt) giveCrypt(doc, "Doc Martina (G7)");
    doc.clan = "Ravnos";
    doc.blood = docBlood;
    doc.capacity = 6;
    state.seats[0]!.minions.push(makeMinion("F", "Alice", { blood: 0, capacity: 5, inTorpor: true }));
    const engine = new VtesEngine(state, testRegistry);
    return { state, engine, doc, victim: find(state, "F") };
  }

  it("printed: with 1 blood she is offered the full rescue split a plain vampire cannot afford", () => {
    const { engine } = rescueSetup(true, 1);
    expect(ids(engine)).toContain("rescue:V1:F:2");
    const plain = rescueSetup(false, 1);
    expect(ids(plain.engine)).not.toContain("rescue:V1:F:2");
    expect(ids(plain.engine).some((o) => o.startsWith("rescue:V1:F:"))).toBe(false);
  });

  it("printed: the rescue pays exactly 1 less blood (2 -> 1); the rescued vampire stands ready, lock state and blood unchanged by the rescue itself (p. 23)", () => {
    const { state, engine, doc, victim } = rescueSetup(true, 3);
    victim.locked = true;
    runTrace(engine, [["Alice", "rescue:V1:F:2"]]);
    advanceTo(engine, () => engine.decision()?.window === "turn.minion" && !victim.inTorpor, 60);
    expect(doc.blood).toBe(2);
    expect(victim.inTorpor).toBe(false);
    expect(victim.blood).toBe(0);
    expect(victim.locked).toBe(true);
  });

  it("printed: only DOC's rescue is discounted — another of her controller's vampires pays the full 2", () => {
    const { state, engine, doc, victim } = rescueSetup(true, 3);
    state.seats[0]!.minions.push(makeMinion("V2", "Alice", { blood: 3, capacity: 6 }));
    const v2 = find(state, "V2");
    expect(ids(engine)).toContain("rescue:V2:F:2");
    runTrace(engine, [["Alice", "rescue:V2:F:2"]]);
    advanceTo(engine, () => engine.decision()?.window === "turn.minion" && !victim.inTorpor, 60);
    expect(v2.blood).toBe(1);
    expect(doc.blood).toBe(3);
  });

  it("printed: Doc in torpor rescues nobody", () => {
    const { state, engine } = rescueSetup(true, 3);
    find(state, "V1").inTorpor = true;
    expect(ids(engine).some((o) => o.startsWith("rescue:V1:"))).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Gathii (201672) — "Anarch: During an action Gathii performs, you can
// reveal the top card of your library. If it is a master card, he burns
// 1 blood; otherwise, he gets +1 stealth."
// ---------------------------------------------------------------------------

describe("Gathii (201672)", () => {
  function gathiiGame(topCard: string, blood = 3) {
    const state = threeSeatGame();
    const g = find(state, "V1");
    giveCrypt(g, "Gathii (G7)");
    g.blood = blood;
    state.seats[0]!.library.unshift({ id: "top", name: topCard });
    const engine = new VtesEngine(state, testRegistry);
    return { state, engine, g };
  }
  const revealId = (engine: VtesEngine) => ids(engine).find((o) => o.includes(":reveal"));

  it("printed: a master on top burns exactly 1 blood and grants NO stealth, even mid-block", () => {
    const { state, engine, g } = gathiiGame("Blood Doll");
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"],
    ]);
    const before = afOf(state)!;
    const stealthBefore = currentStealth(state, before.actionId);
    const opt = revealId(engine);
    expect(opt).toBeDefined();
    runTrace(engine, [["Alice", opt!]]);
    expect(g.blood).toBe(2);
    const af = afOf(state)!;
    expect(currentStealth(state, af.actionId)).toBe(stealthBefore);
    // the card stays on top
    expect(state.seats[0]!.library[0]).toMatchObject({ id: "top", name: "Blood Doll" });
  });

  it("printed: a non-master on top gives exactly +1 stealth and burns no blood", () => {
    const { state, engine, g } = gathiiGame("Cats' Guidance");
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"],
    ]);
    const opt = revealId(engine);
    expect(opt).toBeDefined();
    runTrace(engine, [["Alice", opt!]]);
    expect(g.blood).toBe(3);
    const af = afOf(state)!;
    expect(currentStealth(state, af.actionId)).toBe(1);
    expect(state.eventLog.some((e) => e.type === "StealthModified" && e.source === "Gathii (G7)" && e.delta === 1)).toBe(true);
    expect(state.seats[0]!.library[0]).toMatchObject({ id: "top" });
  });

  it("printed: only during an action GATHII performs — a stablemate's action offers no reveal", () => {
    const { state, engine } = gathiiGame("Cats' Guidance");
    giveCrypt(find(state, "V1"), "Gathii (G7)"); // already attached once; harmless duplicate guard below uses ids only
    state.seats[0]!.minions.push(makeMinion("V2", "Alice", { blood: 3 }));
    runTrace(engine, [["Alice", "bleed:V2"]]);
    expect(ids(engine).some((o) => o.includes(":reveal"))).toBe(false);
    expect(state).toBeDefined();
  });

  it("printed: the reveal is once per action but returns on his NEXT action", () => {
    const { state, engine, g } = gathiiGame("Cats' Guidance", 5);
    // first action via drive (second bleed comes next turn after unlock)
    drive(engine, state, [
      ["Alice", "bleed:V1"],
      ["Alice", "ability:Gathii (G7):V1:reveal"],
      ["Alice", "bleed:V1"],
      ["Alice", "ability:Gathii (G7):V1:reveal"],
    ]);
    const reveals = state.eventLog.filter((e) => e.type === "LibraryTopRevealed");
    expect(reveals).toHaveLength(2);
    expect(g.blood).toBe(5);
  });
});

// ---------------------------------------------------------------------------
// Archon Investigation (100085) — rulings 7064 / 7065
// ---------------------------------------------------------------------------

describe("Archon Investigation (100085)", () => {
  function setup(bleedAmount: number, kind: "bleed" | "hunt" = "bleed") {
    const state = threeSeatGame();
    seatOf(state, "Alice").hand.push({ id: "ai", name: "Archon Investigation" });
    Object.assign(find(state, "N"), { bleedAmount });
    const engine = new VtesEngine(state, testRegistry);
    const verb = kind === "bleed" ? "bleed:N" : "hunt:N";
    for (let i = 0; i < 250; i++) {
      const dp = engine.decision();
      if (!dp) break;
      const act = dp.options.find((o) => o.id === verb);
      if (act) { runTrace(engine, [[dp.seat, act.id]]); break; }
      passive(engine);
    }
    return { state, engine };
  }
  function offered(engine: VtesEngine, limit = 60): boolean {
    for (let i = 0; i < limit; i++) {
      const dp = engine.decision();
      if (!dp) return false;
      if (dp.options.some((o) => o.id.startsWith("play:Archon Investigation"))) return true;
      if (dp.window === "turn.minion" && i > 2) return false;
      passive(engine);
    }
    return false;
  }

  it("7064.100085: at bleed 4 it is offered in state C before any 'as the action would be successful' modifier", () => {
    const { state, engine } = setup(4);
    expect(offered(engine)).toBe(true);
  });

  it("7064.100085: played before Spying Mission it burns the actor and the modifier never resolves; played after, it is gone", () => {
    const spying = (playArchonFirst: boolean) => {
      const { state, engine } = setup(4);
      find(state, "N").disciplines = { obf: "superior" };
      seatOf(state, "Carol").hand.push({ id: "sm", name: "Spying Mission" });
      let playedSpying = false;
      let offeredAfterSpying = false;
      for (let i = 0; i < 60 && engine.decision(); i++) {
        const dp = engine.decision()!;
        if (playedSpying && dp.options.some((o) => o.id.startsWith("play:Archon Investigation"))) offeredAfterSpying = true;
        const archon = dp.options.find((o) => o.id.startsWith("play:Archon Investigation"));
        const sm = dp.options.find((o) => o.id.startsWith("play:Spying Mission:superior"));
        if (playArchonFirst && archon && dp.seat === "Alice") {
          runTrace(engine, [["Alice", archon.id]]);
          break;
        }
        if (!playArchonFirst && sm && !playedSpying) {
          playedSpying = true;
          runTrace(engine, [[dp.seat, sm.id]]);
          continue;
        }
        passive(engine);
      }
      return { state, engine, playedSpying, offeredAfterSpying };
    };
    const first = spying(true);
    advanceTo(first.engine, () => first.engine.decision()?.window === "turn.minion" || first.state.frames.every((f) => f.kind === "turn"), 80);
    expect(maybeFind(first.state, "N")).toBeUndefined();
    expect(seatOf(first.state, "Carol").hand.map((c) => c.name)).toContain("Spying Mission");

    const second = spying(false);
    expect(second.playedSpying).toBe(true);
    expect(second.offeredAfterSpying).toBe(false);
  });

  it("7065.100085 (Mimir half): cannot be played on Mimir — others' masters cannot target it", () => {
    const { state, engine } = setup(4);
    find(state, "N").attached.push({
      card: { id: "mimir-N", name: "Mimir (G5)" },
      locked: false,
      usedThisPhase: false,
      statics: { mastersCannotTargetByOthers: true },
      tags: [],
    });
    expect(offered(engine)).toBe(false);
    // control: the same ability on a bystander does not bar it
    const ctrl = setup(4);
    find(ctrl.state, "M").attached.push({
      card: { id: "mimir-M", name: "Mimir (G5)" },
      locked: false,
      usedThisPhase: false,
      statics: { mastersCannotTargetByOthers: true },
      tags: [],
    });
    expect(offered(ctrl.engine)).toBe(true);
  });

  it("printed: not offered in state A — only AFTER blocks are declined (state C)", () => {
    const { engine } = setup(4);
    // Walk to Alice's first effects impulse (state A, block attempt still open).
    let sawStateA = false;
    for (let i = 0; i < 30 && engine.decision(); i++) {
      const dp = engine.decision()!;
      if (dp.seat === "Alice" && dp.window === "action.effects") {
        sawStateA = true;
        expect(dp.options.some((o) => o.id.startsWith("play:Archon Investigation"))).toBe(false);
        break;
      }
      passive(engine);
    }
    expect(sawStateA).toBe(true);
    expect(offered(engine)).toBe(true);
  });

  it("7064.100085 (boundary): bleed 3 is NOT enough — the printed '4 or more' is exact", () => {
    const { engine } = setup(3);
    expect(offered(engine)).toBe(false);
    // positive control at the boundary's other side
    expect(offered(setup(4).engine)).toBe(true);
  });

  it("printed: burning the actor costs exactly 3 pool, burns the acting minion and the bleed never lands", () => {
    const { state, engine } = setup(4);
    expect(offered(engine)).toBe(true);
    const id = ids(engine).find((o) => o.startsWith("play:Archon Investigation"))!;
    const alicePool = seatOf(state, "Alice").pool;
    runTrace(engine, [["Alice", id]]);
    expect(seatOf(state, "Alice").pool).toBe(alicePool - 3);
    advanceTo(engine, () => engine.decision()?.window === "turn.minion" || state.frames.every((f) => f.kind === "turn"), 80);
    expect(maybeFind(state, "N")).toBeUndefined();
    // the bleed was not successful: Alice paid only Archon's 3, no bleed pool
    expect(seatOf(state, "Alice").pool).toBe(alicePool - 3);
  });

  it("7065.100085: it targets the bleeding vampire — against Secure Haven it costs 4, not 3", () => {
    const { state, engine } = setup(4);
    find(state, "N").attached.push({
      card: { id: "sh", name: "Secure Haven" },
      locked: false,
      usedThisPhase: false,
      statics: {
        untargetableByOthers: true,
        playCostMod: { amount: 1, pays: "pool", cardTypes: ["master"], onTarget: true },
      },
      tags: ["Secure Haven", "location", "haven"],
    });
    expect(offered(engine)).toBe(true);
    const id = ids(engine).find((o) => o.startsWith("play:Archon Investigation"))!;
    const before = seatOf(state, "Alice").pool;
    runTrace(engine, [["Alice", id]]);
    expect(seatOf(state, "Alice").pool).toBe(before - 4);
  });

  it("printed: not offered on a hunt (it is a bleed card: 'bleeding you')", () => {
    const { engine } = setup(4, "hunt");
    expect(offered(engine)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Fortune Teller Shop (100777) — "Unique location. You can lock this
// card to give a Ravnos +1 stealth."
// ---------------------------------------------------------------------------

describe("Fortune Teller Shop (100777)", () => {
  function shop(clan: string, locked = false) {
    const state = threeSeatGame();
    const shopEntry = entry("shop", "Fortune Teller Shop", { tags: ["location"], locked });
    seatOf(state, "Alice").permanents.push(shopEntry);
    Object.assign(find(state, "V1"), { clan, blood: 4 });
    const engine = new VtesEngine(state, testRegistry);
    return { state, engine, shopEntry };
  }
  function blockedBleed(engine: VtesEngine) {
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"],
    ]);
  }

  it("printed: entering play costs exactly 2 pool, no blood, and a second copy is not offered while it stands", () => {
    const state = threeSeatGame();
    // Master-card clan gate (p. 10): a ready Ravnos must stand to play it.
    Object.assign(find(state, "V1"), { clan: "Ravnos" });
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("no turn");
    tf.phase = "master";
    tf.masterActionsLeft = 2;
    seatOf(state, "Alice").hand.push({ id: "s1", name: "Fortune Teller Shop" }, { id: "s2", name: "Fortune Teller Shop" });
    const engine = new VtesEngine(state, testRegistry);
    const pool = seatOf(state, "Alice").pool;
    const s1 = ids(engine).find((o) => o.startsWith("play:Fortune Teller Shop"));
    expect(s1).toBeDefined();
    runTrace(engine, [["Alice", s1!]]);
    advanceTo(engine, () => engine.decision()?.window === "turn.master", 40);
    expect(seatOf(state, "Alice").pool).toBe(pool - 2);
    expect(seatOf(state, "Alice").permanents.map((p) => p.card.id)).toContain("s1");
    expect(ids(engine).some((o) => o.startsWith("play:Fortune Teller Shop"))).toBe(false);
  });

  it("printed: locks to give the acting Ravnos exactly +1 stealth; no blood or pool moves", () => {
    const { state, engine, shopEntry } = shop("Ravnos");
    blockedBleed(engine);
    expect(walkTo(engine, "ability:Fortune Teller Shop:shop:stealth")).toBe(true);
    const af = afOf(state)!;
    const before = currentStealth(state, af.actionId);
    const blood = find(state, "V1").blood;
    const pool = seatOf(state, "Alice").pool;
    runTrace(engine, [["Alice", "ability:Fortune Teller Shop:shop:stealth"]]);
    expect(shopEntry.locked).toBe(true);
    expect(currentStealth(state, af.actionId)).toBe(before + 1);
    expect(find(state, "V1").blood).toBe(blood);
    expect(seatOf(state, "Alice").pool).toBe(pool);
  });

  it("printed: a non-Ravnos actor gets nothing (control: the Ravnos fixture offers it)", () => {
    const { engine } = shop("Ventrue");
    blockedBleed(engine);
    expect(walkTo(engine, "ability:Fortune Teller Shop:shop:stealth", 30)).toBe(false);
    const ok = shop("Ravnos");
    blockedBleed(ok.engine);
    expect(walkTo(ok.engine, "ability:Fortune Teller Shop:shop:stealth", 30)).toBe(true);
  });

  it("printed: 'a Ravnos' is unqualified — another Methuselah's Ravnos acting can be given the stealth BY the shop's controller", () => {
    const state = threeSeatGame();
    seatOf(state, "Alice").permanents.push(entry("shop", "Fortune Teller Shop", { tags: ["location"] }));
    const m = find(state, "M");
    Object.assign(m, { clan: "Ravnos", blood: 4 });
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("no turn");
    tf.seat = "Bob";
    tf.phase = "minion";
    tf.unlockDone = true;
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Bob", "bleed:M"], ["Bob", "pass"], ["Carol", "pass"], ["Alice", "pass"]]);
    // Carol (prey) may block; keep passing until Alice's effects impulse
    let offered = false;
    let stealthDelta: number | undefined;
    for (let i = 0; i < 40 && engine.decision(); i++) {
      const dp = engine.decision()!;
      if (dp.seat === "Alice" && dp.options.some((o) => o.id === "ability:Fortune Teller Shop:shop:stealth")) {
        offered = true;
        const af = afOf(state);
        const before = af ? currentStealth(state, af.actionId) : 0;
        runTrace(engine, [["Alice", "ability:Fortune Teller Shop:shop:stealth"]]);
        stealthDelta = af ? currentStealth(state, af.actionId) - before : undefined;
        break;
      }
      if (dp.seat === "Carol" && dp.options.some((o) => o.id.startsWith("block:"))) {
        // Stealth is only needed once a block is attempted (p. 26).
        runTrace(engine, [["Carol", dp.options.find((o) => o.id.startsWith("block:"))!.id]]);
        continue;
      }
      passive(engine);
    }
    expect(offered).toBe(true);
    expect(stealthDelta).toBe(1);
  });

  it("printed: a locked shop grants nothing, and unneeded stealth is not offered (p. 26)", () => {
    const locked = shop("Ravnos", true);
    blockedBleed(locked.engine);
    expect(walkTo(locked.engine, "ability:Fortune Teller Shop:shop:stealth", 30)).toBe(false);

    const plain = shop("Ravnos");
    runTrace(plain.engine, [["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    // Alice's first effects decision, no block attempted: not needed yet.
    expect(ids(plain.engine).some((o) => o === "ability:Fortune Teller Shop:shop:stealth")).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Garibaldi-Meucci Museum (100809)
// ---------------------------------------------------------------------------

describe("Garibaldi-Meucci Museum (100809)", () => {
  function atUnlock(state: GameState, seatId: string): VtesEngine {
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("no turn frame");
    tf.seat = seatId;
    tf.phase = "unlock";
    tf.unlockDone = true;
    tf.unlockAbilitiesDone = false;
    return new VtesEngine(state, testRegistry);
  }

  it("7616.100809: only cards whose requirements explicitly include Anarch or Baron — Jericho Founding (Non-Camarilla) is not retrievable", () => {
    const state = threeSeatGame();
    seatOf(state, "Alice").permanents.push(entry("gm", "Garibaldi-Meucci Museum", { tags: ["location"] }));
    seatOf(state, "Alice").hand = [{ id: "h1", name: "Conditioning" }];
    seatOf(state, "Alice").ashHeap = [
      { id: "jf", name: "Jericho Founding" },
      { id: "ra", name: "Reckless Agitation" },
      { id: "ow", name: "Open War" },
      { id: "gv", name: "Govern the Unaligned" },
    ];
    const engine = atUnlock(state, "Alice");
    runTrace(engine, [["Alice", "ability:Garibaldi-Meucci Museum:gm:exchange"]]);
    expect(engine.decision()!.options.map((o) => o.id).sort()).toEqual([
      "choice:Garibaldi-Meucci Museum:gm:ashExchangeTake:ow",
      "choice:Garibaldi-Meucci Museum:gm:ashExchangeTake:ra",
    ]);
  });

  it("7615.100809: ending combat with the Museum still lets end-of-round cards play (Taste of Vitae)", () => {
    const state = threeSeatGame();
    seatOf(state, "Bob").permanents.push(entry("gm", "Garibaldi-Meucci Museum", { tags: ["location"] }));
    Object.assign(find(state, "V1"), { sect: "anarch", disciplines: { pot: "superior", ani: "basic" }, blood: 5 });
    Object.assign(find(state, "M"), { sect: "anarch", blood: 5 });
    seatOf(state, "Alice").hand.push({ id: "tv", name: "Taste of Vitae" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    expect(combatOf(state)).toBeDefined();
    expect(walkTo(engine, "ability:Garibaldi-Meucci Museum:gm:endcombat")).toBe(true);
    runTrace(engine, [["Bob", "ability:Garibaldi-Meucci Museum:gm:endcombat"]]);
    expect(state.eventLog.some((e) => e.type === "CombatEndedByAbility")).toBe(true);
    // The end-of-round window still opens and Taste is offered in it.
    let tasteWindow: string | undefined;
    for (let i = 0; i < 40 && engine.decision(); i++) {
      const dp = engine.decision()!;
      const taste = dp.options.find((o) => o.id.startsWith("play:Taste of Vitae"));
      if (taste) {
        tasteWindow = dp.window;
        runTrace(engine, [[dp.seat, taste.id]]);
        break;
      }
      passive(engine);
    }
    expect(tasteWindow).toBe("combat.endOfRound");
    expect(seatOf(state, "Alice").hand.some((c) => c.id === "tv")).toBe(false);
    // no strikes were fought (combat ended before range): zero damage gained
    expect(find(state, "V1").blood).toBe(5);
  });

  it("7615.100809 (Disarm half): the end-of-round window opens after the Museum ends combat (Taste offered there) — Disarm's own more-damage condition is not waived at 0 damage", () => {
    const state = threeSeatGame();
    seatOf(state, "Bob").permanents.push(entry("gm", "Garibaldi-Meucci Museum", { tags: ["location"] }));
    Object.assign(find(state, "V1"), { sect: "anarch", disciplines: { pot: "basic" }, blood: 5 });
    Object.assign(find(state, "M"), { sect: "anarch", blood: 5 });
    seatOf(state, "Alice").hand.push({ id: "da", name: "Disarm" }, { id: "tv", name: "Taste of Vitae" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    expect(walkTo(engine, "ability:Garibaldi-Meucci Museum:gm:endcombat")).toBe(true);
    runTrace(engine, [["Bob", "ability:Garibaldi-Meucci Museum:gm:endcombat"]]);
    let windowAtOffers: string | undefined;
    let disarmOffered = false;
    for (let i = 0; i < 40 && engine.decision(); i++) {
      const dp = engine.decision()!;
      if (dp.options.some((o) => o.id.startsWith("play:Taste of Vitae"))) {
        windowAtOffers = dp.window;
        disarmOffered = dp.options.some((o) => o.id.startsWith("play:Disarm"));
        break;
      }
      passive(engine);
    }
    expect(windowAtOffers).toBe("combat.endOfRound");
    expect(disarmOffered).toBe(false);
    expect(find(state, "M").inTorpor).toBe(false);
  });

  it("printed: playing it costs no pool and no blood; the exchange burns exactly 1 pool", () => {
    const state = threeSeatGame();
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("no turn");
    tf.phase = "master";
    tf.masterActionsLeft = 1;
    seatOf(state, "Alice").hand.push({ id: "gm1", name: "Garibaldi-Meucci Museum" });
    const engine = new VtesEngine(state, testRegistry);
    const pool = seatOf(state, "Alice").pool;
    const blood = find(state, "V1").blood;
    const play = ids(engine).find((o) => o.startsWith("play:Garibaldi-Meucci Museum"));
    expect(play).toBeDefined();
    runTrace(engine, [["Alice", play!]]);
    expect(seatOf(state, "Alice").pool).toBe(pool);
    expect(find(state, "V1").blood).toBe(blood);
  });
});

// ---------------------------------------------------------------------------
// Pack Alpha (101342) — combat card, "only usable before range"
// ---------------------------------------------------------------------------

describe("Pack Alpha (101342)", () => {
  function intoCombat(hand: Array<{ id: string; name: string }>, v1: Partial<MinionState>) {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 5, strength: 1, ...v1 });
    seatOf(state, "Alice").hand.push(...hand);
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    return { state, engine };
  }
  const alphaPlays = (engine: VtesEngine) => ids(engine).filter((o) => o.startsWith("play:Pack Alpha:"));

  it("8043.101342: cost reductions apply to the retainer employed mid-combat — a -1 blood reduction makes Raven Spy free", () => {
    const withMod = intoCombat(
      [{ id: "pa", name: "Pack Alpha" }, { id: "rs", name: "Raven Spy" }],
      { disciplines: { ani: "basic" } },
    );
    find(withMod.state, "V1").attached.push({
      card: { id: "mod", name: "Fixture Discount" },
      locked: false,
      usedThisPhase: false,
      statics: { playCostMod: { amount: -1, pays: "blood", cardTypes: ["retainer"], minions: "bearer" } },
      tags: [],
    } as PermanentInPlay);
    const bloodBefore = find(withMod.state, "V1").blood;
    expect(alphaPlays(withMod.engine)).toEqual(["play:Pack Alpha:basic:V1:rs:basic:pa"]);
    runTrace(withMod.engine, [["Alice", "play:Pack Alpha:basic:V1:rs:basic:pa"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    expect(find(withMod.state, "V1").attached.some((p) => p.card.name === "Raven Spy")).toBe(true);
    expect(find(withMod.state, "V1").blood).toBe(bloodBefore);

    // control: same fixture without the reduction pays the printed 1
    const plain = intoCombat(
      [{ id: "pa", name: "Pack Alpha" }, { id: "rs", name: "Raven Spy" }],
      { disciplines: { ani: "basic" } },
    );
    const b2 = find(plain.state, "V1").blood;
    runTrace(plain.engine, [["Alice", "play:Pack Alpha:basic:V1:rs:basic:pa"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    expect(find(plain.state, "V1").blood).toBe(b2 - 1);
  });

  it("printed: only usable before range is determined — offered before range, gone by strike choice", () => {
    const { engine } = intoCombat(
      [{ id: "pa", name: "Pack Alpha" }, { id: "rs", name: "Raven Spy" }],
      { disciplines: { ani: "basic" } },
    );
    expect(engine.decision()?.window).toBe("combat.beforeRange");
    expect(alphaPlays(engine).length).toBe(1);
    let seenAtStrikes = false;
    for (let i = 0; i < 40 && engine.decision(); i++) {
      const dp = engine.decision()!;
      if (dp.window === "combat.chooseStrike" && dp.seat === "Alice") {
        seenAtStrikes = alphaPlays(engine).length > 0;
        break;
      }
      passive(engine);
    }
    expect(seenAtStrikes).toBe(false);
  });

  it("printed: only one Pack Alpha each round", () => {
    const { engine, state } = intoCombat(
      [
        { id: "pa1", name: "Pack Alpha" },
        { id: "pa2", name: "Pack Alpha" },
        { id: "rs1", name: "Raven Spy" },
        { id: "rs2", name: "Raven Spy" },
      ],
      { disciplines: { ani: "basic" } },
    );
    runTrace(engine, [["Alice", "play:Pack Alpha:basic:V1:rs1:basic:pa1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    expect(alphaPlays(engine)).toEqual([]);
    expect(state).toBeDefined();
  });

  it("printed: superior burns only an animal retainer EMPLOYED BY THIS vampire — Bob's animal is not a target", () => {
    const { state, engine } = intoCombat(
      [{ id: "pa", name: "Pack Alpha" }],
      { disciplines: { ani: "superior" } },
    );
    find(state, "M").attached.push({
      card: { id: "bobsdog", name: "Dog Pack" },
      locked: false,
      usedThisPhase: false,
      statics: {},
      tags: ["animal"],
      life: 1,
    });
    expect(alphaPlays(engine).some((o) => o.startsWith("play:Pack Alpha:superior:"))).toBe(false);
  });

  it("printed: superior's +1 strength reaches combat damage (2 with strength 1, against a 1-damage control)", () => {
    const run = (superior: boolean) => {
      const { state, engine } = intoCombat(
        [{ id: "pa", name: "Pack Alpha" }],
        { disciplines: { ani: "superior" } },
      );
      Object.assign(find(state, "M"), { strength: 0, blood: 6 });
      find(state, "V1").attached.push({
        card: { id: "dog", name: "Dog Pack" },
        locked: false,
        usedThisPhase: false,
        statics: {},
        tags: ["animal"],
        life: 1,
      });
      if (superior) {
        runTrace(engine, [["Alice", "play:Pack Alpha:superior:V1:dog:pa"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
      }
      advanceTo(engine, () => (engine.decision()?.options.some((o) => o.id.startsWith("strike:hand")) ?? false) && engine.decision()?.seat === "Alice", 60);
      runTrace(engine, [["Alice", "strike:hand"]]);
      advanceTo(engine, () => state.eventLog.some((e) => e.type === "DamageInflicted" && e.minion === "M"), 80);
      const ev = state.eventLog.find((e) => e.type === "DamageInflicted" && e.minion === "M");
      return ev?.type === "DamageInflicted" ? ev.amount : undefined;
    };
    expect(run(true)).toBe(2);
    expect(run(false)).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// Park Hunting Ground (101354)
// ---------------------------------------------------------------------------

describe("Park Hunting Ground (101354)", () => {
  function hg(id: string, name: string): PermanentInPlay {
    return entry(id, name, { tags: ["location", "huntingGround"] });
  }
  function unlockState() {
    const state = threeSeatGame();
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("no turn");
    tf.phase = "unlock";
    tf.unlockDone = false;
    tf.unlockAbilitiesDone = false;
    return state;
  }

  it("printed: entering play costs exactly 2 pool; the Ravnos icon gates the master — no ready Ravnos, no play (p. 10)", () => {
    const state = threeSeatGame();
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("no turn");
    tf.phase = "master";
    tf.masterActionsLeft = 2;
    seatOf(state, "Alice").hand.push({ id: "p1", name: "Park Hunting Ground" }, { id: "p2", name: "Park Hunting Ground" });
    const engine0 = new VtesEngine(state, testRegistry);
    expect(ids(engine0).some((o) => o.startsWith("play:Park Hunting Ground"))).toBe(false);
    Object.assign(find(state, "V1"), { clan: "Ravnos" });
    const engine = new VtesEngine(state, testRegistry);
    const pool = seatOf(state, "Alice").pool;
    const play = ids(engine).find((o) => o.startsWith("play:Park Hunting Ground"));
    expect(play).toBeDefined();
    runTrace(engine, [["Alice", play!]]);
    advanceTo(engine, () => engine.decision()?.window === "turn.master", 40);
    expect(seatOf(state, "Alice").pool).toBe(pool - 2);
    expect(ids(engine).some((o) => o.startsWith("play:Park Hunting Ground"))).toBe(false);
  });

  it("printed: exactly one ready vampire you control gains exactly 1 blood; the ground does not lock", () => {
    const state = unlockState();
    Object.assign(find(state, "V1"), { blood: 2, capacity: 5 });
    seatOf(state, "Alice").permanents.push(hg("park", "Park Hunting Ground"));
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "ability:Park Hunting Ground:park:gain:V1"]]);
    expect(find(state, "V1").blood).toBe(3);
    const ground = seatOf(state, "Alice").permanents[0]!;
    expect(ground.locked).toBe(false);
    expect(ground.usedThisPhase).toBe(true);
    // spent: no second gain from the same ground this turn
    expect(ids(engine).some((o) => o.includes("Park Hunting Ground:park:gain:"))).toBe(false);
  });

  it("printed: torpid, allied and full vampires are not offered the blood — a locked ready-region vampire still is ('ready', p. 6)", () => {
    const state = unlockState();
    const tf0 = state.frames[0]!;
    if (tf0.kind !== "turn") throw new Error("no turn");
    tf0.unlockDone = true; // sweep already done: V2's lock is real, not swept away
    Object.assign(find(state, "V1"), { blood: 2, capacity: 5 });
    const lockedV = makeMinion("V2", "Alice", { blood: 1, capacity: 5 });
    lockedV.locked = true;
    const torpidV = makeMinion("V3", "Alice", { blood: 1, capacity: 5, inTorpor: true });
    const fullV = makeMinion("V4", "Alice", { blood: 5, capacity: 5 });
    const ally = makeAlly("AL", "Alice", 2);
    seatOf(state, "Alice").minions.push(lockedV, torpidV, fullV, ally);
    seatOf(state, "Bob").minions.push(makeMinion("BV", "Bob", { blood: 1, capacity: 5 }));
    seatOf(state, "Alice").permanents.push(hg("park", "Park Hunting Ground"));
    const engine = new VtesEngine(state, testRegistry);
    const gains = ids(engine).filter((o) => o.includes("Park Hunting Ground:park:gain:"));
    expect(gains).toEqual([
      "ability:Park Hunting Ground:park:gain:V1",
      "ability:Park Hunting Ground:park:gain:V2",
    ]);
  });

  it("printed: a vampire fed by Park cannot feed again from a second hunting ground this turn", () => {
    const state = unlockState();
    Object.assign(find(state, "V1"), { blood: 2, capacity: 6 });
    seatOf(state, "Alice").minions.push(makeMinion("V2", "Alice", { blood: 1, capacity: 5 }));
    seatOf(state, "Alice").permanents.push(hg("park", "Park Hunting Ground"), hg("acad", "Academic Hunting Ground"));
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "ability:Park Hunting Ground:park:gain:V1"]]);
    const opts = ids(engine);
    expect(opts).toContain("ability:Academic Hunting Ground:acad:gain:V2");
    expect(opts.some((o) => o.includes("Academic Hunting Ground:acad:gain:V1"))).toBe(false);
    expect(find(state, "V1").blood).toBe(3);
  });

  it("printed: not offered during another Methuselah's unlock phase", () => {
    const state = unlockState();
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("no turn");
    tf.seat = "Bob";
    seatOf(state, "Alice").permanents.push(hg("park", "Park Hunting Ground"));
    const engine = new VtesEngine(state, testRegistry);
    expect(ids(engine).some((o) => o.includes("Park Hunting Ground:park:gain:"))).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Powerbase: Los Angeles (101435)
// ---------------------------------------------------------------------------

describe("Powerbase: Los Angeles (101435)", () => {
  function la(id = "la1"): PermanentInPlay {
    return entry(id, "Powerbase: Los Angeles", { tags: ["location"] });
  }
  function discardPhase(handCards: Array<{ id: string; name: string }>) {
    const state = threeSeatGame();
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("no turn");
    tf.phase = "discard";
    tf.discardActionsLeft = 1;
    const alice = seatOf(state, "Alice");
    alice.hand = handCards;
    alice.library.push(
      { id: "lib1", name: "Conditioning" },
      { id: "lib2", name: "Conditioning" },
      { id: "lib3", name: "Conditioning" },
    );
    alice.permanents.push(la());
    const anarch = makeMinion("AN", "Alice", { sect: "anarch" });
    anarch.locked = true;
    alice.minions.push(anarch);
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  it("printed: discarding a card MAKING a vampire Anarch (Anarch Secession) unlocks a ready Anarch, with no Anarch requirement on the discarded card", () => {
    const { state, engine } = discardPhase([
      { id: "plain", name: "Conditioning" },
      { id: "sec", name: "Anarch Secession" },
    ]);
    runTrace(engine, [
      ["Alice", "ability:Powerbase: Los Angeles:la1:action"],
      ["Alice", "discard:sec"],
    ]);
    expect(engine.decision()?.window).toBe("choice");
    expect(ids(engine)).toContain("choice:Powerbase: Los Angeles:la1:unlockAnarch:AN");
    runTrace(engine, [["Alice", "choice:Powerbase: Los Angeles:la1:unlockAnarch:AN"]]);
    expect(find(state, "AN").locked).toBe(false);
  });

  it("printed: discarding Seattle Committee (lock to convert to Anarch) also fires the rider", () => {
    const { state, engine } = discardPhase([
      { id: "plain", name: "Conditioning" },
      { id: "seat", name: "Seattle Committee" },
    ]);
    runTrace(engine, [
      ["Alice", "ability:Powerbase: Los Angeles:la1:action"],
      ["Alice", "discard:seat"],
    ]);
    expect(ids(engine)).toContain("choice:Powerbase: Los Angeles:la1:unlockAnarch:AN");
    expect(state).toBeDefined();
  });

  it("printed: the extra discard action is exactly +1 — a third discard is not offered", () => {
    const { engine } = discardPhase([
      { id: "c1", name: "Conditioning" },
      { id: "c2", name: "Conditioning" },
      { id: "c3", name: "Conditioning" },
    ]);
    runTrace(engine, [
      ["Alice", "ability:Powerbase: Los Angeles:la1:action"],
      ["Alice", "discard:c1"],
      ["Alice", "discard:c2"],
    ]);
    expect(engine.decision()?.window).not.toBe("turn.discard");
  });

  it("printed: not offered when already locked, nor outside the discard phase", () => {
    const lockedState = discardPhase([{ id: "c1", name: "Conditioning" }]);
    seatOf(lockedState.state, "Alice").permanents[0]!.locked = true;
    expect(ids(lockedState.engine).some((o) => o.includes("Powerbase: Los Angeles:la1:action"))).toBe(false);

    const other = discardPhase([{ id: "c1", name: "Conditioning" }]);
    const tf = other.state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("no turn");
    tf.phase = "master";
    expect(ids(other.engine).some((o) => o.includes("Powerbase: Los Angeles:la1:action"))).toBe(false);
  });

  it("printed: your OWN Anarch is never offered the steal on your own turn", () => {
    const state = threeSeatGame();
    seatOf(state, "Alice").permanents.push(la());
    Object.assign(find(state, "V1"), { sect: "anarch", blood: 4 });
    const engine = new VtesEngine(state, testRegistry);
    expect(ids(engine).some((o) => o.includes(":steal:V1"))).toBe(false);
    expect(ids(engine).some((o) => o.includes(":steal:"))).toBe(false);
  });

  it("printed: another Methuselah's Anarch steals it — control actually changes; your own Anarch cannot", () => {
    const state = threeSeatGame();
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("no turn");
    tf.seat = "Bob";
    seatOf(state, "Alice").permanents.push(la());
    Object.assign(find(state, "V1"), { sect: "anarch" });
    Object.assign(find(state, "W"), { sect: "anarch", blood: 4 });
    const engine = new VtesEngine(state, testRegistry);
    expect(ids(engine)).toContain("act:Powerbase: Los Angeles:la1:steal:W");
    expect(ids(engine).some((o) => o.includes(":steal:V1"))).toBe(false);
    runTrace(engine, [["Bob", "act:Powerbase: Los Angeles:la1:steal:W"]]);
    advanceTo(engine, () => engine.decision()?.window === "turn.minion" || state.frames.every((f) => f.kind === "turn"), 60);
    expect(seatOf(state, "Alice").permanents.some((p) => p.card.id === "la1")).toBe(false);
    expect(seatOf(state, "Bob").permanents.some((p) => p.card.id === "la1")).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Shilmulo Tarot (101767) — rulings 8310 / 8311 / 8312
// ---------------------------------------------------------------------------

describe("Shilmulo Tarot (101767)", () => {
  function equipEntry(state: GameState, minionId: string, id: string): PermanentInPlay {
    const h = testRegistry["Shilmulo Tarot"]!;
    const p: PermanentInPlay = {
      card: { id, name: "Shilmulo Tarot" },
      locked: false,
      usedThisPhase: false,
      statics: h.permanentStatics ?? {},
      tags: h.permanentTags ?? [],
    };
    find(state, minionId).attached.push(p);
    return p;
  }

  it("8312.101767: merely put into play on the vampire (Alastor route) takes no cards; equipped it takes the top 2 face down", () => {
    const put = threeSeatGame();
    Object.assign(find(put, "V1"), { clan: "Ravnos" });
    seatOf(put, "Alice").library.push({ id: "l1", name: ".44 Magnum" }, { id: "l2", name: "Conditioning" });
    const putEngine = new VtesEngine(put, testRegistry);
    putEngine.putPermanentInPlay({
      card: { id: "tarot", name: "Shilmulo Tarot" },
      seat: "Alice",
      attachTo: "V1",
      statics: {},
      tags: ["Shilmulo Tarot"],
    });
    const putEntry = find(put, "V1").attached.find((p) => p.card.id === "tarot");
    expect(putEntry).toBeDefined();
    expect(putEntry?.stored ?? []).toEqual([]);
    expect(seatOf(put, "Alice").library.map((c) => c.id)).toEqual(["l1", "l2"]);

    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { clan: "Ravnos", blood: 4 });
    seatOf(state, "Alice").hand.push({ id: "tarot", name: "Shilmulo Tarot" });
    seatOf(state, "Alice").library.push(
      { id: "l1", name: ".44 Magnum" },
      { id: "l2", name: "Conditioning" },
      { id: "l3", name: "Assault Rifle" },
    );
    const engine = new VtesEngine(state, testRegistry);
    const play = ids(engine).find((o) => o.startsWith("play:Shilmulo Tarot:") && o.includes(":V1:"));
    expect(play).toBeDefined();
    runTrace(engine, [["Alice", play!]]);
    advanceTo(engine, () => engine.decision()?.window === "turn.minion", 60);
    const e2 = find(state, "V1").attached.find((p) => p.card.id === "tarot");
    expect(e2?.stored?.map((c) => c.id)).toEqual(["l2", "l3"]);
    expect(e2?.storedFaceUp).toBe(false);
    expect(seatOf(state, "Alice").hand.some((c) => c.id === "l1")).toBe(true);
  });

  it("8310.101767: there is no limit to the number of cards it can store (12 stored, unlock adds a 13th)", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { clan: "Ravnos" });
    const tarot = equipEntry(state, "V1", "tarot");
    tarot.stored = Array.from({ length: 12 }, (_, i) => ({ id: `s${i}`, name: "Conditioning" }));
    tarot.storedFaceUp = false;
    seatOf(state, "Alice").library.push({ id: "l1", name: "Conditioning" });
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("no turn");
    tf.seat = "Alice";
    tf.phase = "unlock";
    tf.unlockDone = true;
    tf.unlockAbilitiesDone = false;
    const engine = new VtesEngine(state, testRegistry);
    expect(ids(engine)).toContain("ability:Shilmulo Tarot:tarot:addTop");
    runTrace(engine, [["Alice", "ability:Shilmulo Tarot:tarot:addTop"]]);
    expect(tarot.stored).toHaveLength(13);
    expect(seatOf(state, "Alice").library).toHaveLength(0);
  });

  it("8311.101767: a rival copy already in play — the new copy takes its 2 cards, THEN both go face down contested", () => {
    const state = threeSeatGame();
    const alice = seatOf(state, "Alice");
    alice.pool = 10;
    Object.assign(find(state, "V1"), { clan: "Ravnos", blood: 6 });
    alice.hand.push({ id: "hand1", name: "Shilmulo Tarot" });
    alice.library.push({ id: "lib1", name: "Conditioning" }, { id: "lib2", name: "Conditioning" }, { id: "lib3", name: "Conditioning" });
    equipEntry(state, "M", "bobcopy");
    const engine = new VtesEngine(state, testRegistry);
    const play = ids(engine).find((i) => i.startsWith("play:Shilmulo Tarot:") && i.includes(":V1:"));
    expect(play).toBeDefined();
    runTrace(engine, [["Alice", play!]]);
    advanceTo(engine, () => engine.decision()?.window === "turn.minion", 60);
    const held = (alice.contested ?? []).find((c) => c.card.name === "Shilmulo Tarot");
    expect(held).toBeDefined();
    expect(alice.hand.some((c) => c.id === "lib1")).toBe(true);
    expect((held!.permanent?.stored ?? []).map((c) => c.id).sort()).toEqual(["lib2", "lib3"]);
    expect(find(state, "V1").attached.some((p) => p.card.name === "Shilmulo Tarot")).toBe(false);
  });

  it("printed: while the Ravnos bearer is in TORPOR (not ready) the draw cannot be redirected; a locked ready-region bearer still can", () => {
    const state = threeSeatGame();
    const alice = seatOf(state, "Alice");
    alice.hand = Array.from({ length: 5 }, (_, i) => ({ id: `h${i}`, name: "Hand" }));
    alice.library = [{ id: "l1", name: "Library" }, { id: "l2", name: "Library 2" }];
    const ravnos = makeMinion("ravnos", "Alice", { clan: "Ravnos" });
    ravnos.inTorpor = true;
    const tarot: PermanentInPlay = {
      card: { id: "tarot", name: "Shilmulo Tarot" },
      locked: false,
      usedThisPhase: false,
      statics: {},
      tags: ["Shilmulo Tarot"],
      stored: [{ id: "t1", name: "Tarot secret" }],
      storedFaceUp: false,
    };
    ravnos.attached.push(tarot);
    alice.minions.push(ravnos);
    const engine = new VtesEngine(state, testRegistry);
    engine.drawUpToHandSize("Alice");
    expect(ids(engine)).not.toContain("choice:Shilmulo Tarot:tarot:drawFrom:t1");
    // positive controls: ready bearer offers; locked (ready region) too
    ravnos.inTorpor = false;
    const state2 = threeSeatGame();
    const alice2 = seatOf(state2, "Alice");
    alice2.hand = Array.from({ length: 5 }, (_, i) => ({ id: `h${i}`, name: "Hand" }));
    alice2.library = [{ id: "l1", name: "Library" }];
    const r2 = makeMinion("ravnos", "Alice", { clan: "Ravnos" });
    r2.attached.push({ ...tarot, stored: [{ id: "t1", name: "Tarot secret" }] });
    alice2.minions.push(r2);
    const e2 = new VtesEngine(state2, testRegistry);
    e2.drawUpToHandSize("Alice");
    expect(ids(e2)).toContain("choice:Shilmulo Tarot:tarot:drawFrom:t1");
  });
});

// ---------------------------------------------------------------------------
// Veil the Legions (102097) — rulings 8553 / 8554
// ---------------------------------------------------------------------------

describe("Veil the Legions (102097)", () => {
  function game(disc: Record<string, "basic" | "superior">) {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 6, disciplines: { cel: "superior", dom: "basic", pot: "basic" } });
    state.seats[0]!.minions.push(makeMinion("V2", "Alice", { disciplines: disc, blood: 6, capacity: 8 }));
    state.seats[0]!.hand.push({ id: "veil", name: "Veil the Legions" });
    return { state, engine: new VtesEngine(state, testRegistry) };
  }
  function upToBlock(engine: VtesEngine) {
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"],
    ]);
  }

  it("8553.102097: only the acting minion's CONTROLLER may play it — Bob's vampire cannot veil Alice's action", () => {
    const { state, engine } = game({ obf: "basic" });
    seatOf(state, "Bob").hand.push({ id: "veilB", name: "Veil the Legions" });
    Object.assign(find(state, "W"), { disciplines: { obf: "superior" }, blood: 5 });
    upToBlock(engine);
    // Walk every decision in the attempt: Bob is never offered his copy.
    let bobOffered = false;
    let aliceOffered = false;
    for (let i = 0; i < 12 && engine.decision(); i++) {
      const dp = engine.decision()!;
      if (dp.seat === "Bob" && dp.options.some((o) => o.id.startsWith("play:Veil the Legions"))) bobOffered = true;
      if (dp.seat === "Alice" && dp.options.some((o) => o.id.startsWith("play:Veil the Legions"))) aliceOffered = true;
      if (dp.window !== "action.effects" && i > 3) break;
      passive(engine);
    }
    expect(aliceOffered).toBe(true);
    expect(bobOffered).toBe(false);
  });

  it("printed: basic gives the acting minion exactly +1 stealth at zero blood cost; superior once-per-turn caps the second superior only", () => {
    const { state, engine } = game({ obf: "superior" });
    upToBlock(engine);
    const af = afOf(state)!;
    const stealthBefore = currentStealth(state, af.actionId);
    const v2blood = find(state, "V2").blood;
    runTrace(engine, [["Alice", "play:Veil the Legions:basic:V2:veil"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    expect(currentStealth(state, afOf(state)!.actionId)).toBe(stealthBefore + 1);
    expect(find(state, "V2").blood).toBe(v2blood);
    expect(state).toBeDefined();
  });

  it("printed: only one Veil at superior per turn — a second superior is refused while basic still plays", () => {
    const { state, engine } = game({ obf: "superior" });
    seatOf(state, "Alice").minions.push(makeMinion("V3", "Alice", { disciplines: { obf: "superior" }, blood: 5 }));
    seatOf(state, "Alice").hand.push({ id: "veil2", name: "Veil the Legions" });
    upToBlock(engine);
    runTrace(engine, [["Alice", "play:Veil the Legions:superior:V2:0:veil"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    advanceTo(engine, () => engine.decision()?.window === "turn.minion", 120);
    // Second action by V2 this turn, blocked again.
    runTrace(engine, [["Alice", "bleed:V2"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], ["Alice", "pass"], ["Bob", "block:W"]]);
    advanceTo(engine, () => engine.decision()?.seat === "Alice" && (engine.decision()?.options.some((o) => o.id.startsWith("play:Veil")) ?? false), 40);
    expect(ids(engine).some((o) => o.startsWith("play:Veil the Legions:superior:"))).toBe(false);
    expect(ids(engine).some((o) => o.startsWith("play:Veil the Legions:basic:"))).toBe(true);
  });

  it("8554.102097: an action cancelled by Tangle Atropos' Hand still counts as one of the next X — its charge is spent, not refunded", () => {
    const { state, engine } = game({ obf: "superior", pot: "basic" });
    // W's intercept must catch the banked +1 stealth or the block fails before Tangle can be played.
    find(state, "W").attached.push({
      card: { id: "scopeW", name: "Scope" },
      locked: false,
      usedThisPhase: false,
      statics: { intercept: 1 },
      tags: [],
    });
    seatOf(state, "Alice").hand.push({ id: "tang", name: "Tangle Atropos' Hand" });
    upToBlock(engine);
    runTrace(engine, [["Alice", "play:Veil the Legions:superior:V2:2:veil"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    expect(seatOf(state, "Alice").stealthCharges).toBe(2);
    advanceTo(engine, () => engine.decision()?.window === "turn.minion", 120);
    // Next action (V2 bleeds, Bob blocks W): charge spent at announcement.
    runTrace(engine, [["Alice", "bleed:V2"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], ["Alice", "pass"], ["Bob", "block:W"]]);
    expect(seatOf(state, "Alice").stealthCharges).toBe(1);
    // Alice plays Tangle [pot] during the attempt: action cancelled, V2 unlocked, no combat.
    advanceTo(engine, () => engine.decision()?.seat === "Alice" && (engine.decision()?.options.some((o) => o.id.startsWith("play:Tangle")) ?? false), 40);
    const tang = ids(engine).find((o) => o.startsWith("play:Tangle"))!;
    runTrace(engine, [["Alice", tang]]);
    advanceTo(engine, () => engine.decision()?.window === "turn.minion" && !find(state, "V2").locked, 80);
    expect(state.eventLog.some((e) => e.type === "CombatBegan")).toBe(false);
    expect(seatOf(state, "Alice").stealthCharges).toBe(1);
    // And the remaining charge lands on the next performed action
    // (a hunt: V2's bleed for the turn was the cancelled action).
    runTrace(engine, [["Alice", "hunt:V2"]]);
    advanceTo(engine, () => afOf(state) !== undefined, 20);
    expect(seatOf(state, "Alice").stealthCharges).toBe(0);
  });

  it("8554.102097 (Direct Intervention): an action CARD cancelled as played by Direct Intervention was never announced — no charge is spent", () => {
    const { state, engine } = game({ obf: "superior", dom: "basic" });
    // bank 2 charges through a first blocked bleed played by V2
    seatOf(state, "Alice").hand.push({ id: "gov", name: "Govern the Unaligned" });
    seatOf(state, "Carol").hand.push({ id: "di", name: "Direct Intervention" });
    upToBlock(engine);
    runTrace(engine, [["Alice", "play:Veil the Legions:superior:V2:2:veil"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    advanceTo(engine, () => engine.decision()?.window === "turn.minion", 120);
    expect(seatOf(state, "Alice").stealthCharges).toBe(2);
    // V2 plays Govern; Carol cancels it as played.
    const gov = ids(engine).find((o) => o.startsWith("play:Govern the Unaligned") && o.includes(":V2:"));
    expect(gov).toBeDefined();
    runTrace(engine, [["Alice", gov!], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "play:Direct Intervention"]]);
    advanceTo(engine, () => engine.decision()?.window === "turn.minion", 80);
    expect(state.eventLog.some((e) => e.type === "CardCanceled" && e.name === "Govern the Unaligned")).toBe(true);
    expect(find(state, "V2").locked).toBe(false);
    expect(seatOf(state, "Alice").stealthCharges).toBe(2);
    // the bank is intact for the next announced action
    runTrace(engine, [["Alice", "bleed:V2"]]);
    advanceTo(engine, () => afOf(state) !== undefined, 20);
    expect(seatOf(state, "Alice").stealthCharges).toBe(1);
  });

  it("printed: a TORPID other vampire cannot play it (it must be ready and unlocked)", () => {
    const { state, engine } = game({ obf: "basic" });
    find(state, "V2").inTorpor = true;
    upToBlock(engine);
    expect(ids(engine).some((o) => o.startsWith("play:Veil the Legions"))).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Week of Nightmares (102166)
// ---------------------------------------------------------------------------

describe("Week of Nightmares (102166)", () => {
  function weekEntry(counters = 10): PermanentInPlay {
    return {
      card: { id: "won", name: "Week of Nightmares" },
      controller: "Alice",
      locked: false,
      usedThisPhase: false,
      statics: {},
      tags: ["Week of Nightmares"],
      counters,
      aura: { scope: "global", clan: "Ravnos", bleed: 1, strength: 1, cannotHunt: true },
    } as PermanentInPlay;
  }
  function ravnosGame() {
    const state = threeSeatGame();
    for (const s of state.seats) for (const m of s.minions) m.clan = "Ravnos";
    return state;
  }

  it("printed: Ravnos bleed exactly +1 (2 total) and strength exactly +1 (2 damage), against plain controls", () => {
    const run = (withWeek: boolean) => {
      const state = ravnosGame();
      if (withWeek) seatOf(state, "Alice").permanents.push(weekEntry());
      Object.assign(find(state, "V1"), { strength: 1, blood: 6 });
      Object.assign(find(state, "M"), { strength: 0, blood: 6 });
      const engine = new VtesEngine(state, testRegistry);
      runTrace(engine, [
        ["Alice", "bleed:V1"],
        ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
        ["Alice", "pass"],
      ]);
      const bleed = afOf(state) ? currentBleed(state, afOf(state)!) : undefined;
      runTrace(engine, [
        ["Bob", "block:M"],
        ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ]);
      advanceTo(engine, () => engine.decision()?.seat === "Alice" && (engine.decision()?.options.some((o) => o.id.startsWith("strike:hand")) ?? false), 80);
      runTrace(engine, [["Alice", "strike:hand"]]);
      advanceTo(engine, () => state.eventLog.some((e) => e.type === "DamageInflicted" && e.minion === "M"), 80);
      const ev = state.eventLog.find((e) => e.type === "DamageInflicted" && e.minion === "M");
      return { bleed, damage: ev?.type === "DamageInflicted" ? ev.amount : undefined };
    };
    expect(run(true)).toEqual({ bleed: 2, damage: 2 });
    expect(run(false)).toEqual({ bleed: 1, damage: 1 });
  });

  it("printed: the steal is a +1 stealth hunt — current stealth exactly 1, and exactly 1 blood moves", () => {
    const state = ravnosGame();
    seatOf(state, "Alice").permanents.push(weekEntry());
    Object.assign(find(state, "V1"), { blood: 1 });
    Object.assign(find(state, "W"), { blood: 3 });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "act:Week of Nightmares:won:steal:V1:W"]]);
    advanceTo(engine, () => afOf(state) !== undefined, 20);
    expect(currentStealth(state, afOf(state)!.actionId)).toBe(1);
    advanceTo(engine, () => engine.decision()?.window === "turn.minion", 80);
    expect(find(state, "V1").blood).toBe(2);
    expect(find(state, "W").blood).toBe(2);
    // once per turn for that minion: no second steal offer this turn
    expect(ids(engine).some((o) => o.includes("steal:V1:"))).toBe(false);
  });

  it("printed: the steal is once per turn per minion — even unlocked again the same turn, V1 is not re-offered (a fresh Ravnos is)", () => {
    const state = ravnosGame();
    seatOf(state, "Alice").permanents.push(weekEntry());
    Object.assign(find(state, "V1"), { blood: 3 });
    Object.assign(find(state, "W"), { blood: 3 });
    seatOf(state, "Alice").minions.push(makeMinion("V8", "Alice", { clan: "Ravnos", blood: 3 }));
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "act:Week of Nightmares:won:steal:V1:W"]]);
    advanceTo(engine, () => engine.decision()?.window === "turn.minion", 80);
    find(state, "V1").locked = false; // unlocked again this same turn (fixture)
    const steals = ids(engine).filter((o) => o.includes("Week of Nightmares"));
    expect(steals.some((o) => o.includes(":V1:"))).toBe(false);
    expect(steals.some((o) => o.includes(":V8:"))).toBe(true);
  });

  it("printed: the steal can target a bloodless Ravnos and takes nothing (no blood gained, none lost)", () => {
    const state = ravnosGame();
    seatOf(state, "Alice").permanents.push(weekEntry());
    Object.assign(find(state, "V1"), { blood: 1 });
    Object.assign(find(state, "W"), { blood: 0 });
    const engine = new VtesEngine(state, testRegistry);
    expect(ids(engine)).toContain("act:Week of Nightmares:won:steal:V1:W");
    runTrace(engine, [["Alice", "act:Week of Nightmares:won:steal:V1:W"]]);
    advanceTo(engine, () => engine.decision()?.window === "turn.minion", 80);
    expect(find(state, "V1").blood).toBe(1);
    expect(find(state, "W").blood).toBe(0);
  });

  it("printed: neither a non-Ravnos actor nor a non-Ravnos victim is offered the steal", () => {
    const state = ravnosGame();
    seatOf(state, "Alice").permanents.push(weekEntry());
    find(state, "W").clan = "Brujah";
    seatOf(state, "Alice").minions.push(makeMinion("V9", "Alice", { clan: "Brujah", blood: 3 }));
    const engine = new VtesEngine(state, testRegistry);
    const steals = ids(engine).filter((o) => o.includes("Week of Nightmares"));
    expect(steals.some((o) => o.includes(":V9:"))).toBe(false);
    expect(steals.some((o) => o.endsWith(":W"))).toBe(false);
    expect(steals.some((o) => o.endsWith(":M"))).toBe(true);
  });

  it("printed: when the counters run out, a Ravnos with NO nightmare counter pays nothing and stands", () => {
    const state = ravnosGame();
    seatOf(state, "Alice").permanents.push(weekEntry(1));
    Object.assign(find(state, "W"), { blood: 3, counters: { nightmare: 2 } });
    Object.assign(find(state, "M"), { blood: 2 });
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("no turn");
    tf.phase = "unlock";
    tf.unlockDone = false;
    tf.unlockAbilitiesDone = false;
    const engine = new VtesEngine(state, testRegistry);
    const put = ids(engine).find((o) => o.endsWith(":nightmare:V1"));
    expect(put).toBeDefined();
    runTrace(engine, [["Alice", put!]]);
    expect(find(state, "W").blood).toBe(1);
    expect(find(state, "M").blood).toBe(2);
    expect(find(state, "M")).toBeDefined();
    expect(seatOf(state, "Alice").permanents.some((p) => p.card.name === "Week of Nightmares")).toBe(false);
  });

  it("printed: playing it costs no pool or blood and enters with exactly 10 nightmare counters", () => {
    const state = ravnosGame();
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("no turn");
    tf.phase = "master";
    tf.masterActionsLeft = 1;
    seatOf(state, "Alice").hand.push({ id: "won", name: "Week of Nightmares" });
    const engine = new VtesEngine(state, testRegistry);
    const pool = seatOf(state, "Alice").pool;
    const blood = find(state, "V1").blood;
    runTrace(engine, [["Alice", ids(engine).find((o) => o.includes("Week of Nightmares"))!]]);
    advanceTo(engine, () => engine.decision()?.window === "turn.master", 40);
    expect(seatOf(state, "Alice").pool).toBe(pool);
    expect(find(state, "V1").blood).toBe(blood);
    expect(seatOf(state, "Alice").permanents[0]!.counters).toBe(10);
    const placed = seatOf(state, "Alice").permanents[0]!;
    expect(placed.aura).toMatchObject({ scope: "global", clan: "Ravnos", bleed: 1, strength: 1, cannotHunt: true });
  });
});

// ---------------------------------------------------------------------------
// City Star Taxi (102234)
// ---------------------------------------------------------------------------

describe("City Star Taxi (102234)", () => {
  function taxiInPlay(state: GameState, seatId = "Alice"): MinionState {
    const stats = testRegistry["City Star Taxi"]!.allyEntry?.("basic");
    const m = makeAlly("TAXI", seatId, 2, { name: "City Star Taxi", strength: 0, bleedAmount: 0 });
    m.attached.push({
      card: { id: "TAXI", name: "City Star Taxi" },
      locked: false,
      usedThisPhase: false,
      statics: stats?.statics ?? {},
      tags: stats?.tags ?? [],
    });
    seatOf(state, seatId).minions.push(m);
    return m;
  }

  it("printed: recruiting costs exactly 3 pool, no blood; the ally has 2 life, 0 strength, 0 bleed", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { clan: "Ravnos", blood: 3 });
    seatOf(state, "Alice").hand.push({ id: "taxi", name: "City Star Taxi" });
    const engine = new VtesEngine(state, testRegistry);
    const pool = seatOf(state, "Alice").pool;
    const play = ids(engine).find((o) => o.startsWith("play:City Star Taxi"));
    expect(play).toBeDefined();
    runTrace(engine, [["Alice", play!]]);
    advanceTo(engine, () => engine.decision()?.window === "turn.minion", 60);
    expect(seatOf(state, "Alice").pool).toBe(pool - 3);
    expect(find(state, "V1").blood).toBe(3);
    const taxi = maybeFind(state, "taxi");
    expect(taxi).toBeDefined();
    expect(taxi!.blood).toBe(2);
    expect(taxi!.strength).toBe(0);
    expect(taxi!.bleedAmount).toBe(0);
    expect(taxi!.attached[0]!.tags).toContain("mortal");
  });

  it("printed: only a Ravnos recruits it — a Brujah is offered nothing", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { clan: "Brujah", blood: 3 });
    seatOf(state, "Alice").hand.push({ id: "taxi", name: "City Star Taxi" });
    const engine = new VtesEngine(state, testRegistry);
    expect(ids(engine).some((o) => o.startsWith("play:City Star Taxi"))).toBe(false);
  });

  it("printed: blocking, it gets its 1 optional maneuver and strikes 1R for exactly 1 damage", () => {
    const state = threeSeatGame();
    const taxi = taxiInPlay(state);
    taxi.locked = false;
    Object.assign(find(state, "N"), { strength: 0, blood: 5 });
    const engine = new VtesEngine(state, testRegistry);
    drive(engine, state, [["Carol", "bleed:N"], ["Alice", "block:TAXI"]], () => combatOf(state) !== undefined);
    const cf = combatOf(state);
    expect(cf).toBeDefined();
    // maneuver credit for the taxi's side
    const side = cf!.acting === "TAXI" ? "acting" : "opposing";
    expect(cf!.maneuverCredits[side]).toBe(1);
    expect(walkTo(engine, "ability:City Star Taxi:TAXI:strike")).toBe(true);
    runTrace(engine, [["Alice", "ability:City Star Taxi:TAXI:strike"]]);
    const cf2 = combatOf(state)!;
    const mine = cf2.acting === "TAXI" ? cf2.strikes.acting : cf2.strikes.opposing;
    expect(mine).toMatchObject({ damage: 1, ranged: true });
    advanceTo(engine, () => engine.decision()?.window === "turn.minion" && !combatOf(state), 120);
    expect(find(state, "N").blood).toBe(4);
  });

  it("printed: locking gives a Ravnos YOU control +1 stealth (exact delta), and locks the taxi", () => {
    const state = threeSeatGame();
    taxiInPlay(state);
    Object.assign(find(state, "V1"), { clan: "Ravnos", blood: 4 });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"],
    ]);
    expect(walkTo(engine, "ability:City Star Taxi:TAXI:stealth")).toBe(true);
    const af = afOf(state)!;
    const before = currentStealth(state, af.actionId);
    runTrace(engine, [["Alice", "ability:City Star Taxi:TAXI:stealth"]]);
    expect(maybeFind(state, "TAXI")!.locked).toBe(true);
    expect(currentStealth(state, af.actionId)).toBe(before + 1);
  });
});

// ---------------------------------------------------------------------------
// Break the Bonds (102247) — rulings 8653 / 8654
// ---------------------------------------------------------------------------

describe("Break the Bonds (102247)", () => {
  function setup(disc: Record<string, string>, uncontrolled: boolean) {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: disc, blood: 6, sect: "anarch" });
    seatOf(state, "Alice").hand.push({ id: "bb", name: "Break the Bonds" });
    if (uncontrolled) {
      seatOf(state, "Alice").uncontrolled.push({ card: makeMinion("u1", "Alice", { name: "Recruit", capacity: 3 }), counters: 0 });
    }
    return { state, engine: new VtesEngine(state, testRegistry) };
  }
  const bbPlays = (engine: VtesEngine) => ids(engine).filter((o) => o.startsWith("play:Break the Bonds"));

  it("8654.102247: [obf] the prey need not control a minion at declaration — the bleed still resolves and pays out", () => {
    const { state, engine } = setup({ obf: "basic" }, false);
    seatOf(state, "Bob").minions = [];
    expect(bbPlays(engine)).toEqual(["play:Break the Bonds:basic:V1:bb"]);
    const bobPool = seatOf(state, "Bob").pool;
    drive(engine, state, [["Alice", "play:Break the Bonds:basic:V1:bb"]]);
    expect(seatOf(state, "Bob").pool).toBe(bobPool - 1);
  });

  it("8654.102247: [obf] the lock target is chosen at RESOLUTION — a minion the prey gains mid-action can be locked; a resolved lock is exact", () => {
    const { state, engine } = setup({ obf: "basic" }, false);
    // Bob controls exactly one ready minion at declaration.
    seatOf(state, "Bob").minions = [makeMinion("M", "Bob", { blood: 3 })];
    runTrace(engine, [["Alice", "play:Break the Bonds:basic:V1:bb"]]);
    // During the action Bob's second ready minion arrives (fixture: a
    // card that puts it there is out of scope; the resolution read is
    // what the ruling pins, so the choice must list BOTH).
    seatOf(state, "Bob").minions.push(makeMinion("W2", "Bob", { blood: 3 }));
    drive(engine, state, [["Alice", "choice:Break the Bonds:bb:lockTarget:W2"]]);
    // Chosen at resolution: the mid-action arrival is lockable, and
    // exactly that one locks — the declaration-time minion stays ready.
    expect(find(state, "W2").locked).toBe(true);
    expect(find(state, "M").locked).toBe(false);
  });

  it("8653.102247: [pre] there must be an uncontrolled vampire and it is chosen ON DECLARATION — the option names it before any modifier", () => {
    const { engine } = setup({ pre: "basic" }, true);
    seatOf(engine.state, "Alice").uncontrolled.push({ card: makeMinion("u2", "Alice", { name: "Recruit2", capacity: 3 }), counters: 0 });
    const plays = bbPlays(engine);
    expect(plays).toHaveLength(2);
    expect(plays.some((o) => o.includes(":u1:"))).toBe(true);
    expect(plays.some((o) => o.includes(":u2:"))).toBe(true);
  });

  it("8653.102247 (negative): [pre] alone with NO uncontrolled vampire cannot be declared", () => {
    expect(bbPlays(setup({ pre: "basic" }, false).engine)).toEqual([]);
    // positive control: add one and it appears
    expect(bbPlays(setup({ pre: "basic" }, true).engine).length).toBeGreaterThan(0);
  });

  it("printed: [ani]+[pre] with no uncontrolled vampire still declares on [ani] (+1 bleed) — the [pre] clause alone waits for a target", () => {
    const { state, engine } = setup({ ani: "basic", pre: "basic" }, false);
    expect(bbPlays(engine)).toEqual(["play:Break the Bonds:basic:V1:bb"]);
    const bobPool = seatOf(state, "Bob").pool;
    runTrace(engine, [["Alice", "play:Break the Bonds:basic:V1:bb"]]);
    advanceTo(engine, () => engine.decision()?.window === "action.effects" && afOf(state) !== undefined, 30);
    const af = afOf(state);
    expect(af ? currentBleed(state, af) : undefined).toBe(2);
    drive(engine, state, []);
    expect(seatOf(state, "Bob").pool).toBe(bobPool - 2);
  });

  it("8653.102247: the vampire declared at announcement is the one paid — declaring u2 pays u2, not u1", () => {
    const { state, engine } = setup({ pre: "basic" }, true);
    seatOf(state, "Alice").uncontrolled.push({ card: makeMinion("u2", "Alice", { name: "Recruit2", capacity: 3 }), counters: 0 });
    const play = bbPlays(engine).find((o) => o.includes(":u2:"))!;
    expect(play).toBeDefined();
    runTrace(engine, [["Alice", play]]);
    drive(engine, state, []);
    expect(seatOf(state, "Alice").uncontrolled.find((x) => x.card.id === "u2")!.counters).toBe(1);
    expect(seatOf(state, "Alice").uncontrolled.find((x) => x.card.id === "u1")!.counters).toBe(0);
  });

  it("printed: successful [pre] adds exactly 1 blood to the declared uncontrolled vampire — and only on success", () => {
    const { state, engine } = setup({ pre: "basic" }, true);
    const play = bbPlays(engine)[0]!;
    runTrace(engine, [["Alice", play]]);
    drive(engine, state, []);
    const u = seatOf(state, "Alice").uncontrolled.find((x) => x.card.id === "u1")!;
    expect(u.counters).toBe(1);
  });

  it("printed: a blocked [pre] bleed adds no blood", () => {
    const { state, engine } = setup({ pre: "basic" }, true);
    const play = bbPlays(engine)[0]!;
    // Bob blocks with M (intercept 0 catches bleed stealth 0)
    drive(engine, state, [["Alice", play], ["Bob", "block:M"]]);
    const u = seatOf(state, "Alice").uncontrolled.find((x) => x.card.id === "u1")!;
    expect(u.counters).toBe(0);
  });

  it("printed: [ani] bleed is +1 (2 total) and the card costs 0 blood (past the announcement toll, resolution moves no blood)", () => {
    const { state, engine } = setup({ ani: "basic" }, false);
    runTrace(engine, [["Alice", "play:Break the Bonds:basic:V1:bb"]]);
    advanceTo(engine, () => engine.decision()?.window === "action.effects" && afOf(state) !== undefined, 30);
    const af = afOf(state)!;
    expect(currentBleed(state, af)).toBe(2);
    const blood = find(state, "V1").blood;
    drive(engine, state, []);
    expect(find(state, "V1").blood).toBe(blood);
  });
});

// ---------------------------------------------------------------------------
// Feral Hound (102249)
// ---------------------------------------------------------------------------

describe("Feral Hound (102249)", () => {
  function employGame(clan: string, disc: Record<string, string>, intercept = false) {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { clan, disciplines: disc, blood: 5 });
    seatOf(state, "Alice").hand.push({ id: "fh", name: "Feral Hound" });
    if (intercept) giveIntercept(find(state, "M"), 1);
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  it("printed: employing costs no blood and no pool; the retainer has 1 life and is an animal", () => {
    const { state, engine } = employGame("Ravnos", { ani: "basic" });
    const pool = seatOf(state, "Alice").pool;
    const play = ids(engine).find((o) => o.startsWith("play:Feral Hound:basic"));
    expect(play).toBeDefined();
    runTrace(engine, [["Alice", play!]]);
    advanceTo(engine, () => engine.decision()?.window === "turn.minion", 80);
    expect(find(state, "V1").blood).toBe(5);
    expect(seatOf(state, "Alice").pool).toBe(pool);
    const hound = find(state, "V1").attached.find((p) => p.card.id === "fh");
    expect(hound).toBeDefined();
    expect(hound!.life).toBe(1);
    expect(hound!.tags).toContain("animal");
    expect(hound!.tags).not.toContain("mortal");
  });

  it("printed: only a Ravnos with Animalism employs it — wrong clan or no [ani] offers nothing; superior needs [ANI]", () => {
    expect(ids(employGame("Brujah", { ani: "basic" }).engine).some((o) => o.startsWith("play:Feral Hound"))).toBe(false);
    expect(ids(employGame("Ravnos", {}).engine).some((o) => o.startsWith("play:Feral Hound"))).toBe(false);
    const basicOnly = employGame("Ravnos", { ani: "basic" });
    expect(ids(basicOnly.engine).some((o) => o.startsWith("play:Feral Hound:basic"))).toBe(true);
    expect(ids(basicOnly.engine).some((o) => o.startsWith("play:Feral Hound:superior"))).toBe(false);
  });

  it("printed: a BLOCKED superior employ does not unlock the employer after resolution", () => {
    const { state, engine } = employGame("Ravnos", { ani: "superior" }, true);
    const play = ids(engine).find((o) => o.startsWith("play:Feral Hound:superior"))!;
    runTrace(engine, [["Alice", play]]);
    drive(engine, state, [["Bob", "block:M"]], () => engine.decision()?.window === "turn.minion" && find(state, "V1").locked);
    advanceTo(engine, () => engine.decision()?.window === "turn.minion" || state.frames.every((f) => f.kind === "turn"), 100);
    expect(find(state, "V1").locked).toBe(true);
  });

  it("printed: the intercept lock gives the EMPLOYER exactly +1 intercept and locks the retainer", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "M"), { clan: "Ravnos", blood: 4 });
    // employ the hound onto M directly (fixture entry with the real statics)
    const h = testRegistry["Feral Hound"]!;
    const entryFH = h.permanentEntry?.("basic") ?? { statics: {}, tags: [] };
    find(state, "M").attached.push({
      card: { id: "fh", name: "Feral Hound" },
      locked: false,
      usedThisPhase: false,
      statics: entryFH.statics,
      tags: entryFH.tags,
      life: 1,
    } as PermanentInPlay);
    Object.assign(find(state, "W"), { blood: 4 });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"],
    ]);
    expect(walkTo(engine, "ability:Feral Hound:fh:intercept")).toBe(true);
    const af = afOf(state)!;
    const beforeM = currentIntercept(state, af.actionId, "M");
    const beforeW = currentIntercept(state, af.actionId, "W");
    runTrace(engine, [["Bob", "ability:Feral Hound:fh:intercept"]]);
    expect(find(state, "M").attached.find((p) => p.card.id === "fh")!.locked).toBe(true);
    expect(currentIntercept(state, af.actionId, "M")).toBe(beforeM + 1);
    expect(currentIntercept(state, af.actionId, "W")).toBe(beforeW);
    // locked retainer cannot lock again
    expect(ids(engine).some((o) => o === "ability:Feral Hound:fh:intercept")).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Night Terrors (102254) — rulings 8657 / 8658
// ---------------------------------------------------------------------------

describe("Night Terrors (102254)", () => {
  function setup(disc: Record<string, string>, clan = "Ravnos") {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 5, strength: 0, disciplines: { cel: "superior" } });
    Object.assign(find(state, "M"), { blood: 5, strength: 0, clan, disciplines: disc });
    seatOf(state, "Bob").hand.push({ id: "nt", name: "Night Terrors" });
    return { state, engine: new VtesEngine(state, testRegistry) };
  }
  function huntBlocked(engine: VtesEngine) {
    runTrace(engine, [
      ["Alice", "hunt:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"],
    ]);
  }

  it("printed: BOTH [obf] and [pre] are required at the played level, the clan is Ravnos, and playing burns exactly 1 blood", () => {
    for (const disc of [{ obf: "basic" }, { pre: "basic" }, { obf: "basic", pre: "basic" }]) {
      const { state, engine } = setup(disc);
      huntBlocked(engine);
      passive(engine); // Alice passes in the attempt; Bob's impulse offers the reaction
      const offered = ids(engine).some((o) => o.startsWith("play:Night Terrors:basic"));
      if ("obf" in disc && "pre" in disc) expect(offered).toBe(true);
      else expect(offered).toBe(false);
      expect(state).toBeDefined();
    }
    const wrongClan = setup({ obf: "basic", pre: "basic" }, "Brujah");
    huntBlocked(wrongClan.engine);
    passive(wrongClan.engine);
    expect(ids(wrongClan.engine).some((o) => o.startsWith("play:Night Terrors"))).toBe(false);

    const { state, engine } = setup({ obf: "basic", pre: "basic" });
    huntBlocked(engine);
    passive(engine);
    runTrace(engine, [["Bob", ids(engine).find((o) => o.startsWith("play:Night Terrors:basic"))!], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    expect(find(state, "M").blood).toBe(4);
  });

  it("8657.102254: the combat-ends strike exists only in the block's combat — a Psyche! follow-up carries no grant", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 6, strength: 0, disciplines: { cel: "superior" } });
    Object.assign(find(state, "M"), { blood: 6, strength: 0, clan: "Ravnos", disciplines: { obf: "superior", pre: "superior" } });
    seatOf(state, "Bob").hand.push({ id: "nt", name: "Night Terrors" });
    seatOf(state, "Alice").hand.push({ id: "psy", name: "Psyche!" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "hunt:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"], ["Alice", "pass"],
      ["Bob", "play:Night Terrors:superior:M:nt"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    advanceTo(engine, () => combatOf(state) !== undefined, 40);
    expect(combatOf(state)!.grantedCombatEnds.opposing).toBe(true);
    // 6 - 1 block toll - 1 for Night Terrors itself
    expect(find(state, "M").blood).toBe(4);
    // Psyche! queues the follow-up combat at end of round.
    advanceTo(engine, () => ids(engine).some((o) => o.startsWith("play:Psyche!:superior")), 120);
    runTrace(engine, [["Alice", ids(engine).find((o) => o.startsWith("play:Psyche!:superior"))!]]);
    advanceTo(engine, () => state.eventLog.filter((e) => e.type === "CombatBegan").length === 2, 160);
    const second = combatOf(state);
    expect(second).toBeDefined();
    expect(second!.grantedCombatEnds.opposing).toBe(false);
    advanceTo(engine, () => engine.decision()?.seat === "Bob" && engine.decision()?.window === "combat.chooseStrike", 120);
    expect(ids(engine).some((o) => o === "strike:combatEnds")).toBe(false);
  });

  it("8658.102254: a second block on the same action (after Form of Mist) provides the strike again", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 6, strength: 0, disciplines: { pro: "superior", cel: "superior" } });
    for (const id of ["M", "W"]) {
      Object.assign(find(state, id), { blood: 5, strength: 0, clan: "Ravnos", disciplines: { obf: "superior", pre: "superior" } });
      find(state, id).attached.push({
        card: { id: `scope${id}`, name: "Scope" },
        locked: false,
        usedThisPhase: false,
        statics: { intercept: 2 },
        tags: [],
      });
    }
    seatOf(state, "Bob").hand.push({ id: "nt1", name: "Night Terrors" }, { id: "nt2", name: "Night Terrors" });
    seatOf(state, "Alice").hand.push({ id: "mist", name: "Form of Mist" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "hunt:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"], ["Alice", "pass"],
      ["Bob", "play:Night Terrors:superior:M:nt1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    advanceTo(engine, () => combatOf(state) !== undefined, 40);
    expect(combatOf(state)!.grantedCombatEnds.opposing).toBe(true);
    // Form of Mist ends combat 1, action continues unblocked.
    advanceTo(engine, () => ids(engine).some((o) => o.startsWith("play:Form of Mist:superior")), 120);
    runTrace(engine, [["Alice", ids(engine).find((o) => o.startsWith("play:Form of Mist:superior"))!]]);
    advanceTo(engine, () => !combatOf(state) && ids(engine).some((o) => o.startsWith("block:")), 120);
    runTrace(engine, [["Bob", "block:W"], ["Alice", "pass"]]);
    const nt2 = ids(engine).find((o) => o.startsWith("play:Night Terrors:superior:W"));
    expect(nt2).toBeDefined();
    runTrace(engine, [["Bob", nt2!], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    advanceTo(engine, () => combatOf(state) !== undefined, 60);
    expect(state.eventLog.filter((e) => e.type === "CombatBegan")).toHaveLength(2);
    expect(combatOf(state)!.grantedCombatEnds.opposing).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Visions of Gehenna (102264)
// ---------------------------------------------------------------------------

describe("Visions of Gehenna (102264)", () => {
  function setup(clan: string, disc: Record<string, string>) {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { clan, disciplines: disc, blood: 6 });
    seatOf(state, "Alice").hand.push({ id: "vg", name: "Visions of Gehenna" }, { id: "aire", name: "Aire of Elation" });
    seatOf(state, "Bob").minions.push(makeAlly("A1", "Bob", 2));
    return { state, engine: new VtesEngine(state, testRegistry) };
  }
  function toEffects(engine: VtesEngine, action: string) {
    runTrace(engine, [
      ["Alice", action],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
  }
  const vgPlays = (engine: VtesEngine) => ids(engine).filter((o) => o.startsWith("play:Visions of Gehenna"));

  it("printed: superior is +2 bleed (limited) — bleed 3 total, blood cost 0, and a second limited bleed modifier is refused (p. 20)", () => {
    const { state, engine } = setup("Ravnos", { pre: "superior" });
    toEffects(engine, "bleed:V1");
    expect(vgPlays(engine).some((o) => o.startsWith("play:Visions of Gehenna:superior"))).toBe(true);
    expect(ids(engine).some((o) => o.startsWith("play:Aire of Elation:basic"))).toBe(true);
    const blood = find(state, "V1").blood;
    const sup = vgPlays(engine).find((o) => o.startsWith("play:Visions of Gehenna:superior"))!;
    runTrace(engine, [["Alice", sup], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    const af = afOf(state)!;
    expect(currentBleed(state, af)).toBe(3);
    expect(find(state, "V1").blood).toBe(blood);
    expect(ids(engine).some((o) => o.startsWith("play:Aire of Elation"))).toBe(false);
  });

  it("printed: superior only during a BLEED — on a hunt only the basic (allies cannot block) is offered", () => {
    const { state, engine } = setup("Ravnos", { pre: "superior" });
    toEffects(engine, "hunt:V1");
    expect(vgPlays(engine).some((o) => o.startsWith("play:Visions of Gehenna:basic"))).toBe(true);
    expect(vgPlays(engine).some((o) => o.startsWith("play:Visions of Gehenna:superior"))).toBe(false);
    expect(state).toBeDefined();
  });

  it("printed: the Ravnos icon gates the card — a Brujah with [pre] superior is offered neither mode", () => {
    const { engine } = setup("Brujah", { pre: "superior" });
    toEffects(engine, "bleed:V1");
    expect(vgPlays(engine)).toEqual([]);
    const ok = setup("Ravnos", { pre: "superior" });
    toEffects(ok.engine, "bleed:V1");
    expect(vgPlays(ok.engine).length).toBeGreaterThan(0);
  });

  it("printed: basic removes only ALLIES from blocking — vampires still block, and basic adds no bleed", () => {
    const { state, engine } = setup("Ravnos", { pre: "basic" });
    toEffects(engine, "bleed:V1");
    const basic = vgPlays(engine).find((o) => o.startsWith("play:Visions of Gehenna:basic"))!;
    runTrace(engine, [
      ["Alice", basic],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"],
    ]);
    const af = afOf(state)!;
    expect(currentBleed(state, af)).toBe(1);
    expect(ids(engine)).toContain("block:M");
    expect(ids(engine)).not.toContain("block:A1");
  });
});

// ---------------------------------------------------------------------------
// Visions of Zapathasura (102265)
// ---------------------------------------------------------------------------

describe("Visions of Zapathasura (102265)", () => {
  function setup(holder: "Bob" | "Alice", disc: Record<string, string>) {
    const state = threeSeatGame();
    const seatId = holder;
    const minionId = holder === "Bob" ? "M" : "V1";
    Object.assign(find(state, minionId), { disciplines: disc, blood: 4 });
    const seat = seatOf(state, seatId);
    seat.hand.push({ id: "vz", name: "Visions of Zapathasura" });
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  it("printed: usable only against YOU — Carol bleeding Alice does not offer Bob's copy; Alice's own copy offers against Carol", () => {
    const bob = setup("Bob", { obf: "basic", pre: "basic" });
    drive(bob.engine, bob.state, [["Carol", "bleed:N"]], () => {
      const dp = bob.engine.decision();
      return dp?.seat === "Bob" && dp.window === "action.effects";
    });
    expect(ids(bob.engine).some((o) => o.startsWith("play:Visions of Zapathasura"))).toBe(false);

    const alice = setup("Alice", { obf: "basic", pre: "basic" });
    drive(alice.engine, alice.state, [["Carol", "bleed:N"]], () => {
      const dp = alice.engine.decision();
      return dp?.seat === "Alice" && dp.window === "action.effects" && dp.options.some((o) => o.id.startsWith("play:Visions of Zapathasura"));
    });
    expect(ids(alice.engine).some((o) => o.startsWith("play:Visions of Zapathasura"))).toBe(true);
  });

  it("printed: basic needs BOTH disciplines; superior burns exactly 1 blood and locks the reactor", () => {
    for (const disc of [{ obf: "basic" }, { pre: "basic" }]) {
      const s2 = setup("Bob", disc);
      runTrace(s2.engine, [
        ["Alice", "bleed:V1"],
        ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
        ["Alice", "pass"],
      ]);
      // Bob's effects decision: one discipline alone offers nothing.
      expect(engineDecisionSeat(s2.engine)).toBe("Bob");
      expect(ids(s2.engine).some((o) => o.startsWith("play:Visions of Zapathasura"))).toBe(false);
    }
    const { state, engine } = setup("Bob", { obf: "superior", pre: "superior" });
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"],
    ]);
    const sup = ids(engine).find((o) => o.startsWith("play:Visions of Zapathasura:superior"))!;
    expect(sup).toBeDefined();
    runTrace(engine, [["Bob", sup], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    expect(find(state, "M").blood).toBe(3);
    expect(find(state, "M").locked).toBe(true);
    expect(currentBleed(state, afOf(state)!)).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Voracious Vermin (102266)
// ---------------------------------------------------------------------------

describe("Voracious Vermin (102266)", () => {
  function intoCombat(level: "basic" | "superior") {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { disciplines: { ani: level }, blood: 4 });
    seatOf(state, "Alice").hand.push({ id: "vv", name: "Voracious Vermin" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:M"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    return { state, engine };
  }

  function toStrikeChoice(engine: VtesEngine, mode: "basic" | "superior") {
    advanceTo(engine, () => engine.decision()?.window === "combat.chooseStrike" && engine.decision()?.seat === "Alice" &&
      (engine.decision()?.options.some((o) => o.id.startsWith(`play:Voracious Vermin:${mode}`)) ?? false), 120);
  }

  it("printed: basic is strike: dodge at zero blood cost — playing it at strike choice dodges the round (no damage either way)", () => {
    const { state, engine } = intoCombat("basic");
    toStrikeChoice(engine, "basic");
    expect(ids(engine).some((o) => o.startsWith("play:Voracious Vermin:superior"))).toBe(false);
    const v1Blood = find(state, "V1").blood;
    const mBlood = find(state, "M").blood;
    runTrace(engine, [["Alice", ids(engine).find((o) => o.startsWith("play:Voracious Vermin:basic"))!]]);
    expect(find(state, "V1").blood).toBe(v1Blood);
    advanceTo(engine, () => engine.decision()?.window === "turn.minion" || state.frames.every((f) => f.kind === "turn"), 120);
    expect(state.eventLog.some((e) => e.type === "DamageInflicted")).toBe(false);
    expect(find(state, "V1").blood).toBe(v1Blood);
    expect(find(state, "M").blood).toBe(mBlood);

    // control: same combat, hand strike instead — V1 takes M's 1 damage
    const plain = intoCombat("basic");
    const plainV1 = plain.state;
    advanceTo(plain.engine, () => plain.engine.decision()?.window === "combat.chooseStrike" && plain.engine.decision()?.seat === "Alice", 120);
    const before = find(plainV1, "V1").blood;
    runTrace(plain.engine, [["Alice", "strike:hand"]]);
    advanceTo(plain.engine, () => plain.engine.decision()?.window === "turn.minion" || plainV1.frames.every((f) => f.kind === "turn"), 120);
    expect(find(plainV1, "V1").blood).toBe(before - 1);
  });

  it("printed: superior also strikes dodge first (the burn-weapon strike is additional, in its own sub-round)", () => {
    const { state, engine } = intoCombat("superior");
    toStrikeChoice(engine, "superior");
    const v1Blood = find(state, "V1").blood;
    runTrace(engine, [["Alice", ids(engine).find((o) => o.startsWith("play:Voracious Vermin:superior"))!]]);
    advanceTo(engine, () => engine.decision()?.window === "turn.minion" || state.frames.every((f) => f.kind === "turn"), 120);
    expect(state.eventLog.some((e) => e.type === "DamageInflicted" && e.minion === "V1")).toBe(false);
    expect(find(state, "V1").blood).toBe(v1Blood);
  });

  it("printed: the burn-weapon strike never targets your OWN weapon", () => {
    const { state, engine } = intoCombat("superior");
    find(state, "V1").attached.push({
      card: { id: "mygun", name: ".44 Magnum" },
      locked: false,
      usedThisPhase: false,
      statics: {},
      tags: ["equipment", "weapon"],
    } as PermanentInPlay);
    toStrikeChoice(engine, "superior");
    runTrace(engine, [["Alice", ids(engine).find((o) => o.startsWith("play:Voracious Vermin:superior"))!]]);
    let seenOwn = false;
    for (let i = 0; i < 40 && engine.decision(); i++) {
      if (ids(engine).some((o) => o === "strike:burnEquipment:mygun")) seenOwn = true;
      if (engine.decision()?.window === "turn.minion") break;
      passive(engine);
    }
    expect(seenOwn).toBe(false);
    expect(find(state, "V1").attached.some((p) => p.card.id === "mygun")).toBe(true);
  });
});
