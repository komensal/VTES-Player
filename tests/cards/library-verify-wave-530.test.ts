/**
 * Wave 530 — TWDA archetype crypt and library (tier 0): Owain Evans
 * (8923/8924.201087), Xaviar base + ADV (9039.201478), Stanislava, Mark
 * Decker, Jephta Hester, Poison Pill (8070/8071.101406), Instantaneous
 * Transformation (7777.100994), Forced March (7591/7592.100761), Monastery
 * of Shadows, Political Stranglehold. Official text: data/vtes-raw.json.
 *
 * Rulings:
 * // ANK 20210226: the Forced March burn is covered below with Adana.
 * // LSJ 20010714 (Xaviar keeps title across sects): not applicable — sect
 * // changes keep a crypt-printed title in the engine already (title field).
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { combatStrikeStrength, currentBleed, VtesEngine } from "../../src/engine/index.ts";
import { importCryptCard } from "../../src/ui/cardinfo.ts";
import { makeAlly, makeMinion, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];
const find = (s: GameState, id: string): MinionState =>
  s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;

function withAbility(m: MinionState, name: string): void {
  const c = testRegistry[name]!.cryptEntry!();
  m.attached.push({
    card: { id: `${m.id}-self`, name }, controller: m.controller, owner: m.controller,
    locked: false, usedThisPhase: false, statics: c.statics, tags: c.tags,
  });
}

function minionPhase(state: GameState): VtesEngine {
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true, edgeDone: true, unlockAbilitiesDone: true });
  return new VtesEngine(state, testRegistry);
}

function step(e: VtesEngine): void {
  const o = ids(e);
  e.choose(o.find((x) => x === "pass") ?? o.find((x) => x === "strike:hand") ??
    o.find((x) => x === "press:end") ?? o.find((x) => x === "end") ?? o[0]!);
}

/** Pass until `want` is offered; false once the turn has nothing left. */
function walk(e: VtesEngine, want: (id: string) => boolean): boolean {
  for (let i = 0; i < 80; i++) {
    const o = ids(e);
    if (o.some(want)) return true;
    if (!e.decision() || o.includes("end")) return false;
    step(e);
  }
  return false;
}

/** V1 bleeds, W blocks: the combat frame. */
function fight(setup: (s: GameState) => void): { state: GameState; engine: VtesEngine } {
  const state = threeSeatGame();
  state.seats[0]!.hand = [];
  state.seats[1]!.hand = [];
  setup(state);
  const engine = minionPhase(state);
  engine.choose("bleed:V1");
  expect(walk(engine, (i) => i === "block:W")).toBe(true);
  engine.choose("block:W");
  for (let i = 0; i < 20 && !state.frames.some((f) => f.kind === "combat"); i++) step(engine);
  expect(state.frames.some((f) => f.kind === "combat")).toBe(true);
  return { state, engine };
}

const combat = (s: GameState) => {
  const f = s.frames.find((x) => x.kind === "combat");
  if (f?.kind !== "combat") throw new Error("no combat");
  return f;
};

// ---------------------------------------------------------------------------
// Owain Evans
// ---------------------------------------------------------------------------

const OWAIN = "Owain Evans, The Wanderer (G3)";
const feeds = (e: VtesEngine) => ids(e).filter((i) => i.startsWith(`ability:${OWAIN}:`));
/** The acting player passes the opportunity first (p. 27). */
const toBob = (e: VtesEngine) => { if (e.decision()?.seat === "Alice") e.choose("pass"); };

/** Alice's unlock phase; Owain is Bob's W. */
function unlockPhase(setup: (owain: MinionState, s: GameState) => void = () => {}) {
  const state = threeSeatGame();
  const owain = find(state, "W");
  Object.assign(owain, { capacity: 8, blood: 3 });
  withAbility(owain, OWAIN);
  setup(owain, state);
  Object.assign(state.frames[0]!, { phase: "unlock", unlockDone: true, edgeDone: true, unlockAbilitiesDone: false });
  return { state, owain, engine: new VtesEngine(state, testRegistry) };
}

