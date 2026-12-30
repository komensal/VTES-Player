/**
 * openspec change weryfikacja-zasad-i-kart: Leila Monroe, Mozambique Allure,
 * the Path of Night, Hand of Conrad, Blanket of Night, Onaedo and the
 * trait-only Black Hand vampires. Text from data/vtes-raw.json.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { currentStealth, disciplinesOf, playCostFor, VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const v1 = (s: GameState) => s.seats[0]!.minions[0]!;
const bob = (s: GameState) => s.seats[1]!.minions[0]!;
const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];
const action = (s: GameState) => s.frames.some((f) => f.kind === "action");

/** Pass (never block) until `done`. */
function run(engine: VtesEngine, done: () => boolean) {
  for (let i = 0; i < 80 && !done(); i++) {
    const dp = engine.decision();
    if (!dp) return;
    const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ??
      dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
    runTrace(engine, [[dp.seat, o.id]]);
  }
}

function crypt(m: MinionState, name: string) {
  const entry = testRegistry[name]!.cryptEntry!();
  m.attached.push({ card: { id: m.id, name }, controller: m.controller, owner: m.controller,
    locked: false, usedThisPhase: false, statics: entry.statics, tags: entry.tags });
}

describe("Leila Monroe (G4)", () => {
  const name = "Leila Monroe (G4)";
  function table(tweak: (s: GameState) => void = () => {}) {
    const state = threeSeatGame();
    Object.assign(v1(state), { sect: "sabbat" });
    crypt(v1(state), name);
    Object.assign(bob(state), { sect: "anarch", blood: 0 });
    tweak(state);
    return { state, engine: new VtesEngine(state, testRegistry) };
  }
  const offered = (e: VtesEngine, id: string) =>
    ids(e).find((i) => i.startsWith(`act:${name}:`) && i.endsWith(`convert:${id}`));

  it("makes an Anarch with no blood Sabbat as a +1 stealth directed action", () => {
    const { state, engine } = table();
    const id = offered(engine, "W");
    expect(id).toBeDefined();
    runTrace(engine, [["Alice", id!]]);
    const ev = state.eventLog.find((e) => e.type === "ActionAnnounced")!;
    if (ev.type !== "ActionAnnounced") throw new Error("no action");
    expect(ev.directed).toBe(true);
    expect(currentStealth(state, ev.actionId)).toBe(1);
    run(engine, () => state.frames.length === 1);
    expect(bob(state).sect).toBe("sabbat");
  });

  it("is offered only against an Anarch with no blood", () => {
    expect(offered(table((s) => { bob(s).blood = 1; }).engine, "W")).toBeUndefined();
    expect(offered(table((s) => { bob(s).sect = "camarilla"; }).engine, "W")).toBeUndefined();
  });

  it("gives Leila no stealth on her other actions", () => {
    const { engine } = table();
    const own = v1(engine.state).attached.find((p) => p.card.id === "V1")!;
    expect(own.statics.stealth).toBeUndefined();
  });
});

