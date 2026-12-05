/** Equipment bulk specs rewritten to their printed text (wave 17). */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import {
  VtesEngine,
  currentBleed,
  currentIntercept,
  currentStealth,
  opposingGrantedStrength,
  rescueDiscountFor,
} from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}

function equip(state: GameState, minion: string, id: string, name: string, counters?: number): PermanentInPlay {
  const h = testRegistry[name];
  if (!h) throw new Error(`no handler ${name}`);
  const p: PermanentInPlay = {
    card: { id, name },
    locked: false,
    usedThisPhase: false,
    statics: h.permanentStatics ?? {},
    tags: h.permanentTags ?? [],
    ...(counters === undefined ? {} : { counters }),
  };
  find(state, minion).attached.push(p);
  return p;
}

const ids = (engine: VtesEngine) => engine.decision()?.options.map((o) => o.id) ?? [];

function take(engine: VtesEngine, prefix: string) {
  const dp = engine.decision()!;
  const o = dp.options.find((x) => x.id.startsWith(prefix));
  if (!o) throw new Error(`no ${prefix} in ${dp.options.map((x) => x.id).join(", ")}`);
  runTrace(engine, [[dp.seat, o.id]]);
}

/** Pass until the action is over. */
function finish(engine: VtesEngine, state: GameState, limit = 80) {
  for (let i = 0; i < limit && state.frames.some((f) => f.kind === "action" || f.kind === "referendum"); i++) {
    const dp = engine.decision()!;
    runTrace(engine, [[dp.seat, (dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
  }
}

const action = (state: GameState) => {
  const f = state.frames.find((x) => x.kind === "action");
  if (f?.kind !== "action") throw new Error("no action");
  return f;
};

describe("locations", () => {
  it("Palatial Estate gives 1 blood in its controller's master phase only", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 2, capacity: 9 });
    equip(state, "V1", "pe", "Palatial Estate");
    const turn = state.frames[0]!;
    if (turn.kind !== "turn") throw new Error("no turn");
    turn.phase = "unlock";
    turn.unlockDone = false;
    const engine = new VtesEngine(state, testRegistry);
    for (let i = 0; i < 20 && (turn.phase as string) !== "minion"; i++) {
      const dp = engine.decision()!;
      runTrace(engine, [[dp.seat, (dp.options.find((o) => o.id === "pass" || o.id === "end") ?? dp.options[0]!).id]]);
    }
    expect(find(state, "V1").blood).toBe(3);
  });

  it("Local 1111: a Sabbat bearer feeds another ready Sabbat vampire; others cannot", () => {
    const state = threeSeatGame();
    equip(state, "V1", "lo", "Local 1111");
    Object.assign(find(state, "V1"), { sect: "sabbat" });
    Object.assign(find(state, "M"), { sect: "sabbat", blood: 1, capacity: 6 });
    Object.assign(find(state, "N"), { blood: 1, capacity: 6 });
    const engine = new VtesEngine(state, testRegistry);
    const offered = ids(engine).filter((i) => i.startsWith("act:Local 1111:"));
    expect(offered).toHaveLength(1);
    take(engine, "act:Local 1111:lo:granted:V1:blood:M");
    finish(engine, state);
    expect(find(state, "M").blood).toBe(3);

    const other = threeSeatGame();
    equip(other, "V1", "lo", "Local 1111");
    Object.assign(find(other, "M"), { sect: "sabbat", blood: 1, capacity: 6 });
    expect(ids(new VtesEngine(other, testRegistry)).some((i) => i.startsWith("act:Local 1111:"))).toBe(false);
  });

  it("Catacombs discounts a rescue by its bearer", () => {
    const state = threeSeatGame();
    equip(state, "V1", "ca", "Catacombs");
    expect(rescueDiscountFor(find(state, "V1"), find(state, "M")).discount).toBe(1);
    expect(rescueDiscountFor(find(state, "W"), find(state, "M")).discount).toBe(0);
  });

  it("Inveraray: stores up to 3 blood and adds that much bleed", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 5, capacity: 9 });
    const p = equip(state, "V1", "in", "Inveraray, Scotland");
    const engine = new VtesEngine(state, testRegistry);
    take(engine, "act:Inveraray, Scotland:in:granted:V1:store");
    finish(engine, state);
    expect(p.counters).toBe(1);
    expect(find(state, "V1").blood).toBe(4);

    const full = threeSeatGame();
    Object.assign(find(full, "V1"), { blood: 5, capacity: 9 });
    equip(full, "V1", "in", "Inveraray, Scotland", 3);
    const e2 = new VtesEngine(full, testRegistry);
    expect(ids(e2).some((i) => i.startsWith("act:Inveraray"))).toBe(false);
    const base = find(full, "V1").bleedAmount;
    take(e2, "bleed:V1");
    expect(currentBleed(full, action(full))).toBe(base + 3);
  });
});