describe("Owain Evans, The Wanderer (201087)", () => {
  it("gives 1 blood from the bank to a vampire of the unlocking Methuselah", () => {
    const { state, engine } = unlockPhase();
    toBob(engine);
    expect(engine.decision()!.seat).toBe("Bob");
    expect(feeds(engine)).toEqual([`ability:${OWAIN}:W-self:feed:V1`]);
    const pools = state.seats.map((s) => s.pool);
    engine.choose(feeds(engine)[0]!);
    expect(find(state, "V1").blood).toBe(3);
    expect(state.seats.map((s) => s.pool)).toEqual(pools);
  });

  it("only to vampires of that Methuselah, with room for blood", () => {
    const { engine } = unlockPhase((_o, s) => {
      find(s, "V1").blood = 5;
      s.seats[0]!.minions.push(makeAlly("A", "Alice", 2));
    });
    toBob(engine);
    expect(feeds(engine)).toEqual([]);
  });

  it("LSJ 20040127 (8923.201087): once each unlock phase, even if control changes", () => {
    const { state, owain, engine } = unlockPhase();
    toBob(engine);
    engine.choose(feeds(engine)[0]!);
    expect(feeds(engine)).toEqual([]);
    state.seats[1]!.minions = state.seats[1]!.minions.filter((m) => m !== owain);
    owain.controller = "Carol";
    owain.attached[0]!.controller = "Carol";
    state.seats[2]!.minions.push(owain);
    expect(feeds(engine)).toEqual([]);
  });

  it("not while Owain is in torpor", () => {
    const { engine } = unlockPhase((o) => { o.inTorpor = true; });
    toBob(engine);
    expect(feeds(engine)).toEqual([]);
  });

  it("LSJ 20100723 (8924.201087): only once the acting player passes the opportunity, after mandatory effects", () => {
    const { engine } = unlockPhase((_o, s) => {
      s.seats[0]!.permanents.push({
        card: { id: "ar", name: "Anarch Revolt" }, controller: "Alice", owner: "Alice",
        locked: false, usedThisPhase: false, statics: { unlockDrain: 1 } as never, tags: ["anarchRevolt"],
      });
      Object.assign(s.frames[0]!, { pendingUnlockEffects: [{ cardId: "ar", key: "unlockDrain", label: "Anarch Revolt" }] });
    });
    expect(engine.decision()!.seat).toBe("Alice");
    expect(feeds(engine)).toEqual([]);
    expect(ids(engine)).not.toContain("pass");
  });
});

// ---------------------------------------------------------------------------
// Xaviar
// ---------------------------------------------------------------------------

const XAVIAR = "Xaviar (G3)";
const XAVIAR_ADV = "Xaviar (G3 ADV)";
const surge = (e: VtesEngine) => ids(e).filter((i) => i.endsWith(":strength"));

describe("Xaviar (201477)", () => {
  const xaviar = (blood: number) => fight((s) => {
    const v = find(s, "V1");
    Object.assign(v, { capacity: 10, blood });
    withAbility(v, XAVIAR);
  });

  it("burns 2 blood before range for +2 strength for the rest of combat, once each combat", () => {
    const { state, engine } = xaviar(5);
    expect(walk(engine, (i) => i.endsWith(":strength"))).toBe(true);
    expect(engine.decision()!.window).toBe("combat.beforeRange");
    const before = combatStrikeStrength(state, combat(state), "acting");
    engine.choose(surge(engine)[0]!);
    expect(find(state, "V1").blood).toBe(3);
    expect(combatStrikeStrength(state, combat(state), "acting")).toBe(before + 2);
    combat(state).round = 2;
    expect(combatStrikeStrength(state, combat(state), "acting")).toBe(before + 2);
    expect(surge(engine)).toEqual([]);
  });

  it("not with less than 2 blood", () => {
    const { engine } = xaviar(1);
    expect(walk(engine, (i) => i.endsWith(":strength"))).toBe(false);
  });
});