describe("Mozambique Allure", () => {
  const name = "Mozambique Allure";
  function play(over: Partial<MinionState>, crypts = 1) {
    const state = threeSeatGame();
    Object.assign(v1(state), { sect: "sabbat", clan: "Ventrue", ...over });
    state.seats[0]!.hand = [{ id: "c", name }];
    const card = makeMinion("K", "Alice", { capacity: 3 });
    state.seats[0]!.crypt = Array.from({ length: crypts }, () => card);
    const engine = new VtesEngine(state, testRegistry);
    const id = ids(engine).find((i) => i.startsWith(`play:${name}:`));
    return { state, engine, id };
  }
  function resolve(t: ReturnType<typeof play>) {
    runTrace(t.engine, [["Alice", t.id!]]);
    run(t.engine, () => t.state.frames.length === 1);
    return t.state;
  }

  it("is a +1 stealth action", () => {
    const t = play({ sect: "laibon" });
    runTrace(t.engine, [["Alice", t.id!]]);
    run(t.engine, () => t.state.eventLog.some((e) => e.type === "ActionAnnounced"));
    const ev = t.state.eventLog.find((e) => e.type === "ActionAnnounced")!;
    if (ev.type !== "ActionAnnounced") throw new Error("no action");
    expect(currentStealth(t.state, ev.actionId)).toBe(1);
  });

  it("a Laibon draws 1 crypt card and does not unlock", () => {
    const s = resolve(play({ sect: "laibon", clan: "Akunanse" }, 2));
    expect(s.seats[0]!.uncontrolled).toHaveLength(1);
    expect(s.seats[0]!.crypt).toHaveLength(1);
    expect(v1(s).locked).toBe(true);
  });

  it("another vampire becomes Laibon without drawing, and a listed clan unlocks", () => {
    const s = resolve(play({ clan: "Ministry" }));
    expect(v1(s).sect).toBe("laibon");
    expect(v1(s).locked).toBe(false);
    expect(s.seats[0]!.uncontrolled).toEqual([]);
    expect(s.seats[0]!.crypt).toHaveLength(1);
  });

  it("an unlisted clan becomes Laibon and stays locked", () => {
    const s = resolve(play({ clan: "Ventrue" }));
    expect(v1(s).sect).toBe("laibon");
    expect(v1(s).locked).toBe(true);
  });

  it("needs a Laibon or a non-titled vampire", () => {
    expect(play({ title: "prince" }).id).toBeUndefined();
    expect(play({ title: null }).id).toBeDefined();
    expect(play({ title: "magaji", sect: "laibon" }).id).toBeDefined();
  });

  it("LSJ 20070411-2: a Laibon cannot play it with an empty crypt", () => {
    expect(play({ sect: "laibon" }, 0).id).toBeUndefined();
    expect(play({ sect: "laibon" }, 1).id).toBeDefined();
    expect(play({ sect: "sabbat" }, 0).id).toBeDefined();
  });

  // RTR 20000501: not applicable beyond the test above — it is the same sentence.

  it("G00160: a crypt emptied after announcement draws nothing and the action still resolves", () => {
    const t = play({ sect: "laibon" });
    runTrace(t.engine, [["Alice", t.id!]]);
    t.state.seats[0]!.crypt = [];
    run(t.engine, () => t.state.frames.length === 1);
    expect(action(t.state)).toBe(false);
    expect(t.state.seats[0]!.uncontrolled).toEqual([]);
  });
});

describe("The Path of Night", () => {
  const name = "The Path of Night";
  const master = (clan: string) => {
    const state = threeSeatGame();
    Object.assign(state.frames[0]!, { phase: "master", unlockDone: true, masterActionsLeft: 1 });
    v1(state).clan = clan;
    state.seats[0]!.hand = [{ id: "pn", name }];
    return ids(new VtesEngine(state, testRegistry)).filter((i) => i.startsWith(`play:${name}:`));
  };

  it("is a master for a ready Lasombra you control", () => {
    expect(master("Lasombra").length).toBeGreaterThan(0);
    expect(master("Ventrue")).toEqual([]);
  });

  it("makes Obtenebration cards cost a Lasombra 1 fewer blood, nobody else and nothing else", () => {
    const state = threeSeatGame();
    const h = testRegistry[name]!;
    const p: PermanentInPlay = { card: { id: "pn", name }, locked: false, usedThisPhase: false,
      statics: h.permanentStatics ?? {}, tags: [] };
    state.seats[1]!.permanents.push(p);
    const blood = (clan: string, requires: string[]) => playCostFor(state,
      { name: "x", bloodCost: 1, poolCost: 0, types: ["actionModifier"], requires, requiresClans: [], tags: [] },
      makeMinion("v", "Alice", { clan }), null, null, null, "Alice").blood;
    expect(blood("Lasombra", ["obt"])).toBe(0);
    expect(blood("Ventrue", ["obt"])).toBe(1);
    expect(blood("Lasombra", ["dom"])).toBe(1);
  });

  it("any minion may burn it as a directed action that does 1 damage to a vampire, none to an ally", () => {
    for (const kind of ["vampire", "ally"] as const) {
      const state = threeSeatGame();
      Object.assign(v1(state), { kind, blood: 3 });
      const h = testRegistry[name]!;
      state.seats[1]!.permanents.push({ card: { id: "pn", name }, controller: "Bob", locked: false,
        usedThisPhase: false, statics: h.permanentStatics ?? {}, tags: [] });
      const engine = new VtesEngine(state, testRegistry);
      const id = ids(engine).find((i) => i.startsWith(`act:${name}:`));
      expect(id).toBeDefined();
      runTrace(engine, [["Alice", id!]]);
      const ev = state.eventLog.find((e) => e.type === "ActionAnnounced")!;
      if (ev.type !== "ActionAnnounced") throw new Error("no action");
      expect(ev.directed).toBe(true);
      run(engine, () => state.frames.length === 1);
      expect(state.seats[1]!.permanents).toEqual([]);
      const hurt = state.eventLog.flatMap((e) => (e.type === "DamageInflicted" ? [e.amount] : []));
      expect(hurt).toEqual(kind === "vampire" ? [1] : []);
    }
  });

  it("is unique", () => {
    expect(testRegistry[name]!.isUnique).toBe(true);
  });
});

