/**
 * Wave 256 — priority precon cards: Change of Target, Perfect Paragon,
 * Scalpel Tongue. One test per ruling line, named by its id.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine, currentIntercept } from "../../src/engine/index.ts";
import { makeAlly, makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}

function perm(id: string, name: string, tags: string[] = []): PermanentInPlay {
  return { card: { id, name }, locked: false, usedThisPhase: false, statics: {}, tags: ["equipment", ...tags] };
}

const ids = (engine: VtesEngine): string[] => engine.decision()?.options.map((o) => o.id) ?? [];
const has = (engine: VtesEngine, prefix: string): boolean => ids(engine).some((o) => o.startsWith(prefix));

/** Pass until the wanted seat is offered an option with this prefix. */
function reach(engine: VtesEngine, seat: string, prefix: string, limit = 40): boolean {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) return false;
    if (dp.seat === seat && dp.options.some((o) => o.id.startsWith(prefix))) return true;
    const pass = dp.options.find((o) => o.id === "pass");
    if (!pass) return false;
    engine.choose(pass.id);
  }
  return false;
}

/** Choose the first option with this prefix. */
function take(engine: VtesEngine, prefix: string): void {
  const o = ids(engine).find((id) => id.startsWith(prefix));
  if (!o) throw new Error(`no ${prefix}; got ${ids(engine).join(", ")}`);
  engine.choose(o);
}

/** Pass until no action is underway. */
function settle(engine: VtesEngine, state: GameState): void {
  for (let i = 0; i < 40; i++) {
    const dp = engine.decision();
    if (!dp) return;
    if (!state.frames.some((f) => f.kind === "action" || f.kind === "blockAttempt")) return;
    const pick = dp.options.find((o) => o.id === "pass") ?? dp.options[0]!;
    engine.choose(pick.id);
  }
}

/** Announce `action`, have `blocker` try to block, play Change of Target. */
function changeTarget(engine: VtesEngine, state: GameState, action: string, blocker: string): void {
  take(engine, action);
  expect(reach(engine, state.seats.find((s) => s.minions.some((m) => m.id === blocker))!.id, `block:${blocker}`)).toBe(true);
  engine.choose(`block:${blocker}`);
  const actor = state.frames.find((f) => f.kind === "action");
  if (actor?.kind !== "action") throw new Error("no action");
  // Make the block succeed against a stealthy action too.
  engine.emit({ type: "InterceptModified", actionId: actor.actionId, minion: blocker, delta: 2, source: "test" });
  expect(reach(engine, actor.actingSeat, "play:Change of Target")).toBe(true);
  take(engine, "play:Change of Target");
  settle(engine, state);
}

function game(extra: Array<{ id: string; name: string }> = []): { state: GameState; engine: VtesEngine } {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 4, capacity: 8 });
  state.seats[0]!.hand.push({ id: "ct", name: "Change of Target" }, ...extra);
  return { state, engine: new VtesEngine(state, testRegistry) };
}

