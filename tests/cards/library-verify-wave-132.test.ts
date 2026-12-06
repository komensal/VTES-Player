/**
 * Sniper Rifle (101816) — the seven rulings (wave 132).
 * "If the bearer blocks, they can, before range is determined, set the
 * range for the first round of the resulting combat to long, and their
 * initial strike that round must be with this weapon."
 */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
const ids = (t: T) => t.engine.decision()?.options.map((o) => o.id) ?? [];
const cf = (t: T): CombatFrame | undefined => {
  const f = t.state.frames.find((x) => x.kind === "combat");
  return f?.kind === "combat" ? f : undefined;
};
function passive(t: T) {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ??
    dp.options.find((x) => x.id === "strike:hand") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, o.id]]);
}
function equip(state: GameState, minion: string, id: string, name: string): PermanentInPlay {
  const h = testRegistry[name];
  const p: PermanentInPlay = {
    card: { id, name }, locked: false, usedThisPhase: false,
    statics: h?.permanentStatics ?? {}, tags: h?.permanentTags ?? [],
  };
  find(state, minion).attached.push(p);
  return p;
}
/** V1 (Alice) bleeds and W (Bob) blocks; the combat is live. */
function fight(alice: string[], bob: string[], setup: (s: GameState) => void = () => {}): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  state.seats[0]!.hand = alice.map((name, i) => ({ id: `a${i}`, name }));
  state.seats[1]!.hand = bob.map((name, i) => ({ id: `b${i}`, name }));
  for (const s of state.seats) s.library = [{ id: `${s.id}f`, name: "Sermon of Caine" }];
  const d = { qui: "superior", obf: "basic" } as const;
  Object.assign(find(state, "V1"), { capacity: 8, blood: 6, disciplines: { ...d } });
  Object.assign(find(state, "W"), { capacity: 8, blood: 6, locked: false, disciplines: { ...d } });
  setup(state);
  const t = { state, engine: new VtesEngine(state, testRegistry) };
  runTrace(t.engine, [["Alice", "bleed:V1"]]);
  for (let i = 0; i < 30 && !ids(t).includes("block:W"); i++) passive(t);
  runTrace(t.engine, [["Bob", "block:W"]]);
  for (let i = 0; i < 30 && !cf(t); i++) passive(t);
  if (!cf(t)) throw new Error("combat never began");
  return t;
}
/** Passes until an option with `prefix` is on the table (any seat). */
function walkTo(t: T, prefix: string, limit = 60): boolean {
  for (let i = 0; i < limit && t.state.frames.length > 1; i++) {
    if (ids(t).some((o) => o.startsWith(prefix))) return true;
    passive(t);
  }
  return false;
}
function take(t: T, seat: string, match: string) {
  for (let i = 0; i < 80; i++) {
    const hit = t.engine.decision()!.seat === seat ? ids(t).find((o) => o.startsWith(match)) : undefined;
    if (hit) { runTrace(t.engine, [[seat, hit]]); return; }
    passive(t);
  }
  throw new Error(`never offered ${match}: ${ids(t).join(" ")}`);
}
const SNIPE = "ability:Sniper Rifle:sr:snipe";
const STRIKE = "ability:Sniper Rifle:sr:strike";

