import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (s: GameState, id: string): MinionState => {
  const m = s.seats.flatMap((x) => x.minions).find((x) => x.id === id);
  if (!m) throw new Error(id);
  return m;
};

// ---------------------------------------------------------------------------
// Fillip (100729): "A vampire may play only one Fillip each turn." (no rulings)
function fillipTwice() {
  const state = threeSeatGame();
  state.seats[1]!.hand.push({ id: "f1", name: "Fillip" }, { id: "f2", name: "Fillip" });
  state.seats[1]!.minions.push(makeMinion("Y", "Bob", { capacity: 2, locked: true }));
  state.seats[1]!.minions.push(makeMinion("Z", "Bob", { capacity: 2, locked: true }));
  find(state, "W").capacity = 8;
  find(state, "M").capacity = 8;
  // A second acting vampire, so the same turn has a SECOND action: within one
  // action the generic p. 10 gate (one copy of a card per minion per action)
  // already bars a repeat, so only a later action tells the turn limit apart.
  state.seats[0]!.minions.push(makeMinion("V2", "Alice", { capacity: 8 }));
  const engine = new VtesEngine(state, testRegistry);
  engine.choose("bleed:V1");
  const bobFillips = (): string[] => {
    for (let i = 0; i < 20; i++) {
      const dp = engine.decision();
      if (!dp) return [];
      const o = dp.options.map((x) => x.id);
      if (dp.seat === "Bob" && o.some((x) => x.startsWith("play:Fillip"))) {
        return o.filter((x) => x.startsWith("play:Fillip"));
      }
      engine.choose(o.includes("pass") ? "pass" : o[0]!);
    }
    return [];
  };
  return { engine, bobFillips };
}
describe("Fillip (100729) — one each turn per vampire", () => {
  it("positive control: both vampires may play a Fillip before any is played", () => {
    const { bobFillips } = fillipTwice();
    const o = bobFillips();
    expect(o.some((x) => x.startsWith("play:Fillip:basic:W:"))).toBe(true);
    expect(o.some((x) => x.startsWith("play:Fillip:basic:M:"))).toBe(true);
  });
  it("NEGATIVE: after W played one in this turn's first action, W may not play another in the SECOND action, but M may", () => {
    const { engine, bobFillips } = fillipTwice();
    const first = bobFillips().find((x) => x.startsWith("play:Fillip:basic:W:Y:"))!;
    engine.choose(first);
    // Run the first action out, until Alice can act again.
    for (let i = 0; i < 40; i++) {
      const dp = engine.decision()!;
      const o = dp.options.map((x) => x.id);
      if (dp.seat === "Alice" && o.includes("bleed:V2")) break;
      engine.choose(o.includes("pass") ? "pass" : o[0]!);
    }
    engine.choose("bleed:V2");
    const second = bobFillips();
    expect(second.length).toBeGreaterThan(0);
    expect(second.some((x) => x.startsWith("play:Fillip:basic:W:"))).toBe(false);
    expect(second.some((x) => x.startsWith("play:Fillip:basic:M:"))).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// FBI Special Affairs Division (100709), rulings PIB 20121028 and LSJ 20100527.
type Board = { state: GameState; engine: VtesEngine };
const idsOf = (b: Board) => b.engine.decision()?.options.map((o) => o.id) ?? [];
function passive(b: Board): void {
  const dp = b.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ??
    dp.options.find((x) => x.id === "strike:hand") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  b.engine.choose(o.id);
}
function take(b: Board, match: (o: string) => boolean, limit = 60): string {
  for (let i = 0; i < limit; i++) {
    const hit = idsOf(b).find(match);
    if (hit) { b.engine.choose(hit); return hit; }
    passive(b);
  }
  throw new Error(`never offered; now ${b.engine.decision()?.seat}: ${idsOf(b).join(" ")}`);
}
function settle(b: Board): void {
  for (let i = 0; i < 120 && b.state.frames.length > 1; i++) passive(b);
}
/** Alice (with FBI in play) bleeds with V1; Bob's ally blocks it. */
function fbiBoard(allyName: string, bobHand: string[]): Board {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  for (const s of state.seats) {
    s.pool = 20;
    s.library = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ id: `${s.id}f${n}`, name: "Sermon of Caine" }));
  }
  Object.assign(find(state, "V1"), { capacity: 8, blood: 6, disciplines: {} });
  Object.assign(find(state, "W"), { capacity: 8, blood: 6, locked: true, disciplines: {} });
  state.seats[1]!.hand = bobHand.map((name, i) => ({ id: `b${i}`, name }));
  state.seats[1]!.library.push({ id: "ally", name: allyName });
  state.seats[0]!.permanents.push({
    card: { id: "fbi", name: "FBI Special Affairs Division" }, locked: false, usedThisPhase: false,
    statics: testRegistry["FBI Special Affairs Division"]!.permanentStatics ?? {},
    tags: testRegistry["FBI Special Affairs Division"]!.permanentTags ?? [], counters: 0,
  } as never);
  const engine = new VtesEngine(state, testRegistry);
  engine.putAllyFromZone({ seat: "Bob", cardId: "ally", zone: "library" });
  Object.assign(find(state, "ally"), { blood: 1, locked: false });
  const b = { state, engine: new VtesEngine(state, testRegistry) };
  take(b, (o) => o === "bleed:V1");
  take(b, (o) => o === "block:ally");
  return b;
}
const fbiCounters = (b: Board) => b.state.seats[0]!.permanents.find((p) => p.card.id === "fbi")?.counters ?? 0;
const envDamageToV1 = (b: Board) =>
  b.state.eventLog.filter((e) => e.type === "DamageInflicted" && e.minion === "V1" && e.source === null).length;

describe("FBI Special Affairs Division (100709) — rulings", () => {
  it("PIB 20121028: does not trigger if the ally is saved by Left for Dead", () => {
    const b = fbiBoard("War Ghoul", ["Left for Dead"]);
    take(b, (o) => o.startsWith("play:Left for Dead:"));
    settle(b);
    const ally = find(b.state, "ally");
    expect(ally.attached.some((p) => p.card.name === "Left for Dead")).toBe(true); // saved, still in play
    expect(fbiCounters(b)).toBe(0);
    expect(envDamageToV1(b)).toBe(0);
  });
  it("PIB 20121028 positive control: the same combat without Left for Dead burns the ally and counts", () => {
    const b = fbiBoard("War Ghoul", []);
    settle(b);
    expect(b.state.seats.flatMap((s) => s.minions).some((m) => m.id === "ally")).toBe(false);
    expect(fbiCounters(b)).toBe(1);
    expect(envDamageToV1(b)).toBe(1);
  });
  it("LSJ 20100527: does trigger if the ally burns by himself at the end of combat (Escaped Mental Patient)", () => {
    const b = fbiBoard("Escaped Mental Patient", []);
    const strike = take(b, (o) => o.startsWith("ability:Escaped Mental Patient") && o.includes("strike"));
    expect(strike).toBeDefined();
    settle(b);
    expect(b.state.seats.flatMap((s) => s.minions).some((m) => m.id === "ally")).toBe(false);
    expect(fbiCounters(b)).toBe(1);
    expect(envDamageToV1(b)).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// Festivo dello Estinto (100723), LSJ 20050720-2: "A hunt is not successful if
// no blood is gained, even if the hunt action is still successful" — so the
// fill-to-capacity (paid only for a SUCCESSFUL hunt) does not happen when
// Masquerade Endangered strips the blood.
describe("Festivo dello Estinto (100723) — LSJ 20050720-2", () => {
  const HUNT_TO_C: Array<[string, string]> = [
    ["Alice", "hunt:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ];
  const run = (masquerade: boolean) => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { sect: "sabbat", blood: 2, capacity: 6 });
    state.seats[0]!.permanents.push({
      card: { id: "fe", name: "Festivo dello Estinto" }, locked: false, usedThisPhase: false, tags: [],
      statics: {}, aura: { scope: "global", sect: "sabbat", huntStealth: -1, huntFill: true },
    } as never);
    if (masquerade) state.seats[1]!.hand.push({ id: "me", name: "Masquerade Endangered" });
    const engine = new VtesEngine(state, testRegistry);
    const trace = (steps: Array<[string, string]>) => {
      for (const [seat, id] of steps) {
        const dp = engine.decision()!;
        expect(dp.seat).toBe(seat);
        engine.choose(id);
      }
    };
    trace(HUNT_TO_C);
    if (masquerade) {
      trace([["Alice", "pass"], ["Bob", "play:Masquerade Endangered:-:V1:me"]]);
    }
    for (let i = 0; i < 30 && engine.decision() && state.frames.some((f) => f.kind === "action"); i++) {
      engine.choose("pass");
    }
    return find(state, "V1").blood;
  };
  it("positive control: an unhindered Sabbat hunt fills to capacity", () => {
    expect(run(false)).toBe(6);
  });
  it("LSJ 20050720-2: a hunt stripped of its blood by Masquerade Endangered gains nothing and is not filled", () => {
    expect(run(true)).toBe(2);
  });
});