describe("Change of Target (100323) — rulings", () => {
  it("LSJ 20070709: the action reached resolution, so the unlocked vampire cannot repeat it", () => {
    const { state, engine } = game();
    changeTarget(engine, state, "bleed:V1", "M");
    expect(find(state, "V1").locked).toBe(false);
    expect(find(state, "V1").cannotRepeat).toEqual(["bleed"]);
    expect(ids(engine)).not.toContain("bleed:V1");
    expect(ids(engine)).toContain("hunt:V1"); // positive control
    expect(state.eventLog.some((e) => e.type === "BloodBurned" && e.minion === "V1")).toBe(false); // free
  });

  // LSJ 20090617 (the same sentence as LSJ 20060522) is this pair of tests;
  // RTR 19991206 is in block-taxes.test.ts, RTR 20180719 in wave 239.
  it("LSJ 20060522: an equip without a card is not the same as the equipment's action card", () => {
    const { state, engine } = game([{ id: "h44", name: ".44 Magnum" }]);
    state.seats[0]!.minions.push(makeMinion("B", "Alice", { attached: [perm("k1", ".44 Magnum", ["weapon", "gun"])] }));
    changeTarget(engine, state, "equipfrom:V1:k1", "M");
    expect(ids(engine)).not.toContain("equipfrom:V1:k1");
    expect(has(engine, "play:.44 Magnum:-:V1")).toBe(true);
  });

  it("LSJ 20060824: …and the other way round — the card action leaves the card-less one open", () => {
    const { state, engine } = game([{ id: "h44", name: ".44 Magnum" }]);
    state.seats[0]!.minions.push(makeMinion("B", "Alice", { attached: [perm("k1", "Kevlar Vest", ["armor"])] }));
    changeTarget(engine, state, "play:.44 Magnum:-:V1", "M");
    expect(has(engine, "play:.44 Magnum:-:V1")).toBe(false);
    expect(ids(engine)).toContain("equipfrom:V1:k1");
  });

  for (const victim of ["rescue", "diablerize"] as const) {
    const source = victim === "rescue" ? "RTR 19950509" : "LSJ 20080710";
    it(`${source}: a ${victim} with a different target is a different action; the same target is not`, () => {
      const { state, engine } = game();
      find(state, "M").inTorpor = true;
      state.seats[1]!.minions.push(makeMinion("T2", "Bob", { inTorpor: true }));
      expect(has(engine, `${victim}:V1:M`)).toBe(true);
      changeTarget(engine, state, `${victim}:V1:M`, "W");
      expect(find(state, "V1").locked).toBe(false);
      expect(has(engine, `${victim}:V1:M`)).toBe(false);
      expect(has(engine, `${victim}:V1:T2`)).toBe(true);
    });
  }

  it("ANK 20200502: equipping from a minion — one shared equipment makes it the same action", () => {
    const { state, engine } = game();
    state.seats[0]!.minions.push(makeMinion("B", "Alice", {
      attached: [perm("e1", ".44 Magnum", ["weapon", "gun"]), perm("e2", "Kevlar Vest", ["armor"])],
    }));
    changeTarget(engine, state, "equipfrom:V1:e1", "M");
    expect(ids(engine)).not.toContain("equipfrom:V1:e1");
    expect(ids(engine)).not.toContain("equipfrom:V1:e1,e2");
    expect(ids(engine)).toContain("equipfrom:V1:e2");
  });

  it("LSJ 20080725: a second copy in play provides a different action", () => {
    const state = threeSeatGame();
    const tf = state.frames[0]!;
    if (tf.kind === "turn") tf.seat = "Bob";
    Object.assign(find(state, "W"), { blood: 6, clan: "Nosferatu" });
    state.seats[0]!.permanents.push(perm("cs1", "Creeping Sabotage"), perm("cs2", "Creeping Sabotage"));
    state.seats[1]!.hand.push({ id: "ct", name: "Change of Target" });
    const engine = new VtesEngine(state, testRegistry);
    changeTarget(engine, state, "act:Creeping Sabotage:cs1:burn:W", "V1");
    expect(find(state, "W").locked).toBe(false);
    expect(has(engine, "act:Creeping Sabotage:cs1:burn:W")).toBe(false);
    expect(has(engine, "act:Creeping Sabotage:cs2:burn:W")).toBe(true);
  });

  it("leaving torpor is barred like any other action", () => {
    const { state, engine } = game();
    Object.assign(find(state, "V1"), { inTorpor: true });
    expect(ids(engine)).toContain("leave:V1");
    changeTarget(engine, state, "leave:V1", "M");
    expect(find(state, "V1")).toMatchObject({ inTorpor: true, locked: false });
    expect(ids(engine)).not.toContain("leave:V1");
  });

  it("LSJ 19980224: only after a block that SUCCEEDS — not before one, not while it fails", () => {
    const { state, engine } = game();
    engine.choose("bleed:V1");
    expect(has(engine, "play:Change of Target")).toBe(false); // nobody blocks yet
    expect(reach(engine, "Bob", "block:M")).toBe(true);
    engine.choose("block:M");
    expect(reach(engine, "Alice", "play:Change of Target")).toBe(true); // positive control
    const af = state.frames.find((f) => f.kind === "action");
    if (af?.kind !== "action") throw new Error("no action");
    engine.emit({ type: "StealthModified", actionId: af.actionId, delta: 1, source: "test" });
    expect(has(engine, "play:Change of Target")).toBe(false);
  });

  it("LSJ 20010803-1: no other modifier or reaction can be played afterwards", () => {
    const { state, engine } = game();
    find(state, "V1").disciplines = { dom: "basic" };
    engine.choose("bleed:V1");
    expect(reach(engine, "Bob", "block:M")).toBe(true);
    engine.choose("block:M");
    expect(reach(engine, "Alice", "play:Conditioning")).toBe(true); // positive control
    take(engine, "play:Change of Target");
    for (let i = 0; i < 40 && state.frames.some((f) => f.kind === "action"); i++) {
      const dp = engine.decision()!;
      if (!state.frames.some((f) => f.kind === "cardPlay")) {
        expect(dp.options.filter((o) => o.id.startsWith("play:")).map((o) => `${dp.seat} ${o.id}`)).toEqual([]);
      }
      engine.choose("pass");
    }
    expect(state.frames.some((f) => f.kind === "action")).toBe(false);
  });

  it("LSJ 19980112: a barred mandatory bleed leaves the vampire stuck", () => {
    const run = (barred: boolean): string[] => {
      const state = threeSeatGame();
      const v = find(state, "V1");
      v.attached.push({ ...perm("elen", "Elen"), statics: { mustBleed: { bonus: 0 } } });
      if (barred) v.cannotRepeat = ["bleed"];
      return ids(new VtesEngine(state, testRegistry)).filter((o) => o.includes("V1"));
    };
    expect(run(true)).toEqual([]);
    expect(run(false)).toEqual(["bleed:V1"]);
  });

  it("LSJ 20050105-2: used while leaving torpor, the blocker gets no diablerie", () => {
    const run = (useCard: boolean): boolean => {
      const { state, engine } = game();
      find(state, "V1").inTorpor = true;
      engine.choose("leave:V1");
      expect(reach(engine, "Bob", "block:M")).toBe(true);
      engine.choose("block:M");
      const af = state.frames.find((f) => f.kind === "action");
      if (af?.kind !== "action") throw new Error("no action");
      engine.emit({ type: "InterceptModified", actionId: af.actionId, minion: "M", delta: 2, source: "test" });
      if (useCard) {
        expect(reach(engine, "Alice", "play:Change of Target")).toBe(true);
        take(engine, "play:Change of Target");
      }
      let offered = false;
      for (let i = 0; i < 40; i++) {
        const dp = engine.decision();
        if (!dp || !state.frames.some((f) => f.kind !== "turn")) break;
        offered ||= dp.options.some((o) => o.id.includes("diablerize"));
        engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
      }
      return offered;
    };
    expect(run(true)).toBe(false);
    expect(run(false)).toBe(true);
  });
});

