/**
 * Combat cards added in bulk that did not do what they print (wave 9).
 * openspec change weryfikacja-zasad-i-kart; text from data/vtes-raw.json.
 */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeAlly, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const v1 = (s: GameState) => s.seats[0]!.minions[0]!;
const w = (s: GameState) => s.seats[1]!.minions[0]!;

type Opt = NonNullable<ReturnType<VtesEngine["decision"]>>["options"][number];
const quiet = (options: Opt[]) =>
  options.find((o) => o.id === "pass") ?? options.find((o) => o.id === "strike:hand") ??
  options.find((o) => o.id === "press:end") ?? options[0]!;

interface Setup {
  mine?: string[];
  theirs?: string[];
  disciplines?: MinionState["disciplines"];
  foeDisciplines?: MinionState["disciplines"];
  tweak?: (s: GameState) => void;
}

/** Alice's V1 bleeds, Bob's W blocks; both hold the named cards. */
function fight(o: Setup = {}) {
  const state = threeSeatGame();
  Object.assign(v1(state), { blood: 8, capacity: 8, strength: 1, disciplines: o.disciplines ?? {} });
  Object.assign(w(state), { blood: 7, capacity: 8, strength: 1, disciplines: o.foeDisciplines ?? {} });
  o.mine?.forEach((name, i) => state.seats[0]!.hand.push({ id: `a${i}`, name }));
  o.theirs?.forEach((name, i) => state.seats[1]!.hand.push({ id: `b${i}`, name }));
  o.tweak?.(state);
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [["Alice", "bleed:V1"]]);
  for (let i = 0; i < 60 && !combat(state); i++) {
    const dp = engine.decision()!;
    const block = dp.options.find((x) => x.id.startsWith("block:"));
    runTrace(engine, [[dp.seat, (block ?? quiet(dp.options)).id]]);
  }
  if (!combat(state)) throw new Error("no combat");
  return { state, engine };
}

function combat(state: GameState): CombatFrame | undefined {
  const f = [...state.frames].reverse().find((x) => x.kind === "combat");
  return f?.kind === "combat" ? f : undefined;
}

/** Step until an option matching `want` is offered; take it. */
function take(engine: VtesEngine, want: (o: Opt) => boolean, limit = 60): Opt | null {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) return null;
    const hit = dp.options.find(want);
    if (hit) { runTrace(engine, [[dp.seat, hit.id]]); return hit; }
    runTrace(engine, [[dp.seat, quiet(dp.options).id]]);
  }
  return null;
}

const play = (name: string, mode: "basic" | "superior", part = "") => (o: Opt) =>
  o.id.startsWith(`play:${name}:${mode}`) && o.id.includes(part);

/** Pass everything (running `seen` over each option list) until `done`. */
function run(engine: VtesEngine, done: () => boolean, seen: (o: Opt) => void = () => {}) {
  for (let i = 0; i < 80 && !done(); i++) {
    const dp = engine.decision();
    if (!dp) return;
    dp.options.forEach(seen);
    runTrace(engine, [[dp.seat, quiet(dp.options).id]]);
  }
}
const endOfCombat = (engine: VtesEngine, state: GameState) => run(engine, () => !combat(state));

function offeredInCombat(o: Setup, prefix: string, tweak?: (cf: CombatFrame) => void) {
  const { state, engine } = fight(o);
  tweak?.(combat(state)!);
  let found = false;
  run(engine, () => !combat(state), (x) => { if (x.id.startsWith(prefix)) found = true; });
  return found;
}

const hurt = (s: GameState, id: string) =>
  s.eventLog.flatMap((e) => (e.type === "DamageInflicted" && e.minion === id ? [e] : []));
const total = (s: GameState, id: string) => hurt(s, id).reduce((n, e) => n + e.amount, 0);

