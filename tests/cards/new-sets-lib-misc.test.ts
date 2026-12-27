/**
 * Secrets of New York / Brazil — library wave: Cãoera, Respected
 * Representative, Vial of Zapathasura's Vitae, Aaron Fletcher.
 * Texts from data/vtes-raw.json (ids 102366–102391).
 */
import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import { VtesEngine, prospectiveBleed } from "../../src/engine/index.ts";
import type { MinionState } from "../../src/engine/index.ts";
import { makeAlly, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

/** Pass until an option starting with `prefix` is offered to Alice. */
function walkTo(engine: VtesEngine, prefix: string, seat = "Alice", limit = 200): string | null {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) return null;
    const hit = dp.seat === seat ? dp.options.find((o) => o.id.startsWith(prefix)) : undefined;
    if (hit) return hit.id;
    runTrace(engine, [[dp.seat, dp.options.find((o) => o.id === "pass")?.id ?? dp.options.find((o) => o.id === "end")?.id ?? dp.options[0]!.id]]);
  }
  return null;
}

function table(card: string, tweak: (s: GameState) => void = () => {}, master = false) {
  const state = threeSeatGame();
  state.seats[0]!.hand = [{ id: "c1", name: card }];
  state.seats[0]!.pool = 10;
  if (master) { const turn = state.frames[0]!; if (turn.kind === "turn") { turn.phase = "master"; turn.masterActionsLeft = 1; } }
  tweak(state);
  return { state, engine: new VtesEngine(state, testRegistry) };
}

/** Resolve whatever the played card needs: pass everywhere, answering choices with the first option. */
function settle(engine: VtesEngine, state: GameState, pick?: (ids: string[]) => string | undefined) {
  for (let i = 0; i < 80; i++) {
    const dp = engine.decision();
    if (!dp) return;
    const ids = dp.options.map((o) => o.id);
    const chosen = pick?.(ids) ?? ids.find((id) => id === "pass") ?? ids[0]!;
    if (dp.window === "turn.master" || dp.window === "turn.minion") return;
    runTrace(engine, [[dp.seat, chosen]]);
  }
}

function addAlly(state: GameState, name: string, controller: "Alice" | "Bob", id = "al1"): MinionState {
  const stats = testRegistry[name]!.allyEntry!(null);
  const ally = makeAlly(id, controller, stats.life, { strength: stats.strength, bleedAmount: stats.bleed });
  ally.attached.push({ card: { id: ally.id, name }, locked: false, usedThisPhase: false, statics: stats.statics, tags: stats.tags });
  state.seats.find((s) => s.id === controller)!.minions.push(ally);
  return ally;
}

describe("Respected Representative — primogen title on an untitled Camarilla vampire", () => {
  const N = "Respected Representative";
  const cam = (s: GameState, over: object = {}) => Object.assign(s.seats[0]!.minions[0]!, { sect: "camarilla", capacity: 5, blood: 2, clan: "Toreador", ...over });
  it("is played on a Camarilla vampire (capacity 4+), adds 1 blood and grants primogen", () => {
    const { state, engine } = table(N, (s) => cam(s), true);
    const id = walkTo(engine, `play:${N}`)!;
    expect(id).toBeTruthy();
    runTrace(engine, [["Alice", id]]);
    settle(engine, state);
    const v = state.seats[0]!.minions[0]!;
    expect(v.title).toBe("primogen");
    expect(v.blood).toBe(3);
  });
  it("is not offered for a Caitiff, a titled vampire, a small vampire or a non-Camarilla one", () => {
    for (const over of [{ clan: "Caitiff" }, { title: "baron" }, { capacity: 3 }, { sect: "sabbat" }]) {
      const { engine } = table(N, (s) => cam(s, over), true);
      expect(walkTo(engine, `play:${N}`, "Alice", 60), JSON.stringify(over)).toBeNull();
    }
  });
});

