/**
 * Wave 421 — Coterie Tactics (100432): "Choose another ready unlocked
 * vampire you control of the same sect as this reacting vampire. These two
 * vampires attempt to block, using the sum of their intercept to see if the
 * block succeeds. If successful, both lock and then you choose one to be the
 * blocking vampire (and the other ceases to be blocking)."
 * Rulings: LSJ 20090309 (the one who ceases to block is still considered to
 * have blocked), group "Forces Block attempt": ANK 20181122-2 (usable by a
 * vampire already attempting), LSJ 20010714-2 (not usable if the vampire
 * cannot attempt), ANK 20180623 (does not ignore prey/predator/target
 * restrictions). docs/coterie-tactics-design.md
 */
import { describe, expect, it } from "vitest";
import type { GameState, LegalOption, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const CT = "Coterie Tactics";
const minion = (s: GameState, id: string): MinionState =>
  s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;
const intercept = (n: number) => ({ card: { id: `int${n}`, name: "intercept" }, locked: false, usedThisPhase: false, statics: { intercept: n }, tags: [] });
const noBlock = { card: { id: "nb", name: "no block" }, locked: false, usedThisPhase: false, statics: { cannotBlock: true }, tags: [] };
const ctOpts = (e: VtesEngine): LegalOption[] => (e.decision()?.options ?? []).filter((o) => o.id.startsWith(`play:${CT}`));

/** Alice hunts (+1 stealth). Bob's M (reactor) and W (partner) are Camarilla. */
function game(setup: (s: GameState) => void = () => undefined) {
  const state = threeSeatGame();
  minion(state, "M").sect = "camarilla";
  minion(state, "W").sect = "camarilla";
  state.seats[1]!.hand = [{ id: "ct1", name: CT }];
  setup(state);
  const engine = new VtesEngine(state, testRegistry);
  engine.choose("hunt:V1");
  for (let i = 0; i < 12; i++) {
    const dp = engine.decision()!;
    if (dp.seat === "Bob" && dp.options.some((o) => o.id.startsWith("block:") || o.id.startsWith("play:"))) break;
    engine.choose(dp.options.find((o) => o.id === "pass")!.id);
  }
  return { state, engine };
}

/** Play Coterie Tactics with `reactor`, picking `partner`. */
function playCT(engine: VtesEngine, reactor: string, partner: string): void {
  engine.choose(`play:${CT}:basic:${reactor}:ct1`);
  engine.choose(`choice:${CT}:ct1:prePlayPick:${partner}`);
}
/** Pass every window until the blocker choice is raised (answered with
 *  `pickBlocker` when given) or only combat/non-pass decisions remain. */
function drive(engine: VtesEngine, pickBlocker?: string): void {
  for (let i = 0; i < 60; i++) {
    const dp = engine.decision();
    if (!dp) return;
    if (dp.options.some((o) => o.id.includes("coterieBlocker"))) {
      if (!pickBlocker) return;
      engine.choose(dp.options.find((o) => o.id.endsWith(`:${pickBlocker}`))!.id);
      continue;
    }
    const pass = dp.options.find((o) => o.id === "pass");
    if (!pass) return;
    engine.choose(pass.id);
  }
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
/** Pass windows until `done` holds. */
function passUntil(engine: VtesEngine, _s: GameState, done: () => boolean): void {
  for (let i = 0; i < 60 && !done(); i++) engine.choose(engine.decision()!.options.find((o) => o.id === "pass")!.id);
}
/** Pass until it is Bob's decision again. */
function toBob(engine: VtesEngine): void {
  for (let i = 0; i < 12 && engine.decision()!.seat !== "Bob"; i++) engine.choose("pass");
}
const ev = (s: GameState, type: string, f: (e: any) => boolean = () => true): any[] => s.eventLog.filter((e) => e.type === type && f(e));
const withW = (n: number) => (s: GameState) => { minion(s, "W").attached.push(intercept(n) as never); };

describe("Coterie Tactics — the sum of intercept", () => {
  it("control: M alone (intercept 0) cannot block Alice's +1 stealth hunt", () => {
    const { state, engine } = game(withW(1));
    engine.choose("block:M");
    drive(engine);
    expect(ev(state, "BlockFailed")).toHaveLength(1);
    expect(minion(state, "M").locked).toBe(false);
  });
  it("positive: M 0 + W 1 = 1 meets the stealth: the block succeeds, BOTH lock", () => {
    const { state, engine } = game(withW(1));
    playCT(engine, "M", "W");
    drive(engine);
    expect(ev(state, "BlockDeclared", (e) => e.blocker === "M")).toHaveLength(1);
    expect(ev(state, "BlockDeclared", (e) => e.blocker === "W")).toHaveLength(1);
    expect(ev(state, "BlockSucceeded")).toHaveLength(1);
    expect(minion(state, "M").locked).toBe(true);
    expect(minion(state, "W").locked).toBe(true);
  });
  it("negative: M 0 + W 0 = 0 < 1 stealth: the attempt fails and NEITHER locks, no choice, no combat", () => {
    const { state, engine } = game(withW(0));
    playCT(engine, "M", "W");
    drive(engine);
    expect(ev(state, "BlockFailed")).toHaveLength(1);
    expect(ev(state, "BlockSucceeded")).toHaveLength(0);
    expect(ev(state, "CombatBegan")).toHaveLength(0);
    expect(minion(state, "M").locked).toBe(false);
    expect(minion(state, "W").locked).toBe(false);
  });
  it("a failed joint attempt does not leave the partner summed into a later solo attempt", () => {
    const { state, engine } = game(withW(0));
    playCT(engine, "M", "W");
    passUntil(engine, state, () => ev(state, "BlockFailed").length === 1);
    minion(state, "W").attached.push(intercept(1) as never); // W gains intercept after the fact
    toBob(engine);
    engine.choose("block:M");
    drive(engine);
    expect(ev(state, "BlockFailed")).toHaveLength(2); // M alone still fails
    expect(ev(state, "BlockSucceeded")).toHaveLength(0);
  });
});

describe("Coterie Tactics — you choose the blocking vampire", () => {
  it("both options are offered to the controller; the chosen vampire fights", () => {
    const { state, engine } = game(withW(1));
    playCT(engine, "M", "W");
    drive(engine);
    const dp = engine.decision()!;
    expect(dp.seat).toBe("Bob");
    expect(dp.options.filter((o) => o.id.includes("coterieBlocker"))).toHaveLength(2);
    drive(engine, "W");
    const began = ev(state, "CombatBegan");
    expect(began).toHaveLength(1);
    expect(began[0]!.opposing).toBe("W");
  });
  it("positive control: choosing M instead makes M the combatant", () => {
    const { state, engine } = game(withW(1));
    playCT(engine, "M", "W");
    drive(engine, "M");
    expect(ev(state, "CombatBegan")[0]!.opposing).toBe("M");
  });
  it("LSJ 20090309: the one who ceases to block is still considered to have blocked", () => {
    const { state, engine } = game(withW(1));
    playCT(engine, "M", "W");
    drive(engine, "W");
    const af = state.frames.find((f) => f.kind === "action") as { blockAttemptedBy?: string[]; blockedBy?: string | null };
    expect(af.blockedBy).toBe("W");
    expect(af.blockAttemptedBy).toContain("M");
    expect(af.blockAttemptedBy).toContain("W");
  });
});

describe("Coterie Tactics — who may be the partner", () => {
  it("positive control: a same-sect ready unlocked vampire of yours is the only partner offered", () => {
    const { engine } = game(withW(1));
    engine.choose(`play:${CT}:basic:M:ct1`);
    expect(engine.decision()!.options.map((o) => o.id)).toEqual([`choice:${CT}:ct1:prePlayPick:W`]);
  });
  it("negative: a different sect is no partner — the card is not offered", () => {
    const { engine } = game((s) => { minion(s, "W").sect = "sabbat"; });
    expect(ctOpts(engine)).toHaveLength(0);
  });
  it("negative: a LOCKED vampire is no partner", () => {
    const { engine } = game((s) => { minion(s, "W").locked = true; });
    expect(ctOpts(engine).some((o) => o.id.includes(":M:"))).toBe(false);
  });
  it("negative: another Methuselah's same-sect vampire is no partner (you control)", () => {
    const { engine } = game((s) => {
      minion(s, "W").sect = "sabbat";
      minion(s, "N").sect = "camarilla";
    });
    expect(ctOpts(engine)).toHaveLength(0);
  });
  it("LSJ 20010714-2: a partner who cannot attempt to block makes the card unusable", () => {
    const { engine } = game((s) => { minion(s, "W").attached.push(noBlock as never); });
    expect(ctOpts(engine).some((o) => o.id.includes(":M:"))).toBe(false);
  });
  it("LSJ 20010714-2: a REACTOR who cannot attempt to block cannot play it either (control: W can)", () => {
    const { engine } = game((s) => { minion(s, "M").attached.push(noBlock as never); });
    expect(ctOpts(engine).some((o) => o.id.includes(":M:"))).toBe(false);
    expect(ctOpts(engine).some((o) => o.id.includes(":W:"))).toBe(false); // M cannot partner either
  });
});

describe("Coterie Tactics — already attempting / restrictions", () => {
  it("ANK 20181122-2: usable by a vampire already attempting to block — the partner joins and sums", () => {
    const { state, engine } = game(withW(1));
    engine.choose("block:M");
    toBob(engine);
    expect(ctOpts(engine).some((o) => o.id.includes(":M:"))).toBe(true);
    playCT(engine, "M", "W");
    drive(engine);
    expect(ev(state, "BlockDeclared", (e) => e.blocker === "W")).toHaveLength(1);
    expect(ev(state, "BlockSucceeded")).toHaveLength(1);
    expect(minion(state, "W").locked).toBe(true);
  });
  it("ANK 20181122-2 negative: W (not the attempting vampire) cannot play it into M's attempt", () => {
    const { engine } = game(withW(1));
    engine.choose("block:M");
    toBob(engine);
    expect(ctOpts(engine).some((o) => o.id.includes(":W:"))).toBe(false);
    expect(ctOpts(engine).some((o) => o.id.includes(":M:"))).toBe(true); // control
  });
  it("ANK 20180623: normal restrictions stand — a Methuselah who may not block this action is never offered it", () => {
    const state = threeSeatGame();
    minion(state, "N").sect = "camarilla";
    state.seats[2]!.minions.push({ ...minion(state, "N"), id: "N2", name: "N2", attached: [] } as never);
    state.seats[2]!.hand.push({ id: "ct1", name: CT });
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("bleed:V1");
    let carolSeen = 0;
    for (let i = 0; i < 12; i++) {
      const dp = engine.decision();
      if (!dp) break;
      if (dp.seat === "Carol") {
        carolSeen++;
        expect(dp.options.some((o) => o.id.startsWith(`play:${CT}`))).toBe(false);
      }
      const pass = dp.options.find((o) => o.id === "pass");
      if (!pass) break;
      engine.choose(pass.id);
    }
    expect(carolSeen).toBeGreaterThan(0); // negative space: Carol did get windows
  });
});