function referendum(setup: (x: MinionState, s: GameState) => void = () => {}, against = false, by = "V1") {
  const state = threeSeatGame();
  const v = find(state, "V1");
  Object.assign(v, { capacity: 10, blood: 5, title: "justicar", sect: "camarilla" });
  withAbility(v, XAVIAR_ADV);
  state.seats[0]!.hand = [{ id: "au", name: "Anarchist Uprising" }];
  setup(v, state);
  const engine = minionPhase(state);
  engine.choose(ids(engine).find((i) => i.startsWith("play:Anarchist Uprising") && i.includes(`:${by}`))!);
  let offered = false;
  for (let i = 0; i < 100 && state.frames.length > 1; i++) {
    const o = ids(engine);
    const unlock = o.find((x) => x === `ability:${XAVIAR_ADV}:V1-self:unlock`);
    if (unlock) {
      offered = true;
      engine.choose(unlock);
      continue;
    }
    const no = against ? o.find((x) => x === "vote:W:against") : o.find((x) => x === `vote:${by}:for`);
    if (no) engine.choose(no);
    else step(engine);
  }
  return { state, offered };
}

describe("Xaviar (G3 ADV) (201478)", () => {
  it("can unlock after a referendum he called passes", () => {
    const { state, offered } = referendum();
    expect(state.eventLog.some((e) => e.type === "ReferendumResolved" && e.passed)).toBe(true);
    expect(offered).toBe(true);
    expect(find(state, "V1").locked).toBe(false);
  });

  it("not after one that fails", () => {
    const { state, offered } = referendum((_x, s) => { find(s, "W").title = "justicar"; }, true);
    expect(state.eventLog.some((e) => e.type === "ReferendumResolved" && !e.passed)).toBe(true);
    expect(offered).toBe(false);
    expect(find(state, "V1").locked).toBe(true);
  });

  it("not after a referendum another vampire called", () => {
    const { state, offered } = referendum((x, s) => {
      x.locked = true;
      s.seats[0]!.minions.push(makeMinion("V2", "Alice", { title: "justicar", sect: "camarilla", blood: 5 }));
    }, false, "V2");
    expect(state.eventLog.some((e) => e.type === "ReferendumResolved" && e.passed)).toBe(true);
    expect(offered).toBe(false);
    expect(find(state, "V1").locked).toBe(true);
  });

  it("ANK 20180524 (9039.201478): merged is Camarilla Justicar, keeps the base abilities, loses anarch", () => {
    const state = threeSeatGame();
    const printed = importCryptCard(201477);
    const base = makeMinion("b1", "Alice", {
      name: printed.name, capacity: printed.capacity, clan: printed.clan, sect: "anarch", blood: 4,
    });
    withAbility(base, XAVIAR);
    state.seats[0]!.minions.push(base);
    const incoming = importCryptCard(201478);
    const adv = makeMinion("a1", "Alice", {
      name: incoming.name, capacity: incoming.capacity, clan: incoming.clan, sect: incoming.sect,
      title: incoming.title, inUncontrolledRegion: true,
    });
    withAbility(adv, XAVIAR_ADV);
    adv.attached[0]!.card.id = "a1";
    state.seats[0]!.uncontrolled.push({ card: adv, counters: 0 });
    state.seats[0]!.pool = 10;
    Object.assign(state.frames[0]!, { phase: "influence", transfersLeft: 4, unlockDone: true, edgeDone: true, unlockAbilitiesDone: true });
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("inf:merge:b1:a1");
    const merged = find(state, "b1");
    expect(merged.sect).toBe("camarilla");
    expect(merged.title).toBe("justicar");
    expect(merged.attached.map((p) => p.card.name)).toEqual(expect.arrayContaining([XAVIAR, XAVIAR_ADV]));
  });
});

// ---------------------------------------------------------------------------
// Stanislava
// ---------------------------------------------------------------------------

const STANISLAVA = "Stanislava (G2)";

function retainer(m: MinionState): void {
  m.attached.push({
    card: { id: "ret", name: "Raven Spy" }, controller: m.controller, owner: m.controller,
    locked: false, usedThisPhase: false, statics: { strength: 2 }, tags: ["retainer"],
  });
}