describe("granted actions", () => {
  it("Chalice of Kinship: only a titled bearer, each other ready Sabbat vampire gains 1", () => {
    const state = threeSeatGame();
    const alice = state.seats[0]!;
    alice.minions.push(makeMinion("V2", "Alice", { sect: "sabbat", blood: 1, capacity: 5 }));
    alice.minions.push(makeMinion("V3", "Alice", { sect: "camarilla", blood: 1, capacity: 5 }));
    Object.assign(find(state, "V1"), { sect: "sabbat", title: "priscus", blood: 2, capacity: 9 });
    equip(state, "V1", "ch", "Chalice of Kinship");
    const engine = new VtesEngine(state, testRegistry);
    take(engine, "act:Chalice of Kinship:ch:granted:V1:share");
    finish(engine, state);
    expect([find(state, "V2").blood, find(state, "V3").blood, find(state, "V1").blood]).toEqual([2, 1, 2]);

    find(state, "V1").title = null;
    find(state, "V1").locked = false;
    expect(ids(new VtesEngine(state, testRegistry)).some((i) => i.startsWith("act:Chalice"))).toBe(false);
  });

  it("Karavalanisha Vrana: 2 blood to a younger uncontrolled Ravnos, bearer Ravnos only", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { clan: "Ravnos", blood: 4, capacity: 8 });
    equip(state, "V1", "kv", "Karavalanisha Vrana");
    state.seats[0]!.uncontrolled.push(
      { card: { id: "u1", name: "U1", clan: "Ravnos", capacity: 5 } as never, counters: 0 },
      { card: { id: "u2", name: "U2", clan: "Ravnos", capacity: 9 } as never, counters: 0 },
      { card: { id: "u3", name: "U3", clan: "Brujah", capacity: 3 } as never, counters: 0 },
    );
    const engine = new VtesEngine(state, testRegistry);
    const offered = ids(engine).filter((i) => i.startsWith("act:Karavalanisha"));
    expect(offered).toEqual(["act:Karavalanisha Vrana:kv:granted:V1:feedUncontrolled:u1"]);
    take(engine, offered[0]!);
    finish(engine, state);
    expect(state.seats[0]!.uncontrolled[0]!.counters).toBe(2);
    expect(find(state, "V1").blood).toBe(3);
  });

  it("Camera Phone: a +1 bleed of its own that other equipment cannot raise", () => {
    const state = threeSeatGame();
    equip(state, "V1", "cp", "Camera Phone");
    find(state, "V1").attached.push({
      card: { id: "x", name: "x" }, locked: false, usedThisPhase: false, statics: { bleed: 2 }, tags: ["equipment"],
    });
    const engine = new VtesEngine(state, testRegistry);
    const base = find(state, "V1").bleedAmount;
    take(engine, "act:Camera Phone:cp:bleed:V1");
    expect(currentBleed(state, action(state))).toBe(base + 1);

    const plain = threeSeatGame();
    equip(plain, "V1", "cp", "Camera Phone");
    find(plain, "V1").attached.push({
      card: { id: "x", name: "x" }, locked: false, usedThisPhase: false, statics: { bleed: 2 }, tags: ["equipment"],
    });
    const e2 = new VtesEngine(plain, testRegistry);
    take(e2, "bleed:V1");
    expect(currentBleed(plain, action(plain))).toBe(base + 2);
  });
});

