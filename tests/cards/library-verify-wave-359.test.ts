/**
 * Wave 359 — Bond with the Mountain (100235).
 * openspec change weryfikacja-zasad-i-kart; text from data/vtes-raw.json:
 * "[tha] Strike: dodge, with an optional press. [vis] Strike: combat ends.
 * Unlock both combatants. [VIS] Strike: combat ends. Unlock this vampire."
 */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const v1 = (s: GameState) => s.seats[0]!.minions[0]!;
const w = (s: GameState) => s.seats[1]!.minions[0]!;

type Opt = NonNullable<ReturnType<VtesEngine["decision"]>>["options"][number];
const quiet = (options: Opt[]) =>
  options.find((o) => o.id === "pass") ?? options.find((o) => o.id === "strike:hand") ??
  options.find((o) => o.id === "press:end") ?? options[0]!;

interface Setup {
  mine?: string[];
  disciplines?: MinionState["disciplines"];
  tweak?: (s: GameState) => void;
}

function combat(state: GameState): CombatFrame | undefined {
  const f = [...state.frames].reverse().find((x) => x.kind === "combat");
  return f?.kind === "combat" ? f : undefined;
}

function fight(o: Setup = {}) {
  const state = threeSeatGame();
  Object.assign(v1(state), { blood: 8, capacity: 8, strength: 1, disciplines: o.disciplines ?? {} });
  Object.assign(w(state), { blood: 7, capacity: 8, strength: 1, disciplines: {} });
  o.mine?.forEach((name, i) => state.seats[0]!.hand.push({ id: `a${i}`, name }));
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

function endOfCombat(engine: VtesEngine, state: GameState) {
  for (let i = 0; i < 80 && combat(state); i++) {
    const dp = engine.decision();
    if (!dp) return;
    runTrace(engine, [[dp.seat, quiet(dp.options).id]]);
  }
}

const lockBoth = () => {}; // V1 is locked by its own action; the blocker is locked below
const foe = (s: GameState) => s.seats.flatMap((x) => x.minions).find((m) => m.id === combat(s)!.opposing)!;
const BOND = "Bond with the Mountain";

describe("Bond with the Mountain", () => {
  it("[vis] basic: combat ends and BOTH combatants unlock; it is not a dodge", () => {
    const { state, engine } = fight({ mine: [BOND], disciplines: { vis: "basic" }, tweak: lockBoth });
    const f = foe(state); f.locked = true;
    const b0 = v1(state).blood;
    expect(take(engine, play(BOND, "basic", "vis"))).not.toBeNull();
    endOfCombat(engine, state);
    expect(v1(state).locked).toBe(false);
    expect(f.locked).toBe(false);
    expect(v1(state).blood).toBe(b0 - 1);
  });

  it("[VIS] superior: combat ends, only THIS vampire unlocks (control: basic unlocked both)", () => {
    const { state, engine } = fight({ mine: [BOND], disciplines: { vis: "superior" }, tweak: lockBoth });
    const f = foe(state); f.locked = true;
    expect(take(engine, play(BOND, "superior"))).not.toBeNull();
    endOfCombat(engine, state);
    expect(v1(state).locked).toBe(false);
    expect(f.locked).toBe(true);
  });

  it("[tha] basic: dodge with optional press — combat does NOT end, nobody unlocks", () => {
    const { state, engine } = fight({ mine: [BOND], disciplines: { tha: "basic" }, tweak: lockBoth });
    const f = foe(state); f.locked = true;
    expect(take(engine, (o: Opt) => o.id.startsWith(`play:${BOND}:basic:V1:a`))).not.toBeNull();
    const cf = combat(state)!;
    expect(cf).toBeDefined(); // combat continues: it is a dodge, not combat-ends
    expect(v1(state).locked).toBe(true);
    expect(f.locked).toBe(true);
  });

  it("RTR 19970630: the unlock happens before combat ends", () => {
    const { state, engine } = fight({ mine: [BOND], disciplines: { vis: "basic" }, tweak: lockBoth });
    const f = foe(state); f.locked = true;
    take(engine, play(BOND, "basic", "vis"));
    endOfCombat(engine, state);
    const log = state.eventLog.map((e) => e.type);
    const iu = log.lastIndexOf("MinionUnlocked");
    expect(iu).toBeGreaterThan(-1);
    const ic = log.lastIndexOf("CombatEnded");
    if (ic > -1) expect(iu).toBeLessThan(ic);
  });

  // RTR 20020501 / LSJ 20030717: not applicable — the unlock is emitted when
  // the combat-ends strike resolves, whatever continues or begins afterwards.
});
