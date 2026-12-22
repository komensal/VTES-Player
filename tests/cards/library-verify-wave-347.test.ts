/**
 * Verification wave 347 — ruling-named tests for the queued entry
 * 3.545 / 3.645 / 3.941 / 3.1103 / 3.941 / 3.1931 (Direct Intervention,
 * Enkil Cog, Hourglass, Life Boon, Domain of Evernight, Talbot's Chainsaw).
 *
 * Evidence: rules:lookup rulings LSJ 20020314 / PIB 20130319 (Domain),
 * LSJ 20090304-1 / LSJ 20100514 (Talbot), LSJ 20061207 / LSJ 20061013 /
 * LSJ 20030224 (Direct Intervention cancel group G00058).
 */
import { describe, expect, it } from "vitest";
import type { DecisionPoint, GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
const ids = (engine: VtesEngine): string[] => engine.decision()!.options.map((o) => o.id);

function choosePrefix(engine: VtesEngine, prefix: string): void {
  const dp = engine.decision();
  const opt = dp?.options.find((o) => o.id === prefix) ?? dp?.options.find((o) => o.id.startsWith(prefix));
  if (!opt) throw new Error(`no option ${prefix}; legal: ${dp?.options.map((o) => o.id).join(", ")}`);
  engine.choose(opt.id);
}
function settlePlay(engine: VtesEngine, state: GameState): void {
  for (let i = 0; i < 24; i++) {
    if (!state.frames.some((f) => f.kind === "cardPlay")) return;
    const dp = engine.decision();
    if (!dp) return;
    engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
  }
}
const passive = (dp: DecisionPoint) =>
  dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id.startsWith("strike:hand")) ?? dp.options[0]!;

describe("Domain of Evernight [tem] — only COMBAT damage (LSJ 20020314 / PIB 20130319)", () => {
  function run(withDomain: boolean) {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 5, strength: 1, disciplines: { pre: "superior", tem: "basic" } });
    Object.assign(find(state, "M"), { blood: 5, strength: 1 });
    state.seats[0]!.hand.push({ id: "fear", name: "Catatonic Fear" }, { id: "de", name: "Domain of Evernight" });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    if (withDomain) {
      choosePrefix(engine, "play:Domain of Evernight:basic:V1:tem");
      settlePlay(engine, state);
    }
    runTrace(engine, [["Alice", "pass"], ["Bob", "block:M"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    // before range, range, before strikes: pass them all, then play Fear.
    for (let i = 0; i < 40; i++) {
      const dp = engine.decision()!;
      if (dp.options.some((o) => o.id.startsWith("play:Catatonic Fear:superior"))) break;
      engine.choose(passive(dp).id);
    }
    choosePrefix(engine, "play:Catatonic Fear:superior");
    settlePlay(engine, state);
    for (let i = 0; i < 40; i++) {
      const dp = engine.decision();
      if (!dp || !state.frames.some((f) => f.kind === "combat")) break;
      engine.choose(passive(dp).id);
    }
    return state;
  }

  it("LSJ 20020314 / PIB 20130319: Catatonic Fear's after-combat damage stays NON-aggravated though the tem rider is set", () => {
    const state = run(true);
    const hit = state.eventLog.filter((e) => e.type === "DamageInflicted" && e.minion === "M" && e.source === "V1");
    expect(hit).toHaveLength(1);
    expect(hit[0]).toMatchObject({ amount: 1, aggravated: false });
  });

  it("control: without Domain the same hit is likewise non-aggravated (fixture reaches Fear's damage)", () => {
    const state = run(false);
    const hit = state.eventLog.filter((e) => e.type === "DamageInflicted" && e.minion === "M" && e.source === "V1");
    expect(hit).toHaveLength(1);
    expect(hit[0]).toMatchObject({ amount: 1, aggravated: false });
  });
});

describe("Direct Intervention cancel group G00058 (LSJ 20061207 / 20061013 / 20030224)", () => {
  const TO_MODIFIER: Array<[string, string]> = [
    ["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ];
  function game() {
    const state = threeSeatGame();
    state.seats[0]!.hand.push({ id: "c1", name: "Conditioning" }, { id: "fd", name: "Foreshadowing Destruction" });
    state.seats[2]!.hand.push({ id: "di1", name: "Direct Intervention" });
    Object.assign(find(state, "V1"), { blood: 5, disciplines: { dom: "basic" } });
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  it("LSJ 20061207 / LSJ 20061013: in the as-played window only the cancel (and a pass) is offered to Carol", () => {
    const { engine } = game();
    runTrace(engine, [...TO_MODIFIER, ["Alice", "play:Conditioning:basic:V1:c1"], ["Alice", "pass"], ["Bob", "pass"]]);
    expect(engine.decision()!.seat).toBe("Carol");
    expect(ids(engine).sort()).toEqual(["pass", "play:Direct Intervention:-:di1"]);
  });

  it("LSJ 20030224: a canceled LIMITED bleed bonus does not use the limit — another limited modifier is offered", () => {
    const { state, engine } = game();
    runTrace(engine, [
      ...TO_MODIFIER,
      ["Alice", "play:Conditioning:basic:V1:c1"], ["Alice", "pass"], ["Bob", "pass"],
      ["Carol", "play:Direct Intervention"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    expect(state.eventLog.some((e) => e.type === "CardCanceled" && e.name === "Conditioning")).toBe(true);
    expect(ids(engine).some((i) => i.startsWith("play:Foreshadowing Destruction:basic:V1:fd"))).toBe(true);
  });

  it("control: an uncanceled Conditioning uses the limit — a second limited modifier is not offered", () => {
    const { engine } = game();
    runTrace(engine, [
      ...TO_MODIFIER,
      ["Alice", "play:Conditioning:basic:V1:c1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    expect(ids(engine).some((i) => i.startsWith("play:Foreshadowing Destruction"))).toBe(false);
  });
});

describe("Talbot's Chainsaw unlock damage is WEAPON damage (LSJ 20090304-1 / LSJ 20100514)", () => {
  function atUnlock(statics: Record<string, unknown>): VtesEngine {
    const state = threeSeatGame();
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("no turn frame");
    tf.phase = "unlock";
    tf.unlockDone = false;
    const v1 = find(state, "V1");
    Object.assign(v1, { blood: 8, capacity: 10, locked: false, inTorpor: false });
    v1.attached.push({
      card: { id: "cs", name: "Talbot's Chainsaw" }, locked: false, usedThisPhase: false, life: 1,
      statics: testRegistry["Talbot's Chainsaw"]!.permanentStatics ?? {}, tags: ["weapon"],
    });
    const v2 = { ...find(state, "V1"), id: "V2", name: "V2", attached: [] as MinionState["attached"], blood: 8, locked: false };
    v2.attached.push({ card: { id: "imm", name: "Immunity" }, locked: false, usedThisPhase: false, statics, tags: [] });
    state.seats[0]!.minions.push(v2 as MinionState);
    return new VtesEngine(state, testRegistry);
  }
  const PICK_V2 = "choice:Talbot's Chainsaw:cs:unlockPhaseDamage:V2";

  it("LSJ 20090304-1: a minion immune to WEAPON damage (Mictlantecuhtli) takes none", () => {
    const engine = atUnlock({ immuneWeapons: true });
    runTrace(engine, [["Alice", PICK_V2]]);
    expect(find(engine.state, "V2").blood).toBe(8);
  });

  it("control: with no weapon immunity the chosen minion takes the 3", () => {
    const engine = atUnlock({});
    runTrace(engine, [["Alice", PICK_V2]]);
    expect(find(engine.state, "V2").blood).toBe(5);
  });
});