describe("Cãoera — +1 bleed per life above 2, steal from other Methuselahs", () => {
  const N = "Cãoera";
  it("bleeds +1 for each life above 2", () => {
    const state = threeSeatGame();
    const ally = addAlly(state, N, "Alice");
    expect(prospectiveBleed(state, ally, "Bob")).toBe(0);
    ally.blood = 4;
    expect(prospectiveBleed(state, ally, "Bob")).toBe(2);
    ally.blood = 1;
    expect(prospectiveBleed(state, ally, "Bob")).toBe(0);
  });
  it("offers a steal only against minions of OTHER Methuselahs, never her own", () => {
    const state = threeSeatGame();
    addAlly(state, N, "Alice");
    state.seats[0]!.minions[0]!.blood = 3; // own vampire: must not be a target
    const engine = new VtesEngine(state, testRegistry);
    const acts = engine.decision()!.options.filter((o) => o.id.startsWith(`act:${N}:`)).map((o) => o.id);
    expect(acts.length).toBeGreaterThan(0);
    expect(acts.some((id) => id.includes("V1"))).toBe(false);
    expect(acts.some((id) => id.includes(":W") || id.includes(":M") || id.includes(":N"))).toBe(true);
  });
});

describe("Vial of Zapathasura's Vitae — Ravnos equipment", () => {
  const N = "Vial of Zapathasura's Vitae";
  const ravnos = (s: GameState) => Object.assign(s.seats[0]!.minions[0]!, { clan: "Ravnos", blood: 5, capacity: 6, strength: 1, disciplines: {} });
  function equipped() {
    const { state, engine } = table(N, (s) => ravnos(s));
    const id = walkTo(engine, `play:${N}`);
    expect(id, "equip offered").toBeTruthy();
    runTrace(engine, [["Alice", id!]]);
    for (let i = 0; i < 40 && !engine.decision()!.options.some((o) => o.id.includes("enterDiscipline")); i++) {
      const dp = engine.decision()!;
      runTrace(engine, [[dp.seat, dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id]]);
    }
    return { state, engine };
  }
  it("is offered only to a Ravnos", () => {
    const { engine } = table(N, (s) => Object.assign(s.seats[0]!.minions[0]!, { clan: "Brujah" }));
    expect(walkTo(engine, `play:${N}`, "Alice", 40)).toBeNull();
  });
  it("asks for one of Animalism, Obfuscate, Presence; gives +1 strength and +1 level of it", () => {
    const { state, engine } = equipped();
    const dp = engine.decision()!;
    const opts = dp.options.map((o) => o.id.split(":").pop());
    expect(opts.sort()).toEqual(["ani", "obf", "pre"]);
    runTrace(engine, [[dp.seat, dp.options.find((o) => o.id.endsWith(":obf"))!.id]]);
    const v = state.seats[0]!.minions[0]!;
    const entry = v.attached.find((p) => p.card.name === N)!;
    expect(entry.statics.disciplineBoost).toBe("obf");
    expect(entry.statics.strength).toBe(1);
  });
  it("cannot be moved or stolen; burning it sends the vampire to torpor", () => {
    const { state, engine } = equipped();
    runTrace(engine, [["Alice", engine.decision()!.options.find((o) => o.id.endsWith(":ani"))!.id]]);
    const v = state.seats[0]!.minions[0]!;
    const entry = v.attached.find((p) => p.card.name === N)!;
    expect(entry.statics.unmovable).toBe(true);
    engine.changePermanentControl(entry.card.id, "Bob");
    expect(v.attached.some((p) => p.card.name === N)).toBe(true);
    engine.burnPermanent(entry.card.id);
    expect(v.attached.some((p) => p.card.name === N)).toBe(false);
    expect(v.inTorpor).toBe(true);
  });
});

describe("Aaron Fletcher — equipment stored face down, equipped by any minion you control", () => {
  const N = "Aaron Fletcher, Silent Investor";
  const withHand = (s: GameState) => {
    s.seats[0]!.hand = [{ id: "c1", name: N }, { id: "e1", name: "Incriminating Videotape" }, { id: "m1", name: "Conditioning" }];
    s.seats[0]!.ashHeap = [{ id: "a1", name: "Incriminating Videotape" }];
  };
  function played() {
    const { state, engine } = table(N, withHand);
    const id = walkTo(engine, `play:${N}`);
    expect(id, "employ offered").toBeTruthy();
    runTrace(engine, [["Alice", id!]]);
    for (let i = 0; i < 40 && !engine.decision()!.options.some((o) => o.id.includes(":fillStore:")); i++) {
      const dp = engine.decision()!;
      runTrace(engine, [[dp.seat, dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id]]);
    }
    return { state, engine };
  }
  it("offers equipment from hand and ash heap, never other cards", () => {
    const { engine } = played();
    const opts = engine.decision()!.options.map((o) => o.id);
    expect(opts.some((o) => o.endsWith(":hand:e1"))).toBe(true);
    expect(opts.some((o) => o.endsWith(":ashHeap:a1"))).toBe(true);
    expect(opts.some((o) => o.endsWith(":m1"))).toBe(false);
    expect(opts.some((o) => o.endsWith(":none"))).toBe(true);
  });
  it("stops at three cards", () => {
    const { state, engine } = played();
    state.seats[0]!.hand.push({ id: "e2", name: "Incriminating Videotape" }, { id: "e3", name: "Incriminating Videotape" }, { id: "e4", name: "Incriminating Videotape" });
    for (const pick of [":hand:e1", ":hand:e2", ":hand:e3"]) {
      runTrace(engine, [["Alice", engine.decision()!.options.find((o) => o.id.endsWith(pick))!.id]]);
    }
    expect(engine.decision()!.options.some((o) => o.id.includes(":fillStore:"))).toBe(false);
  });
});