// ---------------------------------------------------------------------------

/** Alice calls Anarchist Uprising and reaches the polling step. */
function polling(engine: VtesEngine): void {
  runTrace(engine, [
    ["Alice", "play:Anarchist Uprising"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
}

// An automatically passing referendum gets no polling step at all
// (`settle`), which is what enforces G00022 for every polling card.
describe("Perfect Paragon (101387)", () => {
  function paragon(level: "basic" | "superior", autoPass = false): { state: GameState; engine: VtesEngine } {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { title: "prince", blood: 4, capacity: 8, disciplines: { pre: level } });
    state.seats[0]!.hand.push({ id: "au", name: "Anarchist Uprising" }, { id: "pp", name: "Perfect Paragon" });
    if (autoPass) state.seats[0]!.autoPassReferendum = {};
    return { state, engine: new VtesEngine(state, testRegistry) };
  }
  /** Whether the +3 votes mode is offered at any point of the referendum. */
  const votesOffered = (engine: VtesEngine): boolean =>
    reach(engine, "Alice", "play:Perfect Paragon:basic");

  for (const ruling of ["PIB 20150105", "LSJ 19980107"]) {
    it(`${ruling}: no extra votes during a referendum that is automatically passing`, () => {
      const auto = paragon("basic", true);
      take(auto.engine, "play:Anarchist Uprising");
      expect(votesOffered(auto.engine)).toBe(false);
      expect(auto.state.eventLog.some((e) => e.type === "ReferendumResolved" && e.passed)).toBe(true);
      const normal = paragon("basic");
      take(normal.engine, "play:Anarchist Uprising");
      expect(votesOffered(normal.engine)).toBe(true); // positive control
    });
  }

  it("costs 1 blood, needs Presence, and [pre] cannot use the superior", () => {
    const { state, engine } = paragon("basic");
    take(engine, "play:Anarchist Uprising");
    expect(reach(engine, "Alice", "play:Perfect Paragon:basic")).toBe(true);
    take(engine, "play:Perfect Paragon:basic");
    for (let i = 0; i < 3; i++) engine.choose("pass");
    expect(find(state, "V1").blood).toBe(3);

    const none = paragon("basic");
    find(none.state, "V1").disciplines = {};
    take(none.engine, "play:Anarchist Uprising");
    expect(votesOffered(none.engine)).toBe(false);

    const basic = paragon("basic");
    basic.engine.choose("bleed:V1");
    expect(reach(basic.engine, "Alice", "play:Perfect Paragon:superior")).toBe(false);
  });

  /** V1 (capacity 8) bleeds; Bob holds a younger, an equal, an older
   *  vampire and an ally. */
  function bleeding(): { state: GameState; engine: VtesEngine } {
    const { state, engine } = paragon("superior");
    Object.assign(find(state, "W"), { capacity: 5 });
    Object.assign(find(state, "M"), { capacity: 8 });
    state.seats[1]!.minions.push(makeMinion("O", "Bob", { capacity: 10 }), makeAlly("A", "Bob", 2));
    return { state, engine };
  }

  it("LSJ 20020612: playable with no block attempt; allies and younger vampires only get -1 intercept", () => {
    const { state, engine } = bleeding();
    engine.choose("bleed:V1");
    expect(reach(engine, "Alice", "play:Perfect Paragon:superior")).toBe(true);
    const af = state.frames.find((f) => f.kind === "action");
    if (af?.kind !== "action") throw new Error("no action");
    const read = (): number[] => ["W", "M", "O", "A"].map((m) => currentIntercept(state, af.actionId, m));
    const before = read();
    take(engine, "play:Perfect Paragon:superior");
    for (let i = 0; i < 3; i++) engine.choose("pass");
    expect(read().map((v, i) => v - before[i]!)).toEqual([-1, 0, 0, -1]);
    expect(find(state, "V1").blood).toBe(3);
  });

  it("LSJ 20020612: still playable once blocks are declined, before resolution", () => {
    const { state, engine } = bleeding();
    engine.choose("bleed:V1");
    let atC = false;
    for (let i = 0; i < 40 && !atC; i++) {
      const dp = engine.decision();
      const af = state.frames.find((f) => f.kind === "action");
      if (!dp || af?.kind !== "action") break;
      if (af.step === "C" && dp.seat === "Alice") {
        atC = true;
        expect(has(engine, "play:Perfect Paragon:superior")).toBe(true);
      } else engine.choose("pass");
    }
    expect(atC).toBe(true);
  });
});

describe("Scalpel Tongue (101686)", () => {
  function scalpel(
    disciplines: MinionState["disciplines"],
    autoPass = false,
  ): { state: GameState; engine: VtesEngine } {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { title: "prince", disciplines, blood: 3 });
    find(state, "W").title = "prince";
    state.seats[0]!.hand.push({ id: "au", name: "Anarchist Uprising" }, { id: "st", name: "Scalpel Tongue" });
    if (autoPass) state.seats[0]!.autoPassReferendum = {};
    return { state, engine: new VtesEngine(state, testRegistry) };
  }
  const both = { cel: "basic", pre: "basic" } as const;
  /** Bob's prince votes, then Alice's options are read. */
  function afterVote(disciplines: MinionState["disciplines"]): { state: GameState; engine: VtesEngine } {
    const t = scalpel(disciplines);
    polling(t.engine);
    runTrace(t.engine, [["Alice", "pass"], ["Bob", "vote:W:against"]]);
    return t;
  }

  for (const ruling of ["PIB 20150105", "LSJ 19980107"]) {
    it(`${ruling}: not usable during a referendum that is automatically passing`, () => {
      const auto = scalpel(both, true);
      take(auto.engine, "play:Anarchist Uprising");
      let offered = false;
      for (let i = 0; i < 40 && auto.engine.decision(); i++) {
        offered ||= has(auto.engine, "play:Scalpel Tongue");
        if (auto.state.eventLog.some((e) => e.type === "ReferendumResolved")) break;
        auto.engine.choose("pass");
      }
      expect(auto.state.eventLog.some((e) => e.type === "ReferendumResolved" && e.passed)).toBe(true);
      expect(offered).toBe(false);
      const t = afterVote(both);
      expect(has(t.engine, "play:Scalpel Tongue")).toBe(true); // positive control
    });
  }

  it("needs Celerity AND Presence; superior needs both at superior", () => {
    expect(has(afterVote({ cel: "superior" }).engine, "play:Scalpel Tongue")).toBe(false);
    expect(has(afterVote({ pre: "superior" }).engine, "play:Scalpel Tongue")).toBe(false);
    const mixed = afterVote({ cel: "superior", pre: "basic" }).engine;
    expect(has(mixed, "play:Scalpel Tongue:basic")).toBe(true);
    expect(has(mixed, "play:Scalpel Tongue:superior")).toBe(false);
  });

  it("basic costs the player 1 blood and burns none of the target's", () => {
    const { state, engine } = afterVote(both);
    const theirs = find(state, "W").blood;
    take(engine, "play:Scalpel Tongue:basic");
    for (let i = 0; i < 3; i++) engine.choose("pass");
    expect(find(state, "V1").blood).toBe(2);
    expect(find(state, "W").blood).toBe(theirs);
    expect(find(state, "W").locked).toBe(true);
  });

  it("superior is 'as above': only a vampire who has voted, locked as well as burned", () => {
    const early = scalpel({ cel: "superior", pre: "superior" });
    polling(early.engine);
    expect(has(early.engine, "play:Scalpel Tongue")).toBe(false);
    const { state, engine } = afterVote({ cel: "superior", pre: "superior" });
    take(engine, "play:Scalpel Tongue:superior");
    for (let i = 0; i < 3; i++) engine.choose("pass");
    expect(find(state, "W").locked).toBe(true);
  });

  it("works as a REACTION for another Methuselah's vampire, which must be unlocked", () => {
    const run = (locked: boolean): boolean => {
      const state = threeSeatGame();
      Object.assign(find(state, "V1"), { title: "prince" });
      Object.assign(find(state, "W"), { disciplines: both, blood: 3, locked });
      state.seats[0]!.hand.push({ id: "au", name: "Anarchist Uprising" });
      state.seats[1]!.hand.push({ id: "st", name: "Scalpel Tongue" });
      const engine = new VtesEngine(state, testRegistry);
      polling(engine);
      runTrace(engine, [["Alice", "vote:V1:for"]]);
      return reach(engine, "Bob", "play:Scalpel Tongue:basic:W:V1", 4);
    };
    expect(run(false)).toBe(true);
    expect(run(true)).toBe(false);
  });
});
