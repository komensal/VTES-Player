/**
 * Wave 486 — Forger's Hammer (3.767; group G00148).
 * "Only usable when an action to equip a non-unique melee weapon from your hand
 * is successful. [pot] Put this card on the weapon. This weapon inflicts +1
 * damage each strike. [POT] As above, and the cost of this weapon is reduced by
 * 1 blood or 1 pool."
 * G00148: RTR 19960221, RTR 19970630 / TOM 19960225 (read by the shared
 * `equipmentMeleeDamageBonus` reader, pinned in wave 380; no direct ruling here).
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (s: GameState, id: string): MinionState => s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;
const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];

function arrange(level: "basic" | "superior", weapon: string) {
  const state = threeSeatGame();
  const turn = state.frames.find((f) => f.kind === "turn")!;
  if (turn.kind !== "turn") throw new Error("no turn");
  Object.assign(turn, { phase: "minion", unlockDone: true, edgeDone: true, unlockAbilitiesDone: true });
  Object.assign(find(state, "V1"), { disciplines: { pot: level }, blood: 5, capacity: 8 });
  state.seats[0]!.pool = 10;
  state.seats[0]!.hand = [{ id: "w1", name: weapon }, { id: "fh", name: "Forger's Hammer" }];
  return { state, engine: new VtesEngine(state, testRegistry) };
}
/** Play the equip action and walk to the first decision that offers the Hammer (or give up). */
function equipAndWalk(a: ReturnType<typeof arrange>): string[] {
  const equipOpt = ids(a.engine).find((i) => i.startsWith("play:") && i.includes(":V1:") && i.endsWith(":w1"));
  if (!equipOpt) throw new Error(`no equip option: ${ids(a.engine).join(", ")}`);
  a.engine.choose(equipOpt);
  for (let i = 0; i < 40; i++) {
    const o = ids(a.engine);
    if (o.some((x) => x.startsWith("play:Forger's Hammer"))) return o;
    const dp = a.engine.decision();
    if (!dp) break;
    a.engine.choose((dp.options.find((x) => x.id === "pass") ?? dp.options[0]!).id);
  }
  return ids(a.engine);
}

describe("Forger's Hammer — window and weapon gate", () => {
  it("printed: after a successful equip of a non-unique melee weapon from hand, [pot] offers it (positive control: Dagger)", () => {
    const a = arrange("basic", "Dagger");
    const o = equipAndWalk(a);
    expect(o.some((i) => i.startsWith("play:Forger's Hammer:basic:V1"))).toBe(true);
    expect(o.some((i) => i.startsWith("play:Forger's Hammer:superior"))).toBe(false);
  });
  it("printed: not offered without [pot] (negative space)", () => {
    const a = arrange("basic", "Dagger");
    find(a.state, "V1").disciplines = {};
    const o = equipAndWalk(a);
    expect(o.some((i) => i.startsWith("play:Forger's Hammer"))).toBe(false);
  });
  it("printed: not offered for a non-melee weapon (negative; same fixture, different weapon)", () => {
    const a = arrange("basic", ".44 Magnum");
    const o = equipAndWalk(a);
    expect(o.some((i) => i.startsWith("play:Forger's Hammer"))).toBe(false);
  });
  it("printed: put on the weapon, +1 per strike carrier tagged onCard; superior refunds 1 pool of the weapon cost", () => {
    const a = arrange("superior", "Dagger");
    const poolBefore = a.state.seats[0]!.pool;
    const o = equipAndWalk(a);
    const opt = o.find((i) => i.startsWith("play:Forger's Hammer:superior:V1"))!;
    expect(opt).toBeTruthy();
    const mid = a.state.seats[0]!.pool;
    a.engine.choose(opt);
    for (let i = 0; i < 20 && !find(a.state, "V1").attached.some((p) => p.card.name === "Forger's Hammer"); i++) {
      const dp = a.engine.decision();
      if (!dp) break;
      a.engine.choose((dp.options.find((x) => x.id === "pass") ?? dp.options[0]!).id);
    }
    const fh = find(a.state, "V1").attached.find((p) => p.card.name === "Forger's Hammer");
    expect(fh?.tags).toContain("onCard:w1");
    expect(fh?.statics.equipmentMeleeDamageBonus).toBe(1);
    expect(a.state.seats[0]!.pool).toBe(mid + 1); // Dagger costs 1 pool: reduced by 1
    expect(poolBefore - mid).toBe(1);
  });
  it("printed: basic mode gives no refund (control for the superior test)", () => {
    const a = arrange("basic", "Dagger");
    const o = equipAndWalk(a);
    const mid = a.state.seats[0]!.pool;
    a.engine.choose(o.find((i) => i.startsWith("play:Forger's Hammer:basic:V1"))!);
    for (let i = 0; i < 20 && !find(a.state, "V1").attached.some((p) => p.card.name === "Forger's Hammer"); i++) {
      const dp = a.engine.decision();
      if (!dp) break;
      a.engine.choose((dp.options.find((x) => x.id === "pass") ?? dp.options[0]!).id);
    }
    expect(find(a.state, "V1").attached.some((p) => p.card.name === "Forger's Hammer")).toBe(true);
    expect(a.state.seats[0]!.pool).toBe(mid);
  });
});