describe("Hand of Conrad", () => {
  const conrad = (barred: boolean) => {
    const m = makeMinion("v", "Alice", barred ? { barredEquipment: ["hc"] } : {});
    m.attached.push({ card: { id: "hc", name: "Hand of Conrad" }, locked: false, usedThisPhase: false,
      statics: testRegistry["Hand of Conrad"]!.permanentStatics ?? {}, tags: ["equipment"] });
    return disciplinesOf(m)["pot"];
  };

  it("RTR 20010711: no Potence while the vampire is prevented from using the equipment", () => {
    expect(conrad(true)).toBeUndefined();
    expect(conrad(false)).toBe("superior");
  });

  it("RTR 19960221: the action fizzles if the Hand has left the acting vampire before it resolves", () => {
    const state = threeSeatGame();
    const burnt = { ...structuredClone(v1(state)), id: "dead", name: "Dead One" };
    state.seats[0]!.ashHeap = [{ id: "dead", name: "Dead One", crypt: true, burntVampire: burnt }];
    v1(state).attached.push({ card: { id: "hc", name: "Hand of Conrad" }, controller: "Alice", owner: "Alice",
      locked: false, usedThisPhase: false, statics: testRegistry["Hand of Conrad"]!.permanentStatics ?? {}, tags: ["equipment"] });
    const engine = new VtesEngine(state, testRegistry);
    const id = ids(engine).find((i) => i.startsWith("act:Hand of Conrad:"));
    expect(id).toBeDefined();
    runTrace(engine, [["Alice", id!]]);
    v1(state).attached = [];
    run(engine, () => state.frames.length === 1);
    expect(action(state)).toBe(false);
    expect(state.seats[0]!.uncontrolled).toEqual([]);
    expect(state.seats[0]!.ashHeap).toHaveLength(1);
  });
});