describe("Sniper Rifle — rulings", () => {
  it("RTR 20020501: the bearer is not committed if he does not use the snipe", () => {
    const t = fight([], [], (s) => equip(s, "W", "sr", "Sniper Rifle"));
    expect(walkTo(t, SNIPE)).toBe(true); // control: it WAS on offer
    expect(cf(t)!.committedStrike.opposing).toBeNull();
    // Declined: the combat stays at close range, so the rifle's own
    // strike (long range only) is not offered and the hand strike is.
    let sawHand = false;
    for (let i = 0; i < 60 && cf(t); i++) {
      const dp = t.engine.decision()!;
      if (dp.seat === "Bob" && ids(t).includes("strike:hand")) { sawHand = true; break; }
      passive(t);
    }
    expect(sawHand).toBe(true);
    expect(ids(t)).not.toContain(STRIKE);
    expect(cf(t)!.range).toBe("close");
    expect(cf(t)!.committedStrike.opposing).toBeNull();
  });

  it("taking the snipe commits the strike: the hand strike is barred, the rifle's is offered", () => {
    const t = fight([], [], (s) => equip(s, "W", "sr", "Sniper Rifle"));
    take(t, "Bob", SNIPE);
    expect(cf(t)!.range).toBe("long");
    expect(cf(t)!.committedStrike.opposing).toBe("sr");
    let menu: string[] = [];
    for (let i = 0; i < 60 && cf(t); i++) {
      if (t.engine.decision()!.seat === "Bob" && ids(t).some((o) => o.startsWith("strike:") || o === STRIKE)) { menu = ids(t); break; }
      passive(t);
    }
    expect(menu).toContain(STRIKE);
    expect(menu).not.toContain("strike:hand");
  });

  it("RTR 19970630 / ANK 20180720: once set, the range cannot be set again — the snipe is not offered twice", () => {
    const t = fight([], [], (s) => equip(s, "W", "sr", "Sniper Rifle"));
    take(t, "Bob", SNIPE);
    // Determine Range is skipped; the snipe does not come back this round.
    let again = false;
    for (let i = 0; i < 20 && cf(t) && cf(t)!.round === 1; i++) {
      if (ids(t).includes(SNIPE)) again = true;
      passive(t);
    }
    expect(again).toBe(false);
  });

  it("NEGATIVE: only in the FIRST round — a second round offers no snipe", () => {
    const t = fight([], [], (s) => equip(s, "W", "sr", "Sniper Rifle"));
    cf(t)!.round = 2;
    expect(walkTo(t, SNIPE, 20)).toBe(false);
  });

  it("LSJ 20010814 / ANK 20200115: a combat that is not a block (Psyche! / a substituted defender) offers no snipe", () => {
    const t = fight([], [], (s) => equip(s, "W", "sr", "Sniper Rifle"));
    cf(t)!.fromBlock = false;
    expect(walkTo(t, SNIPE, 20)).toBe(false);
  });

  it("LSJ 20021028: a rifle put on AFTER the block (Disguised Weapon) cannot snipe", () => {
    const t = fight([], ["Disguised Weapon", "Sniper Rifle"]);
    take(t, "Bob", "play:Disguised Weapon");
    // Complete the play (it may ask which weapon / pay).
    let owned = false;
    for (let i = 0; i < 30 && cf(t) && !owned; i++) {
      owned = find(t.state, "W").attached.some((p) => p.card.name === "Sniper Rifle");
      if (!owned) passive(t);
    }
    expect(owned).toBe(true); // control: the rifle IS on W now
    expect(cf(t)!.equippedAtBlock).not.toContain(find(t.state, "W").attached.find((p) => p.card.name === "Sniper Rifle")!.card.id);
    const seen: string[] = [];
    for (let i = 0; i < 40 && cf(t) && cf(t)!.round === 1; i++) {
      seen.push(...ids(t));
      passive(t);
    }
    expect(seen.some((o) => o.startsWith("ability:Sniper Rifle") && o.endsWith(":snipe"))).toBe(false);
  });

  it("control for the above: equipped before the block, the snipe IS recorded and offered", () => {
    const t = fight([], [], (s) => equip(s, "W", "sr", "Sniper Rifle"));
    expect(cf(t)!.equippedAtBlock).toContain("sr");
    expect(walkTo(t, SNIPE)).toBe(true);
  });

  it("LSJ 20071017: after the snipe, a foe's Dam the Heart's River lets the bearer decline the strike", () => {
    const t = fight(["Dam the Heart's River"], [], (s) => equip(s, "W", "sr", "Sniper Rifle"));
    take(t, "Bob", SNIPE);
    take(t, "Alice", "play:Dam the Heart's River:superior");
    // The committed weapon strike is optional now: decline is on the menu.
    let menu: string[] = [];
    for (let i = 0; i < 60 && cf(t); i++) {
      if (t.engine.decision()!.seat === "Bob" && ids(t).includes("strike:decline")) { menu = ids(t); break; }
      passive(t);
    }
    expect(menu).toContain("strike:decline");
    runTrace(t.engine, [["Bob", "strike:decline"]]);
    expect(find(t.state, "W").blood).toBe(6); // no tax, no damage taken from a strike never made
  });

  it("PIB 20120214: a range already set by Neutral Guard has priority — no snipe", () => {
    // Neutral Guard's long range is a skip-range-this-round effect, the
    // same latch the rifle's gate reads.
    const t = fight([], [], (s) => equip(s, "W", "sr", "Sniper Rifle"));
    cf(t)!.skipRangeNextRound = true;
    cf(t)!.range = "long";
    expect(walkTo(t, SNIPE, 20)).toBe(false);
  });
});