describe("Circulatory System Outlet — hunting ground for empty vampires; stealable", () => {
  const N = "Circulatory System Outlet";
  const inPlay = (s: GameState, blood: number) => {
    s.seats[0]!.permanents.push({ card: { id: "cso", name: N }, controller: "Alice", owner: "Alice", locked: false, usedThisPhase: false, statics: {}, tags: ["location", "huntingGround"] });
    Object.assign(s.seats[0]!.minions[0]!, { blood, capacity: 6 });
    const t = s.frames[0]!; if (t.kind === "turn") { t.phase = "unlock"; t.unlockDone = false; t.unlockAbilitiesDone = false; }
  };
  const offers = (blood: number) => {
    const state = threeSeatGame();
    inPlay(state, blood);
    const engine = new VtesEngine(state, testRegistry);
    return engine.decision()!.options.filter((o) => o.id.startsWith(`ability:${N}`));
  };
  it("offers blood only to a vampire with NO blood", () => {
    expect(offers(0).length).toBeGreaterThan(0);
    expect(offers(1)).toHaveLength(0);
    expect(offers(3)).toHaveLength(0);
  });
  it("gives the empty vampire 1 blood", () => {
    const state = threeSeatGame();
    inPlay(state, 0);
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", engine.decision()!.options.find((o) => o.id.startsWith(`ability:${N}`))!.id]]);
    expect(state.seats[0]!.minions[0]!.blood).toBe(1);
  });
});

describe("St. Patrick's Cathedral — reorder the top 3 in the unlock phase, optionally to the bottom", () => {
  const N = "St. Patrick's Cathedral, New York";
  function setup(phase: "unlock" | "master") {
    const state = threeSeatGame();
    state.seats[0]!.library = ["a", "b", "c", "d", "e"].map((id) => ({ id, name: "Conditioning" }));
    state.seats[0]!.permanents.push({ card: { id: "stp", name: N }, controller: "Alice", owner: "Alice", locked: false, usedThisPhase: false, statics: {}, tags: ["location"] });
    const t = state.frames[0]!;
    if (t.kind === "turn") { t.phase = phase; if (phase === "unlock") { t.unlockDone = false; t.unlockAbilitiesDone = false; } }
    return { state, engine: new VtesEngine(state, testRegistry) };
  }
  const order = (s: GameState) => s.seats[0]!.library.map((c) => c.id).join("");
  it("is offered during the unlock phase and not in the master phase", () => {
    const u = setup("unlock");
    expect(u.engine.decision()!.options.some((o) => o.id.startsWith(`ability:${N}`))).toBe(true);
    const m = setup("master");
    expect(m.engine.decision()!.options.some((o) => o.id.startsWith(`ability:${N}`))).toBe(false);
  });
  it("reorders the top 3 and can keep them on top", () => {
    const { state, engine } = setup("unlock");
    runTrace(engine, [["Alice", engine.decision()!.options.find((o) => o.id.startsWith(`ability:${N}`))!.id]]);
    const pick = (c: string) => runTrace(engine, [["Alice", engine.decision()!.options.find((o) => o.id.endsWith(`:${c}`))!.id]]);
    pick("c"); pick("a");
    runTrace(engine, [["Alice", engine.decision()!.options.find((o) => o.id.endsWith(":keep"))!.id]]);
    expect(order(state)).toBe("cabde");
  });
  it("can then move those 3 to the bottom in the same order", () => {
    const { state, engine } = setup("unlock");
    runTrace(engine, [["Alice", engine.decision()!.options.find((o) => o.id.startsWith(`ability:${N}`))!.id]]);
    const pick = (c: string) => runTrace(engine, [["Alice", engine.decision()!.options.find((o) => o.id.endsWith(`:${c}`))!.id]]);
    pick("c"); pick("a");
    runTrace(engine, [["Alice", engine.decision()!.options.find((o) => o.id.endsWith(":bottom"))!.id]]);
    expect(order(state)).toBe("decab");
  });
});

