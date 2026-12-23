import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

// Community Justice (3.387): "+1 stealth action. Requires an Independent or Anarch vampire.
// Ⓓ Burn a vampire who has diablerized a vampire of the same clan as this acting vampire
// since your last turn." Group G00010 "Since your last turn" [LSJ 20020429]: between the end
// of your last turn and now; your last turn does not qualify, your current turn does.
// Condemn the Sins of the Father (3.396): "+1 stealth action. [qui] Ⓓ Choose a clan. Lock all
// younger vampires of the chosen clan. [QUI] As above, and each of those vampires burns 1
// blood." Directed at all Methuselahs controlling one of the chosen targets [RTR 20081119]
// [ANK 20180917].

const find = (s: GameState, id: string): MinionState => s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;
const ids = (e: VtesEngine) => e.decision()!.options.map((o) => o.id);
const plays = (e: VtesEngine, name: string) => ids(e).filter((x) => x.startsWith(`play:${name}:`));
function announced(state: GameState) {
  const ev = [...state.eventLog].reverse().find((x) => x.type === "ActionAnnounced");
  if (ev?.type !== "ActionAnnounced") throw new Error("no action");
  return ev;
}
function toAnnounce(e: VtesEngine, state: GameState): void {
  for (let i = 0; i < 40 && e.decision() && !state.eventLog.some((x) => x.type === "ActionAnnounced"); i++) {
    const o = ids(e);
    e.choose(o.find((x) => x === "pass") ?? o[0]!);
  }
}
function resolve(e: VtesEngine, state: GameState): void {
  for (let i = 0; i < 80 && e.decision(); i++) {
    if (state.eventLog.some((x) => x.type === "ActionAnnounced") && !state.frames.some((f) => f.kind === "action")) break;
    const o = ids(e);
    e.choose(o.find((x) => x === "pass") ?? o[0]!);
  }
}