describe("Stanislava (201312)", () => {
  const vsRetainer = (ability: boolean) => fight((s) => {
    if (ability) withAbility(find(s, "V1"), STANISLAVA);
    retainer(find(s, "W"));
  });

  it("retainers on the opposing minion lose their abilities for the combat, then get them back", () => {
    expect(combatStrikeStrength(vsRetainer(false).state, combat(vsRetainer(false).state), "opposing")).toBe(3);
    const { state, engine } = vsRetainer(true);
    expect(combatStrikeStrength(state, combat(state), "opposing")).toBe(1);
    for (let i = 0; i < 60 && state.frames.some((f) => f.kind === "combat"); i++) step(engine);
    expect(find(state, "W").attached.find((p) => p.card.id === "ret")!.statics.strength).toBe(2);
  });

  it("allies cannot block her; vampires can", () => {
    for (const ability of [false, true]) {
      const state = threeSeatGame();
      state.seats[0]!.hand = [];
      if (ability) withAbility(find(state, "V1"), STANISLAVA);
      state.seats[1]!.minions.push(makeAlly("A", "Bob", 2));
      const engine = minionPhase(state);
      engine.choose("bleed:V1");
      expect(walk(engine, (i) => i === "block:W")).toBe(true);
      expect(ids(engine).includes("block:A")).toBe(!ability);
    }
  });

  it("+2 bleed", () => {
    const state = threeSeatGame();
    state.seats[0]!.hand = [];
    withAbility(find(state, "V1"), STANISLAVA);
    const engine = minionPhase(state);
    engine.choose("bleed:V1");
    expect(currentBleed(state, state.frames.find((f) => f.kind === "action") as never)).toBe(3);
  });
});

// ---------------------------------------------------------------------------
// Mark Decker, Jephta Hester
// ---------------------------------------------------------------------------

describe("Mark Decker (200937)", () => {
  const strength = (werewolf: boolean) => {
    const { state } = fight((s) => {
      withAbility(find(s, "V1"), "Mark Decker (G3)");
      if (werewolf) {
        find(s, "W").attached.push({
          card: { id: "W", name: "Werewolf" }, locked: false, usedThisPhase: false, statics: {}, tags: ["werewolf"],
        });
      }
    });
    return combatStrikeStrength(state, combat(state), "acting");
  };

  it("+1 strength, and an additional +1 against a werewolf", () => {
    expect(strength(false)).toBe(2);
    expect(strength(true)).toBe(3);
  });
});

describe("Jephta Hester (200691)", () => {
  it("is a Sabbat Ventrue antitribu with no further ability", () => {
    const c = importCryptCard(200691);
    expect(c.sect).toBe("sabbat");
    expect(c.clan).toBe("Ventrue antitribu");
    expect(testRegistry["Jephta Hester (G4)"]!.cryptEntry!().statics).toEqual({});
  });
});

// ---------------------------------------------------------------------------
// Poison Pill
// ---------------------------------------------------------------------------

function pill(setup: (s: GameState) => void = () => {}, card = "Anarchist Uprising") {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { title: "prince", blood: 4 });
  state.seats[0]!.hand = [{ id: "au", name: "Anarchist Uprising" }];
  state.seats[1]!.hand = [{ id: "pp", name: "Poison Pill" }];
  setup(state);
  const engine = minionPhase(state);
  engine.choose(ids(engine).find((i) => i.startsWith(`play:${card}`))!);
  return { state, engine };
}