describe("steals, presses and strikes", () => {
  it("Call the Lamprey basic needs an ally; superior steals from a vampire", () => {
    const basic = { mine: ["Call the Lamprey"], disciplines: { obt: "basic" as const } };
    expect(offeredInCombat(basic, "play:Call the Lamprey")).toBe(false);
    expect(offeredInCombat({ ...basic, tweak: (s) => { s.seats[1]!.minions = [makeAlly("W", "Bob", 4)]; } },
      "play:Call the Lamprey")).toBe(true);
    const { state, engine } = fight({ mine: ["Call the Lamprey"], disciplines: { obt: "superior" } });
    expect(take(engine, play("Call the Lamprey", "superior"))).not.toBeNull();
    endOfCombat(engine, state);
    expect(w(state).blood).toBe(6);
    expect(state.eventLog.some((e) => e.type === "DamageInflicted" && e.minion === "W")).toBe(false);
  });

  it("Circle presses and gives a maneuver next round", () => {
    const { state, engine } = fight({ mine: ["Circle"], disciplines: { flight: "basic" } });
    expect(take(engine, play("Circle", "basic"))).not.toBeNull();
    run(engine, () => (combat(state)?.round ?? 9) === 2);
    expect(combat(state)?.round).toBe(2);
  });

  it("Collapse the Arches is for the blocker of a directed action at long range", () => {
    const asBlocker = { theirs: ["Collapse the Arches"], foeDisciplines: { vis: "superior" as const } };
    const { state, engine } = fight(asBlocker);
    combat(state)!.range = "long";
    combat(state)!.step = "chooseStrike";
    expect(take(engine, play("Collapse the Arches", "superior"))).not.toBeNull();
    endOfCombat(engine, state);
    expect(total(state, "V1")).toBe(4);
    expect(offeredInCombat({ mine: ["Collapse the Arches"], disciplines: { vis: "superior" } },
      "play:Collapse the Arches", (cf) => { cf.range = "long"; cf.step = "chooseStrike"; })).toBe(false);
  });

  it("Dagon's Call keeps hurting in every press step of the combat", () => {
    const { state, engine } = fight({ mine: ["Dagon's Call"], disciplines: { qui: "superior" } });
    expect(take(engine, play("Dagon's Call", "superior"))).not.toBeNull();
    endOfCombat(engine, state);
    // Hand strike 1 + 1, then 1 at the press step.
    expect(hurt(state, "W").map((e) => e.amount)).toEqual([2, 1]);
  });

  it("Smite burns electronic equipment on both sides", () => {
    const gadget = (m: MinionState) => m.attached.push({
      card: { id: `e${m.id}`, name: "IR Goggles" }, controller: m.controller, owner: m.controller,
      locked: false, usedThisPhase: false, statics: {}, tags: ["equipment", "electronic"],
    });
    const { state, engine } = fight({
      mine: ["Smite"], disciplines: { ven: "basic" }, theirs: ["Spiritual Intervention"],
      foeDisciplines: { nec: "basic" }, tweak: (s) => { gadget(v1(s)); gadget(w(s)); },
    });
    expect(take(engine, play("Smite", "basic"))).not.toBeNull();
    expect(take(engine, play("Spiritual Intervention", "basic"), 6)).not.toBeNull();
    endOfCombat(engine, state);
    expect(total(state, "W")).toBe(0);
    expect(v1(state).attached).toEqual([]);
    expect(w(state).attached).toEqual([]);
  });
});

describe("before-range cards", () => {
  it("Thoughts Betrayed [dom] adds a point of damage this round", () => {
    const { state, engine } = fight({ mine: ["Thoughts Betrayed"], disciplines: { dom: "basic" } });
    expect(take(engine, play("Thoughts Betrayed", "basic"))).not.toBeNull();
    endOfCombat(engine, state);
    expect(total(state, "W")).toBe(2);
  });

  it("Thoughts Betrayed [DOM] shuts out the opposing strike cards", () => {
    const base = { theirs: ["Spiritual Intervention"], foeDisciplines: { nec: "superior" as const } };
    expect(offeredInCombat(base, "play:Spiritual Intervention")).toBe(true);
    const { state, engine } = fight({ ...base, mine: ["Thoughts Betrayed"], disciplines: { dom: "superior" } });
    expect(take(engine, play("Thoughts Betrayed", "superior"))).not.toBeNull();
    let offered = false;
    run(engine, () => !combat(state), (x) => { if (x.id.startsWith("play:Spiritual Intervention")) offered = true; });
    expect(offered).toBe(false);
  });

  it("Crawling Chamber superior damages in the press step", () => {
    const { state, engine } = fight({ mine: ["Crawling Chamber"], disciplines: { vis: "superior" } });
    expect(take(engine, play("Crawling Chamber", "superior"))).not.toBeNull();
    endOfCombat(engine, state);
    expect(total(state, "W")).toBe(2);
  });

  it("Neebi needs a Laibon with three Aye and sets the range", () => {
    const aye = (n: number) => (s: GameState) => {
      const m = v1(s);
      m.sect = "laibon";
      for (let i = 0; i < n; i++) m.attached.push({
        card: { id: `aye${i}`, name: "Aye" }, controller: m.controller, owner: m.controller,
        locked: false, usedThisPhase: false, statics: {}, tags: [],
      });
    };
    expect(offeredInCombat({ mine: ["Neebi"], tweak: aye(2) }, "play:Neebi")).toBe(false);
    const { state, engine } = fight({ mine: ["Neebi"], tweak: aye(3) });
    expect(take(engine, play("Neebi", "basic", "long"))).not.toBeNull();
    run(engine, () => combat(state)?.range === "long");
    expect(combat(state)?.range).toBe("long");
  });
});