describe("Community Justice (100387)", () => {
  const N = "Community Justice";
  function setup(sect: string | null = "anarch") {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { clan: "Brujah", sect, capacity: 5, blood: 5 });
    state.seats[1]!.minions = [
      makeMinion("B1", "Bob", { clan: "Gangrel", capacity: 4 }),
      makeMinion("B2", "Bob", { clan: "Gangrel", capacity: 4 }),
    ];
    state.seats[2]!.minions = [makeMinion("C1", "Carol", { clan: "Toreador", capacity: 4 })];
    state.seats[0]!.hand = [{ id: "cj", name: N }];
    state.seats[0]!.lastTurnEnded = 1;
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("no turn");
    tf.turnNumber = 4;
    return state;
  }
  const targetsOf = (e: VtesEngine) => plays(e, N).map((x) => x.split(":").find((p) => p.startsWith("target"))?.replace("target=", "") ?? x);

  it("requires an Independent or Anarch vampire: anarch and independent may play it, Camarilla and Sabbat may not (positive control: same fixture)", () => {
    for (const [sect, ok] of [["anarch", true], ["independent", true], ["camarilla", false], ["sabbat", false]] as const) {
      const state = setup(sect);
      find(state, "B1").diablerieClanTurns = { Brujah: 3 };
      expect(plays(new VtesEngine(state, testRegistry), N).length > 0, sect).toBe(ok);
    }
  });
  it("offers only a vampire who diablerized a vampire of the ACTING vampire's clan (Brujah); a Toreador victim does not count", () => {
    const state = setup();
    find(state, "B1").diablerieClanTurns = { Brujah: 3 };
    find(state, "B2").diablerieClanTurns = { Toreador: 3 };
    const e = new VtesEngine(state, testRegistry);
    const p = plays(e, N);
    expect(p.length).toBe(1);
    expect(p[0]).toContain("B1");
  });
  it("LSJ 20020429: your last turn does not qualify; another Methuselah's turn since, and the current turn, do", () => {
    const offered = (turn: number) => {
      const state = setup();
      find(state, "B1").diablerieClanTurns = { Brujah: turn };
      return plays(new VtesEngine(state, testRegistry), N).length > 0;
    };
    expect(offered(1)).toBe(false);
    expect(offered(2)).toBe(true);
    expect(offered(4)).toBe(true);
  });
  it("not playable when nobody has diablerized a Brujah since your last turn (negative space)", () => {
    expect(plays(new VtesEngine(setup(), testRegistry), N)).toEqual([]);
  });
  it("burns the chosen diablerist at resolution, directed at its controller, +1 stealth", () => {
    const state = setup();
    find(state, "B1").diablerieClanTurns = { Brujah: 3 };
    const e = new VtesEngine(state, testRegistry);
    e.choose(plays(e, N)[0]!);
    toAnnounce(e, state);
    const ev = announced(state);
    expect(ev).toMatchObject({ target: "Bob", directed: true });
    resolve(e, state);
    expect(state.seats[1]!.minions.some((m) => m.id === "B1")).toBe(false);
    expect(state.seats[1]!.minions.some((m) => m.id === "B2")).toBe(true); // positive control: others stay
  });
  it("the diablerist's own clan victim is stamped on diablerie (DiablerieCommitted carries the victim's clan)", () => {
    const state = threeSeatGame();
    const alice = state.seats[0]!;
    alice.minions[0]!.blood = 2;
    state.seats[1]!.minions.find((x) => x.id === "W")!.title = "prince";
    state.seats[1]!.minions.push(makeMinion("T", "Bob", { inTorpor: true, blood: 3, capacity: 3, clan: "Nosferatu" }));
    const engine = new VtesEngine(state, testRegistry);
    const pass: Array<[string, string]> = [];
    for (let i = 0; i < 3; i++) pass.push(["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]);
    runTrace(engine, [["Alice", "diablerize:V1:T"], ...pass.slice(0, 9)]);
    const ev = state.eventLog.find((x) => x.type === "DiablerieCommitted");
    expect(ev).toMatchObject({ victimClan: "Nosferatu" });
    const d = find(state, "V1");
    expect(d.diablerieClanTurns?.["Nosferatu"]).toBeDefined();
    expect(d.diablerieClanTurns?.["Brujah"]).toBeUndefined();
  });
});

describe("Condemn the Sins of the Father (100396)", () => {
  const N = "Condemn the Sins of the Father";
  function setup(disciplines: Record<string, string> = { qui: "basic" }) {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { clan: "Brujah", blood: 5, capacity: 5, disciplines });
    state.seats[0]!.minions.push(makeMinion("O1", "Alice", { clan: "Gangrel", capacity: 3, blood: 3 }));
    state.seats[1]!.minions = [
      makeMinion("B1", "Bob", { clan: "Gangrel", capacity: 4, blood: 3 }),
      makeMinion("B2", "Bob", { clan: "Gangrel", capacity: 5, blood: 3 }), // same age: not younger
      makeMinion("B3", "Bob", { clan: "Ventrue", capacity: 2, blood: 2, locked: true }),
    ];
    state.seats[2]!.minions = [makeMinion("C1", "Carol", { clan: "Gangrel", capacity: 6, blood: 3 }), makeMinion("C2", "Carol", { clan: "Toreador", capacity: 1, blood: 1 })];
    state.seats[0]!.hand = [{ id: "cs", name: N }];
    return state;
  }
  const KNOWN = ["Gangrel", "Ventrue", "Toreador", "Brujah"];
  const clanOf = (o: string) => o.split(":").find((p) => KNOWN.includes(p));

  it("[qui]: one option per clan with a younger vampire in play (Gangrel, Ventrue, Toreador); Brujah (no younger) is not offered", () => {
    const e = new VtesEngine(setup(), testRegistry);
    const o = plays(e, N);
    const clans = new Set(o.map(clanOf));
    expect(clans.has("Gangrel")).toBe(true);
    expect(clans.has("Ventrue")).toBe(true);
    expect(clans.has("Toreador")).toBe(true);
    expect(clans.has("Brujah")).toBe(false);
  });
  it("without [qui] only the plain +1 stealth mode is offered (no clan options)", () => {
    const e = new VtesEngine(setup({}), testRegistry);
    expect(plays(e, N).some((x) => clanOf(x) !== undefined)).toBe(false);
    expect(plays(e, N).length).toBeGreaterThan(0);
  });
  it("locks every YOUNGER vampire of the chosen clan (any Methuselah's, own included), not same age or older, not other clans", () => {
    const state = setup();
    const e = new VtesEngine(state, testRegistry);
    e.choose(plays(e, N).find((x) => clanOf(x) === "Gangrel")!);
    resolve(e, state);
    expect(find(state, "B1").locked).toBe(true);
    expect(find(state, "O1").locked).toBe(true); // own younger Gangrel
    expect(find(state, "B2").locked).toBe(false); // same capacity
    expect(find(state, "C1").locked).toBe(false); // older
    expect(find(state, "C2").locked).toBe(false); // other clan
    // [qui] basic: no blood burned
    expect(find(state, "B1").blood).toBe(3);
  });
  it("RTR 20081119 / ANK 20180917: directed at every OTHER Methuselah controlling a chosen-clan younger vampire (Bob), not the actor nor Carol", () => {
    const state = setup();
    const e = new VtesEngine(state, testRegistry);
    e.choose(plays(e, N).find((x) => clanOf(x) === "Gangrel")!);
    toAnnounce(e, state);
    const ev = announced(state) as unknown as { targetSeats?: string[]; target?: string; directed?: boolean };
    expect(ev.directed).toBe(true);
    // Gangrel younger than V1 (capacity 5): Alice's own O1 (excluded: own), Bob's B1. Carol's C1 is older.
    expect(ev.targetSeats).toEqual(["Bob"]);
  });
  it("[QUI]: each of those vampires also burns 1 blood (an already-locked one too)", () => {
    const state = setup({ qui: "superior" });
    const e = new VtesEngine(state, testRegistry);
    e.choose(plays(e, N).find((x) => clanOf(x) === "Ventrue" && x.includes("superior")) ??
      plays(e, N).find((x) => clanOf(x) === "Ventrue")!);
    resolve(e, state);
    expect(find(state, "B3").locked).toBe(true);
    expect(find(state, "B3").blood).toBe(1);
    expect(find(state, "B1").blood).toBe(3); // other clan untouched
  });
});