describe("Blanket of Night", () => {
  const name = "Blanket of Night";
  const superior = (e: VtesEngine) => ids(e).find((i) => i.startsWith(`play:${name}:superior`));
  const obt = { disciplines: { obt: "superior" as const }, blood: 3 };

  /** Step until `want` yields an option, passing otherwise; never blocks. */
  function seek(engine: VtesEngine, want: () => string | undefined) {
    for (let i = 0; i < 40; i++) {
      const dp = engine.decision();
      if (!dp) return undefined;
      const hit = want();
      if (hit) return { seat: dp.seat, id: hit };
      runTrace(engine, [[dp.seat, (dp.options.find((x) => x.id === "pass") ?? dp.options[0]!).id]]);
    }
    return undefined;
  }
  function table() {
    const state = threeSeatGame();
    state.seats[0]!.minions.push(makeMinion("V2", "Alice", obt), makeMinion("V3", "Alice", obt));
    state.seats[0]!.hand = [{ id: "n1", name }, { id: "n2", name }];
    state.seats[1]!.hand = [{ id: "n3", name }];
    state.seats[1]!.minions.push(makeMinion("X", "Bob", obt));
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "bleed:V1"]]);
    return { state, engine };
  }
  const block = (engine: VtesEngine, who: string) => {
    const b = seek(engine, () => ids(engine).find((i) => i === `block:${who}`));
    expect(b).toBeDefined();
    runTrace(engine, [[b!.seat, b!.id]]);
  };

  it("LSJ 19990425: only the acting Methuselah's vampires may play [OBT]", () => {
    const { engine } = table();
    block(engine, "W");
    const seats = new Set<string>();
    for (let i = 0; i < 12; i++) {
      const dp = engine.decision();
      if (!dp) break;
      if (superior(engine)) seats.add(dp.seat);
      runTrace(engine, [[dp.seat, "pass"]]);
      if (seats.size && dp.seat === "Carol") break;
    }
    expect([...seats]).toEqual(["Alice"]);
  });

  it("ANK 20200515: copies may be played by different vampires on the same action", () => {
    const { state, engine } = table();
    block(engine, "W");
    const first = seek(engine, () => superior(engine));
    expect(first).toBeDefined();
    runTrace(engine, [[first!.seat, first!.id]]);
    block(engine, "M");
    const second = seek(engine, () => superior(engine));
    expect(second).toBeDefined();
    expect(second!.id.split(":")[3]).not.toBe(first!.id.split(":")[3]);
    runTrace(engine, [[second!.seat, second!.id]]);
    run(engine, () => state.frames.length === 1);
    const locked = state.seats[0]!.minions.filter((m) => m.id !== "V1" && m.locked);
    expect(locked).toHaveLength(2);
    expect(state.seats[1]!.pool).toBe(9);
  });

  it("[obt] gives +1 stealth", () => {
    const state = threeSeatGame();
    v1(state).disciplines = { obt: "basic" };
    v1(state).blood = 3;
    state.seats[0]!.hand = [{ id: "n1", name }];
    bob(state).blood = 3;
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "bleed:V1"]]);
    const b = seek(engine, () => ids(engine).find((i) => i === "block:W"));
    runTrace(engine, [[b!.seat, b!.id]]);
    const card = seek(engine, () => ids(engine).find((i) => i.startsWith(`play:${name}:basic`)));
    expect(card).toBeDefined();
    expect(superior(engine)).toBeUndefined();
    runTrace(engine, [[card!.seat, card!.id]]);
    run(engine, () => state.frames.length === 1);
    expect(state.eventLog.some((e) => e.type === "StealthModified" && e.delta === 1)).toBe(true);
  });
});

describe("Onaedo (G4)", () => {
  const conditional = () => testRegistry["Onaedo (G4)"]!.cryptEntry!().statics.conditional;

  it("gets +1 stealth on diablerie actions only, and only while Otieno is ready", () => {
    expect(conditional()).toEqual([{ stealth: 1, actionKinds: ["diablerize"], readyNamedVampire: "Otieno" }]);
  });

  it("applies it to a diablerie with a ready Otieno, not without one and not to a hunt", () => {
    const stealth = (otieno: "ready" | "torpor" | "absent", kind: "diablerize" | "hunt") => {
      const state = threeSeatGame();
      crypt(v1(state), "Onaedo (G4)");
      Object.assign(bob(state), { inTorpor: true });
      if (otieno !== "absent") {
        state.seats[1]!.minions.push(makeMinion("O", "Bob", { name: "Otieno (G4)", inTorpor: otieno === "torpor" }));
      }
      const engine = new VtesEngine(state, testRegistry);
      const id = ids(engine).find((i) => (kind === "hunt" ? i === "hunt:V1" : i.startsWith("diablerize:V1:W")));
      expect(id).toBeDefined();
      runTrace(engine, [["Alice", id!]]);
      const ev = state.eventLog.find((e) => e.type === "ActionAnnounced")!;
      if (ev.type !== "ActionAnnounced") throw new Error("no action");
      return currentStealth(state, ev.actionId);
    };
    const base = stealth("absent", "diablerize");
    expect(stealth("ready", "diablerize")).toBe(base + 1);
    expect(stealth("torpor", "diablerize")).toBe(base);
    expect(stealth("ready", "hunt")).toBe(stealth("absent", "hunt"));
  });
});

// G00012 (Banjoko, Ermenegildo, Mosfair; Black Hand survives a sect change):
// named tests and the trait import for all three ids are in
// tests/cards/black-hand-traits.test.ts.