describe("An Anarch Manifesto", () => {
  it("+1 stealth for an anarch on an action requiring an anarch, not on a plain one", () => {
    const run = (sect: "anarch" | "camarilla", cardSects?: string[]) => {
      const state = threeSeatGame();
      Object.assign(find(state, "V1"), { sect });
      equip(state, "V1", "am", "Anarch Manifesto, An");
      const engine = new VtesEngine(state, testRegistry);
      take(engine, "bleed:V1");
      const af = action(state);
      const announced = state.eventLog.find((e) => e.type === "ActionAnnounced");
      if (cardSects && announced?.type === "ActionAnnounced") announced.cardSects = cardSects as never;
      return currentStealth(state, af.actionId);
    };
    expect(run("anarch")).toBe(0);
    expect(run("anarch", ["anarch"])).toBe(1);
    expect(run("camarilla", ["anarch"])).toBe(0);
  });

  it("only titled non-Anarchs get +1 strength against the bearer", () => {
    const state = threeSeatGame();
    equip(state, "V1", "am", "Anarch Manifesto, An");
    state.frames.push({ kind: "combat", acting: "V1", opposing: "M" } as never);
    const m = find(state, "M");
    Object.assign(m, { title: null, sect: "camarilla" });
    expect(opposingGrantedStrength(state, m)).toBe(0);
    m.title = "prince";
    expect(opposingGrantedStrength(state, m)).toBe(1);
    m.sect = "anarch";
    expect(opposingGrantedStrength(state, m)).toBe(0);
  });
});

describe("Phased Motion Detector", () => {
  it("+1 intercept once an [obf] modifier is played, not for another discipline", () => {
    const run = (card: string, disc: string) => {
      const state = threeSeatGame();
      Object.assign(find(state, "V1"), { blood: 6, capacity: 9, disciplines: { [disc]: "superior" } });
      state.seats[0]!.hand = [{ id: "m1", name: card }];
      equip(state, "M", "pm", "Phased Motion Detector");
      const engine = new VtesEngine(state, testRegistry);
      take(engine, "bleed:V1");
      const af = action(state);
      const before = currentIntercept(state, af.actionId, "M");
      let played = false;
      for (let i = 0; i < 30 && !played; i++) {
        const dp = engine.decision()!;
        const o = dp.options.find((x) => x.id.startsWith(`play:${card}:`));
        if (o) { runTrace(engine, [[dp.seat, o.id]]); played = true; break; }
        if (dp.options.some((x) => x.id === "block:M")) { runTrace(engine, [[dp.seat, "block:M"]]); continue; }
        runTrace(engine, [[dp.seat, (dp.options.find((x) => x.id === "pass") ?? dp.options[0]!).id]]);
      }
      expect(played).toBe(true);
      return [before, currentIntercept(state, af.actionId, "M")];
    };
    expect(run("Cloak the Gathering", "obf")).toEqual([0, 1]);
    expect(run("Conditioning", "dom")).toEqual([0, 0]);
  });
});

describe("vote sales", () => {
  function referendum(name: string, setup: (s: GameState) => void = () => {}) {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 5, capacity: 9, title: "prince" });
    state.seats[0]!.hand = [{ id: "au1", name: "Anarchist Uprising" }];
    equip(state, "V1", "eq", name);
    setup(state);
    const engine = new VtesEngine(state, testRegistry);
    take(engine, "play:Anarchist Uprising");
    for (let i = 0; i < 40 && !ids(engine).some((x) => x.startsWith("vote:")); i++) {
      const dp = engine.decision()!;
      runTrace(engine, [[dp.seat, (dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
    }
    return { state, engine };
  }

  it("Agate Talisman: locks for 1 vote before votes are cast", () => {
    const { state, engine } = referendum("Agate Talisman");
    take(engine, "ability:Agate Talisman:eq:vote");
    expect(find(state, "V1").attached[0]!.locked).toBe(true);
    expect(ids(engine).some((i) => i.startsWith("ability:Agate Talisman:"))).toBe(false);
    take(engine, "vote:V1:for");
    take(engine, "vote:caller:for");
    finish(engine, state);
    expect(state.eventLog.find((e) => e.type === "ReferendumResolved")).toMatchObject({ votesFor: 4 });
  });

  it("Agate Talisman: capacity under 4 cannot lock it, nor once votes are cast", () => {
    const young = referendum("Agate Talisman", (s) => Object.assign(find(s, "V1"), { capacity: 3, blood: 3, title: null }));
    expect(ids(young.engine).some((i) => i.startsWith("ability:Agate Talisman:"))).toBe(false);
    const late = referendum("Agate Talisman");
    take(late.engine, "vote:V1:for");
    expect(ids(late.engine).some((i) => i.startsWith("ability:Agate Talisman:"))).toBe(false);
  });

  it("Lyndhurst Estate: X blood for X votes, once per political action", () => {
    const { state, engine } = referendum("Lyndhurst Estate, New York");
    take(engine, "ability:Lyndhurst Estate, New York:eq:voteSale:3");
    expect(find(state, "V1").blood).toBe(2);
    expect(ids(engine).some((i) => i.startsWith("ability:Lyndhurst"))).toBe(false);
  });
});