describe("Poison Pill (101406) rulings", () => {
  it("ANK 20180719-2 (8070.101406): a pool decrease in the referendum (PoolBurned covers paying and burning) is mirrored", () => {
    const { state, engine } = pill();
    expect(walk(engine, (i) => i.startsWith("play:Poison Pill"))).toBe(true);
    engine.choose(ids(engine).find((i) => i.startsWith("play:Poison Pill"))!);
    for (let i = 0; i < 100 && state.frames.length > 1; i++) {
      const v = ids(engine).find((x) => x === "vote:V1:for");
      if (v) engine.choose(v);
      else step(engine);
    }
    // Alice loses 1 (her minion) plus the 2 Bob lost.
    expect(state.seats[0]!.pool).toBe(7);
  });

  it("printed: only before votes are cast", () => {
    const { engine } = pill();
    expect(walk(engine, (i) => i === "vote:V1:for")).toBe(true);
    engine.choose("vote:V1:for");
    expect(walk(engine, (i) => i.startsWith("play:Poison Pill"))).toBe(false);
  });

  it("PIB 20150105 / LSJ 19980107 (G00022): not in an automatically passing referendum", () => {
    const { engine } = pill((s) => {
      (s as unknown as { autoPassNextReferendum?: boolean }).autoPassNextReferendum = true;
    });
    expect(walk(engine, (i) => i.startsWith("play:Poison Pill"))).toBe(false);
  });
  // 8071.101406 (ANK 20180813 / LSJ 20041025, loss not netted) is pinned in
  // referendum-outcomes.test.ts "with Ancient Influence …" and wave-358.
  it("ANK 20180813 (8071.101406): LSJ 20041025 — a gain is never netted against the loss", () => {
    const { state, engine } = pill((s) => {
      s.seats[0]!.hand = [{ id: "ai", name: "Ancient Influence" }];
      find(s, "V1").capacity = 6;
      s.seats[1]!.minions = [find(s, "W")];
      Object.assign(find(s, "W"), { capacity: 4 });
    }, "Ancient Influence");
    expect(walk(engine, (i) => i.startsWith("play:Poison Pill"))).toBe(true);
    engine.choose(ids(engine).find((i) => i.startsWith("play:Poison Pill"))!);
    for (let i = 0; i < 100 && state.frames.length > 1; i++) {
      const o = ids(engine);
      const pick = o.find((x) => x === "vote:V1:for") ??
        o.find((x) => x === "choice:Ancient Influence:ai:tableVampireChoice:W");
      if (pick) engine.choose(pick);
      else step(engine);
    }
    const losses = state.eventLog.filter((e) => e.type === "PoolBurned" && e.seat === "Alice");
    expect(losses.at(-1)).toMatchObject({ amount: 5 });
  });
});

// ---------------------------------------------------------------------------
// Instantaneous Transformation and Forced March
// ---------------------------------------------------------------------------

const playsOf = (e: VtesEngine, name: string) => ids(e).filter((i) => i.startsWith(`play:${name}:`));

/** V1 bleeds unblocked with the card in hand, up to the after-resolution window. */
function afterBleed(card: string, tweak: (s: GameState) => void = () => {}) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), {
    blood: 5, disciplines: { cel: "superior", pro: "superior", for: "superior" },
  });
  state.seats[0]!.hand = [{ id: "x", name: card }];
  state.seats[1]!.hand = [];
  const engine = minionPhase(state);
  engine.choose("bleed:V1");
  tweak(state);
  for (let i = 0; i < 40 && engine.decision()?.window !== "action.afterResolution"; i++) {
    if (!state.frames.some((f) => f.kind === "action")) break;
    step(engine);
  }
  return { state, engine };
}

/** An unblocked action whose target has gone: it "fizzles" but succeeded. */
function fizzled(card: string) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), {
    sect: "anarch", blood: 8, disciplines: { cel: "superior", pro: "superior", for: "superior" },
  });
  find(state, "W").locked = true;
  state.seats[0]!.hand = [{ id: "mm", name: "Make the Misere" }, { id: "x", name: card }];
  state.seats[1]!.hand = [];
  const engine = minionPhase(state);
  engine.choose("play:Make the Misere:basic:V1:W:mm");
  for (let i = 0; i < 6; i++) engine.choose("pass");
  find(state, "W").locked = false;
  return { state, engine };
}

const MODES = [
  ["Instantaneous Transformation", ":superior:"],
  ["Forced March", ":basic:"],
] as const;