describe("Backroom Deal / Emboldened Councilor — primogen cards", () => {
  /** Alice bleeds Bob with V1; V2 is a second Alice vampire. */
  function bleed(card: string, tweak: (v1: MinionState, v2: MinionState, s: GameState) => void) {
    const state = threeSeatGame();
    state.seats[0]!.hand = [{ id: "c1", name: card }];
    const v1 = state.seats[0]!.minions[0]!;
    Object.assign(v1, { sect: "camarilla", blood: 5, capacity: 6, title: null });
    const v2 = { ...v1, id: "V2", name: "V2", attached: [], title: null, locked: false } as MinionState;
    state.seats[0]!.minions.push(v2);
    tweak(v1, v2, state);
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "bleed:V1"]]);
    const seen: string[] = [];
    for (let i = 0; i < 12; i++) {
      const dp = engine.decision();
      if (!dp) break;
      for (const o of dp.options) if (o.id.startsWith(`play:${card}`)) seen.push(`${dp.seat}:${o.id}`);
      const blk = dp.seat === "Bob" ? dp.options.find((o) => o.id.startsWith("block:")) : undefined;
      runTrace(engine, [[dp.seat, (blk ?? dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
    }
    return [...new Set(seen)];
  }
  it("Backroom Deal: nobody offers it without a primogen", () => {
    expect(bleed("Backroom Deal", () => {})).toEqual([]);
  });
  it("Backroom Deal: a primogen acting vampire may add +1 stealth to its own action", () => {
    const seen = bleed("Backroom Deal", (v1) => { v1.title = "primogen"; });
    expect(seen.some((o) => o.includes(":V1:") && o.includes("self"))).toBe(true);
    expect(seen.some((o) => o.includes("other"))).toBe(false); // V1 is the acting vampire: not "other"
  });
  it("Backroom Deal: another ready primogen helps an acting CAMARILLA vampire — not a Sabbat one", () => {
    const camarilla = bleed("Backroom Deal", (_v1, v2) => { v2.title = "primogen"; });
    expect(camarilla.some((o) => o.includes(":V2:") && o.includes("other"))).toBe(true);
    const sabbat = bleed("Backroom Deal", (v1, v2) => { v1.sect = "sabbat"; v2.title = "primogen"; });
    expect(sabbat.some((o) => o.includes("other"))).toBe(false);
  });
});

describe("Emboldened Councilor — reaction requiring a primogen", () => {
  const N = "Emboldened Councilor";
  /** Alice bleeds Bob; Bob holds the card. `stealth` makes intercept needed (p. 26). */
  function seen(tweak: (w: MinionState) => void, stealth = 0) {
    const state = threeSeatGame();
    const v1 = state.seats[0]!.minions[0]!;
    Object.assign(v1, { blood: 5, capacity: 6 });
    if (stealth > 0) v1.attached.push({ card: { id: "stl", name: "Stealth Mark" }, locked: false, usedThisPhase: false, statics: { stealth }, tags: [] });
    state.seats[1]!.hand = [{ id: "ec", name: N }];
    tweak(state.seats[1]!.minions[0]!);
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "bleed:V1"]]);
    const out = new Set<string>();
    for (let i = 0; i < 14; i++) {
      const dp = engine.decision();
      if (!dp) break;
      for (const o of dp.options) if (o.id.startsWith(`play:${N}`)) out.add(o.id);
      runTrace(engine, [[dp.seat, dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id]]);
    }
    return [...out];
  }
  it("is not offered unless the reacting vampire is a primogen", () => {
    expect(seen(() => {}, 1)).toEqual([]);
    expect(seen((w) => { w.locked = true; })).toEqual([]);
  });
  it("an unlocked primogen never gets the wake mode (it is for a locked primogen)", () => {
    const ids = seen((w) => { w.title = "primogen"; }, 1);
    expect(ids.some((i) => i.includes(":wake:"))).toBe(false);
  });
  it("a locked primogen unlocks and attempts to block (wake mode only)", () => {
    const ids = seen((w) => { w.title = "primogen"; w.locked = true; });
    expect(ids.some((i) => i.includes(":wake:"))).toBe(true);
    expect(ids.some((i) => i.includes(":intercept:"))).toBe(false);
  });
});