describe("after-resolution unlockers", () => {
  for (const [name, mode] of MODES) {
    for (const ruling of ["LSJ 19981028", "PIB 20150915", "ANK 20190425"]) {
      it(`${ruling}: ${name} is played after resolution, still during the action`, () => {
        const { state, engine } = afterBleed(name);
        expect(engine.decision()!.window).toBe("action.afterResolution");
        expect(state.frames.some((f) => f.kind === "action")).toBe(true);
        const play = playsOf(engine, name).find((i) => i.includes(mode))!;
        engine.choose(play);
        for (let i = 0; i < 20 && state.frames.some((f) => f.kind === "action"); i++) step(engine);
        expect(find(state, "V1").locked).toBe(false);
      });
    }

    it(`LSJ 20070411 (${name === "Forced March" ? "7592.100761" : "7777.100994"}): ${name} is playable even with nothing left to unlock`, () => {
      const { state, engine } = afterBleed(name, (s) => { find(s, "V1").locked = false; });
      expect(find(state, "V1").locked).toBe(false);
      expect(playsOf(engine, name).some((i) => i.includes(mode))).toBe(true);
    });

    it(`ANK 20220218: ${name}'s after-resolution unlock works on a fizzled but successful action`, () => {
      const { state, engine } = fizzled(name);
      expect(walk(engine, (i) => i.startsWith(`play:${name}:`) && i.includes(mode))).toBe(true);
      engine.choose(playsOf(engine, name).find((i) => i.includes(mode))!);
      for (let i = 0; i < 20 && state.frames.some((f) => f.kind === "action"); i++) step(engine);
      expect(state.eventLog.some((e) => e.type === "ActionResolved" && e.success)).toBe(true);
      expect(find(state, "V1").locked).toBe(false);
    });
  }

  for (const [name, mode] of MODES) {
    it(`${name}: one per vampire each turn, and not after a blocked action`, () => {
      for (const second of [true, false]) {
        const state = threeSeatGame();
        Object.assign(find(state, "V1"), {
          blood: 3, disciplines: { cel: "superior", pro: "superior", for: "superior" },
        });
        state.seats[0]!.hand = second ? [{ id: "x", name }, { id: "y", name }] : [{ id: "y", name }];
        state.seats[1]!.hand = [];
        const engine = minionPhase(state);
        engine.choose("bleed:V1");
        if (second) {
          expect(walk(engine, (i) => i.startsWith(`play:${name}:`) && i.includes(mode))).toBe(true);
          engine.choose(playsOf(engine, name).find((i) => i.includes(mode))!);
        }
        expect(walk(engine, (i) => i === "hunt:V1" || i === "end")).toBe(true);
        if (!second) continue;
        engine.choose("hunt:V1");
        expect(walk(engine, (i) => i.startsWith(`play:${name}:`) && i.includes(mode))).toBe(false);
      }
      const blocked = threeSeatGame();
      Object.assign(find(blocked, "V1"), {
        blood: 5, disciplines: { cel: "superior", pro: "superior", for: "superior" },
      });
      blocked.seats[0]!.hand = [{ id: "x", name }];
      blocked.seats[1]!.hand = [];
      const engine = minionPhase(blocked);
      engine.choose("bleed:V1");
      expect(walk(engine, (i) => i === "block:W")).toBe(true);
      engine.choose("block:W");
      expect(walk(engine, (i) => i.startsWith(`play:${name}:`) && i.includes(mode))).toBe(false);
    });
  }

  // 7591.100761 is the "after resolution" ruling (tests above), and its
  // second half: other "after resolution" modifiers go before or after it.
  for (const [first, second] of [[0, 1], [1, 0]] as const) {
    it(`LSJ 19981028 (7591.100761): ${MODES[second][0]} can follow ${MODES[first][0]} after resolution`, () => {
      const { engine } = afterBleed(MODES[first][0], (s) => {
        s.seats[0]!.hand.push({ id: "y", name: MODES[second][0] });
      });
      engine.choose(playsOf(engine, MODES[first][0]).find((i) => i.includes(MODES[first][1]))!);
      expect(walk(engine, (i) => i.startsWith(`play:${MODES[second][0]}:`) && i.includes(MODES[second][1]))).toBe(true);
    });
  }

  it("ANK 20210226: Forced March [CEL][FOR] burns a full 1 blood to unlock, even for Adana", () => {
    const state = threeSeatGame();
    const v = find(state, "V1");
    Object.assign(v, { blood: 5, capacity: 11, disciplines: { cel: "superior", for: "superior" } });
    withAbility(v, "Adana de Sforza (G4)");
    state.seats[0]!.hand = [{ id: "x", name: "Forced March" }];
    const engine = minionPhase(state);
    engine.choose("bleed:V1");
    expect(walk(engine, (i) => i === "block:W")).toBe(true);
    engine.choose("block:W");
    expect(walk(engine, (i) => i.startsWith("play:Forced March:superior"))).toBe(true);
    engine.choose(ids(engine).find((i) => i.startsWith("play:Forced March:superior"))!);
    let burn: string | undefined;
    for (let i = 0; i < 40 && !ids(engine).includes("end"); i++) {
      burn = ids(engine).find((x) => x.includes("Forced March") && x.includes("unlock"));
      if (burn) { engine.choose(burn); break; }
      step(engine);
    }
    expect(burn).toBeDefined();
    for (let i = 0; i < 20 && state.frames.some((f) => f.kind === "action"); i++) step(engine);
    expect(find(state, "V1").blood).toBe(4);
    expect(find(state, "V1").locked).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Monastery of Shadows, Political Stranglehold
// ---------------------------------------------------------------------------

describe("Monastery of Shadows (101238) and Political Stranglehold (101417)", () => {
  it("Monastery is unique, gives +1 stealth, and locking spends it", () => {
    const spec = testRegistry["Monastery of Shadows"]!;
    expect(spec.isUnique).toBe(true);
    const state = threeSeatGame();
    find(state, "V1").capacity = 8;
    state.seats[0]!.hand = [];
    state.seats[0]!.permanents.push({
      card: { id: "ms", name: "Monastery of Shadows" }, locked: false, usedThisPhase: false,
      statics: spec.permanentStatics ?? {}, tags: ["location"],
    });
    const engine = minionPhase(state);
    engine.choose("bleed:V1");
    expect(walk(engine, (i) => i === "block:M")).toBe(true);
    engine.choose("block:M");
    expect(walk(engine, (i) => i.startsWith("ability:Monastery of Shadows"))).toBe(true);
    engine.choose(ids(engine).find((i) => i.startsWith("ability:Monastery of Shadows"))!);
    expect(state.eventLog.some((e) => e.type === "StealthModified" && e.delta === 1)).toBe(true);
    expect(state.seats[0]!.permanents[0]!.locked).toBe(true);
    expect(walk(engine, (i) => i.startsWith("ability:Monastery of Shadows"))).toBe(false);
  });

  it("Stranglehold pays every capacity-8 vampire, 3 each", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { title: "innerCircle", sect: "camarilla", capacity: 8 });
    find(state, "W").capacity = 8;
    find(state, "M").capacity = 9;
    state.seats[2]!.minions.push(makeAlly("A", "Carol", 9));
    state.seats[0]!.hand = [{ id: "ps", name: "Political Stranglehold" }];
    const engine = minionPhase(state);
    engine.choose(ids(engine).find((i) => i.startsWith("play:Political Stranglehold"))!);
    for (let i = 0; i < 100 && state.frames.length > 1; i++) {
      const v = ids(engine).find((x) => x === "vote:V1:for");
      if (v) engine.choose(v);
      else step(engine);
    }
    expect(state.seats.map((s) => s.pool)).toEqual([13, 16, 10]);
  });

  it("Stranglehold: once per GAME, played by anyone on any earlier turn", () => {
    for (const earlier of [false, true]) {
      const state = threeSeatGame();
      Object.assign(find(state, "V1"), { title: "innerCircle", sect: "camarilla" });
      state.seats[0]!.hand = [{ id: "ps", name: "Political Stranglehold" }];
      if (earlier) {
        state.eventLog.push({ type: "CardPlayed", seat: "Carol", name: "Political Stranglehold", cardId: "old" } as never);
      }
      const engine = minionPhase(state);
      expect(ids(engine).some((i) => i.startsWith("play:Political Stranglehold"))).toBe(!earlier);
    }
  });
});
