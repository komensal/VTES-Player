/**
 * Wave 245 — priority political actions: Parity Shift, Camarilla's Iron Fist
 * and Expulsion. Official text from data/vtes-raw.json; direct and group
 * rulings from rules:lookup and their cited official threads.
 *
 * ANK 20221021 (8049.101353): not applicable — the official ruling is about
 * Patagia: Flaps Allowing Limited Flight ("Can only be used when the vampire
 * it's on is in combat himself"), not Parity Shift. The raw Parity Shift
 * entry and rules:lookup contain no such combat requirement; tasks.md's
 * 8049.101353 line misattributes the Patagia ruling.
 */
import { describe, expect, it } from "vitest";
import type { DecisionPoint, GameState, LegalOption, MinionState, SeatId } from "../../src/engine/index.ts";
import { canAct, VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };

function find(state: GameState, id: string): MinionState {
  const minion = state.seats.flatMap((seat) => seat.minions).find((m) => m.id === id);
  if (!minion) throw new Error(`no minion ${id}`);
  return minion;
}
function seatOf(state: GameState, id: SeatId): GameState["seats"][number] {
  const seat = state.seats.find((s) => s.id === id);
  if (!seat) throw new Error(`no seat ${id}`);
  return seat;
}
function ids(engine: VtesEngine): string[] {
  return engine.decision()?.options.map((option) => option.id) ?? [];
}
function cheapest(dp: DecisionPoint): LegalOption {
  const choice = dp.options.find((option) => option.id === "pass") ??
    dp.options.find((option) => option.id === "end") ??
    dp.options[0];
  if (!choice) throw new Error(`no option in ${dp.window}`);
  return choice;
}
function until(
  engine: VtesEngine,
  stop: (dp: DecisionPoint) => boolean,
  limit = 500,
): DecisionPoint {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) break;
    if (stop(dp)) return dp;
    engine.choose(cheapest(dp).id);
  }
  throw new Error(`condition not reached; options: ${ids(engine).join(", ")}`);
}
function reach(engine: VtesEngine, prefix: string): LegalOption {
  let found: LegalOption | undefined;
  until(engine, (dp) => {
    found = dp.options.find((option) => option.id.startsWith(prefix));
    return found !== undefined;
  });
  return found!;
}
function politicalGame(name: string, setup: (state: GameState) => void = () => {}): T {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { title: "prince", sect: "camarilla", blood: 5 });
  seatOf(state, "Alice").hand.push({ id: "x", name });
  setup(state);
  return { state, engine: new VtesEngine(state, testRegistry) };
}
function toTerms(engine: VtesEngine, name: string): DecisionPoint {
  engine.choose(reach(engine, `play:${name}`).id);
  return until(engine, (dp) => dp.options.some((option) => option.kind === "chooseTerms"));
}
function passWithCaller(engine: VtesEngine, state: GameState, terms: string): DecisionPoint {
  engine.choose(terms);
  engine.choose(reach(engine, "vote:caller:for").id);
  return until(engine, () => state.eventLog.some((event) => event.type === "ReferendumResolved"));
}
function failWithoutVotes(engine: VtesEngine, state: GameState, terms: string): DecisionPoint {
  engine.choose(terms);
  return until(engine, () => state.eventLog.some((event) => event.type === "ReferendumResolved"));
}
function allocation(option: LegalOption): Array<[string, number]> {
  if (!("params" in option)) throw new Error("option has no allocation");
  return (option.params["alloc"] ?? "").split(",").filter(Boolean).map((part) => {
    const [seat, amount] = part.split("=");
    return [seat!, Number(amount)];
  });
}

// ANK 20221021: see the file-header not-applicable note for task 8049.101353.
describe("Parity Shift (101353)", () => {
  it("printed text: only a prince or justicar may call it", () => {
    const { state, engine } = politicalGame("Parity Shift", (s) => { seatOf(s, "Bob").pool = 14; });
    const offered = () => ids(engine).some((id) => id.startsWith("play:Parity Shift"));
    find(state, "V1").title = null;
    expect(offered()).toBe(false);
    find(state, "V1").title = "primogen";
    expect(offered()).toBe(false);
    find(state, "V1").title = "justicar";
    expect(offered()).toBe(true);
    find(state, "V1").title = "prince";
    expect(offered()).toBe(true);
  });

  it("LSJ 20100129 / ANK 20191228: no richer Methuselah means no legal terms and no play", () => {
    const { state, engine } = politicalGame("Parity Shift", (s) => {
      seatOf(s, "Alice").pool = 10;
      seatOf(s, "Bob").pool = 10;
      seatOf(s, "Carol").pool = 3;
    });
    const offered = () => ids(engine).some((id) => id.startsWith("play:Parity Shift"));
    expect(offered()).toBe(false);
    seatOf(state, "Bob").pool = 11;
    expect(offered()).toBe(true);
  });

  it("printed text: moves exactly 3 pool, split among one or more seats other than the source", () => {
    const { state, engine } = politicalGame("Parity Shift", (s) => { seatOf(s, "Bob").pool = 14; });
    const dp = toTerms(engine, "Parity Shift");
    const terms = dp.options.filter((option) => option.kind === "chooseTerms");
    expect(terms.length).toBeGreaterThan(0);
    for (const option of terms) {
      const parts = allocation(option);
      expect(parts.reduce((sum, [, amount]) => sum + amount, 0)).toBe(3);
      expect(parts.length).toBeGreaterThanOrEqual(1);
      expect(parts.every(([seat]) => seat !== option.params["victim"])).toBe(true);
      expect(option.params["victim"]).toBe("Bob");
    }
    expect(ids(engine)).toContain("terms:Bob:Alice=1,Carol=2");
    expect(ids(engine)).not.toContain("terms:Bob:Bob=3");
    expect(ids(engine)).not.toContain("terms:Carol:Alice=3");
    passWithCaller(engine, state, "terms:Bob:Alice=1,Carol=2");
    expect(seatOf(state, "Bob").pool).toBe(11);
    expect(seatOf(state, "Alice").pool).toBe(11);
    expect(seatOf(state, "Carol").pool).toBe(12);
  });

  it("printed text: a failed referendum moves no pool", () => {
    const { state, engine } = politicalGame("Parity Shift", (s) => { seatOf(s, "Bob").pool = 14; });
    toTerms(engine, "Parity Shift");
    failWithoutVotes(engine, state, "terms:Bob:Alice=3");
    expect(state.seats.map((seat) => seat.pool)).toEqual([10, 14, 10]);
  });

  it("LSJ 20041004 (8048.101353): pool changes after terms do not change the outcome", () => {
    const { state, engine } = politicalGame("Parity Shift", (s) => { seatOf(s, "Bob").pool = 14; });
    toTerms(engine, "Parity Shift");
    engine.choose("terms:Bob:Alice=2,Carol=1");
    // Bob is no longer richer than Alice, but the chosen terms are fixed.
    seatOf(state, "Alice").pool = 20;
    engine.choose(reach(engine, "vote:caller:for").id);
    until(engine, () => state.eventLog.some((event) => event.type === "ReferendumResolved"));
    expect(state.seats.map((seat) => seat.pool)).toEqual([22, 11, 11]);
  });

  it("LSJ 20010606 (8047.101353): burns only the remaining pool and offers every bounded redistribution", () => {
    const { state, engine } = politicalGame("Parity Shift", (s) => { seatOf(s, "Bob").pool = 14; });
    toTerms(engine, "Parity Shift");
    engine.choose("terms:Bob:Alice=1,Carol=2");
    seatOf(state, "Bob").pool = 2;
    engine.choose(reach(engine, "vote:caller:for").id);
    const dp = until(engine, () => state.eventLog.some((event) => event.type === "ReferendumResolved"));
    expect(dp.window).toBe("choice");
    expect(dp.seat).toBe("Alice");
    expect(seatOf(state, "Bob").pool).toBe(0);
    expect(state.eventLog.some((event) =>
      event.type === "PoolBurned" && event.seat === "Bob" && event.amount === 3)).toBe(false);
    expect(state.eventLog.some((event) =>
      event.type === "PoolBurned" && event.seat === "Bob" && event.amount === 2)).toBe(true);
    expect(ids(engine)).toEqual([
      "choice:Parity Shift:x:shortfall:Carol=2",
      "choice:Parity Shift:x:shortfall:Alice=1,Carol=1",
    ]);
    // Carol cannot receive her original two plus Alice's one, and Alice
    // cannot receive more than the one originally assigned to her.
    expect(ids(engine)).not.toContain("choice:Parity Shift:x:shortfall:Alice=2");
    expect(ids(engine)).not.toContain("choice:Parity Shift:x:shortfall:Alice=1,Carol=2");
    engine.choose("choice:Parity Shift:x:shortfall:Alice=1,Carol=1");
    // Alice's further six pool are the normal oust payout after Bob has no
    // rescuer, not part of Parity Shift's redistribution.
    expect(state.eventLog.some((event) =>
      event.type === "PoolGained" && event.seat === "Alice" && event.amount === 1)).toBe(true);
    expect(state.seats.map((seat) => seat.pool)).toEqual([17, 0, 11]);
  });

  it("LSJ 20100527 (8046.101353): the awarded pool can fund a Life Boon that saves the source", () => {
    const { state, engine } = politicalGame("Parity Shift", (s) => {
      seatOf(s, "Alice").pool = 1;
      seatOf(s, "Bob").pool = 3;
      seatOf(s, "Carol").pool = 1;
      seatOf(s, "Carol").hand.push({ id: "lb", name: "Life Boon" });
    });
    toTerms(engine, "Parity Shift");
    passWithCaller(engine, state, "terms:Bob:Carol=3");
    expect(seatOf(state, "Bob").pool).toBe(0);
    expect(seatOf(state, "Carol").pool).toBe(4);
    // Carol had only one pool before the award and could not give one without
    // ousting herself. The three just awarded make the rescue legal.
    engine.choose(reach(engine, "play:Life Boon:-:Bob:lb").id);
    engine.choose(reach(engine, "choice:Life Boon:lb:amount:").id);
    expect(seatOf(state, "Bob").pool).toBe(1);
    expect(seatOf(state, "Carol").pool).toBe(3);
    expect(seatOf(state, "Bob").ousted).toBe(false);
    const award = state.eventLog.findIndex((event) =>
      event.type === "PoolGained" && event.seat === "Carol" && event.amount === 3);
    const boon = state.eventLog.findIndex((event) => event.type === "CardPlayed" && event.name === "Life Boon");
    expect(award).toBeGreaterThanOrEqual(0);
    expect(boon).toBeGreaterThan(award);
  });
});

describe("Camarilla's Iron Fist (102270)", () => {
  function fistGame(setup: (state: GameState) => void = () => {}): T {
    return politicalGame("Camarilla's Iron Fist", setup);
  }

  it("printed text: requires the acting vampire to be titled Camarilla", () => {
    const { state, engine } = fistGame();
    const offered = () => ids(engine).some((id) => id.startsWith("play:Camarilla's Iron Fist"));
    expect(offered()).toBe(true);
    find(state, "V1").sect = "independent";
    expect(offered()).toBe(false);
    find(state, "V1").sect = "camarilla";
    find(state, "V1").title = null;
    expect(offered()).toBe(false);
  });

  it("ANK 20241106 / LSJ 20000622: five points need two non-beneficiaries and cannot all hit one", () => {
    const { state, engine } = fistGame();
    const dp = toTerms(engine, "Camarilla's Iron Fist");
    const terms = dp.options.filter((option) => option.kind === "chooseTerms");
    expect(terms.length).toBeGreaterThan(0);
    for (const option of terms) {
      const parts = allocation(option);
      expect(parts.reduce((sum, [, amount]) => sum + amount, 0)).toBe(5);
      expect(parts.length).toBeGreaterThanOrEqual(2);
      expect(parts.every(([seat]) => seat !== option.params["chosen"])).toBe(true);
      expect(parts.every(([, amount]) => amount < 5)).toBe(true);
    }
    expect(ids(engine)).toContain("terms:Carol:Alice=2,Bob=3");
    expect(ids(engine)).not.toContain("terms:Carol:Carol=1,Alice=4");
    expect(ids(engine)).not.toContain("terms:Carol:Alice=5");
  });

  it("LSJ 20100129 / ANK 20191228 / ANK 20241106 (8662.102270): one opponent left makes it unplayable", () => {
    const { state, engine } = fistGame((s) => { seatOf(s, "Carol").ousted = true; });
    const offered = () => ids(engine).some((id) => id.startsWith("play:Camarilla's Iron Fist"));
    expect(offered()).toBe(false);
    seatOf(state, "Carol").ousted = false;
    expect(offered()).toBe(true);
  });

  it("printed text: a failed referendum burns no allocated pool and grants no beneficiary pool", () => {
    const { state, engine } = fistGame();
    toTerms(engine, "Camarilla's Iron Fist");
    failWithoutVotes(engine, state, "terms:Carol:Alice=2,Bob=3");
    expect(state.seats.map((seat) => seat.pool)).toEqual([10, 10, 10]);
    expect(find(state, "V1").blood).toBe(4); // only the card's one-blood cost
  });

  it("LSJ 20020819 / LSJ 20000309: over-allocation and simultaneous ousts use actual pool and survivor payouts", () => {
    const { state, engine } = fistGame((s) => {
      seatOf(s, "Bob").pool = 2;
      seatOf(s, "Carol").pool = 1;
      s.seats.push({
        ...structuredClone(seatOf(s, "Carol")),
        id: "Dave",
        pool: 10,
        minions: [makeMinion("D", "Dave")],
      });
    });
    toTerms(engine, "Camarilla's Iron Fist");
    passWithCaller(engine, state, "terms:Dave:Bob=2,Carol=3");
    until(engine, () => seatOf(state, "Bob").ousted && seatOf(state, "Carol").ousted &&
      !state.frames.some((frame) => frame.kind === "oust"));
    expect(state.eventLog.some((event) =>
      event.type === "PoolBurned" && event.seat === "Carol" && event.amount === 3)).toBe(true);
    expect(seatOf(state, "Bob")).toMatchObject({ ousted: true, victoryPoints: 1, pool: 0 });
    expect(seatOf(state, "Carol")).toMatchObject({ ousted: true, victoryPoints: 0, pool: -2 });
    expect(seatOf(state, "Alice")).toMatchObject({ ousted: false, victoryPoints: 1, pool: 16 });
    expect(seatOf(state, "Dave")).toMatchObject({ ousted: false, victoryPoints: 0, pool: 11 });
  });
});

describe("Expulsion (102276)", () => {
  function expulsionGame(setup: (state: GameState) => void = () => {}): T {
    return politicalGame("Expulsion", setup);
  }

  it("printed text: exactly a primogen or prince satisfies the acting vampire requirement", () => {
    const { state, engine } = expulsionGame();
    const offered = () => ids(engine).some((id) => id.startsWith("play:Expulsion"));
    find(state, "V1").title = "justicar";
    expect(offered()).toBe(false);
    find(state, "V1").title = "primogen";
    expect(offered()).toBe(true);
    find(state, "V1").title = "prince";
    expect(offered()).toBe(true);
  });

  it("printed text: terms allow zero, one or two minions, never three; failure expels nobody", () => {
    const { state, engine } = expulsionGame();
    toTerms(engine, "Expulsion");
    expect(ids(engine)).toContain("terms:none");
    expect(ids(engine)).toContain("terms:W");
    expect(ids(engine)).toContain("terms:W,M");
    expect(ids(engine)).not.toContain("terms:V1,W,M");
    failWithoutVotes(engine, state, "terms:W,M");
    expect(find(state, "W").expelledThisTurn).not.toBe(true);
    expect(find(state, "M").expelledThisTurn).not.toBe(true);
    expect(state.eventLog.some((event) => event.type === "MinionExpelled")).toBe(false);
  });

  it("printed text: a passed referendum can expel two minions without locking them or barring actions", () => {
    const { state, engine } = expulsionGame();
    toTerms(engine, "Expulsion");
    passWithCaller(engine, state, "terms:W,M");
    expect(find(state, "W").expelledThisTurn).toBe(true);
    expect(find(state, "M").expelledThisTurn).toBe(true);
    expect(find(state, "N").expelledThisTurn).not.toBe(true);
    expect(find(state, "W").locked).toBe(false);
    expect(canAct(find(state, "W"))).toBe(true);
    expect(state.eventLog.filter((event) => event.type === "MinionExpelled")).toHaveLength(2);
  });

  it("printed text: expelled minions cannot block or play reactions, while an unchosen minion can", () => {
    const { state, engine } = expulsionGame((s) => {
      seatOf(s, "Alice").minions.push(makeMinion("V2", "Alice"));
      find(s, "M").disciplines = { dom: "basic" };
      seatOf(s, "Bob").hand.push({ id: "d2", name: "Deflection" });
    });
    toTerms(engine, "Expulsion");
    passWithCaller(engine, state, "terms:W");
    engine.choose("bleed:V2");
    const block = until(engine, (dp) => dp.seat === "Bob" && dp.options.some((option) => option.id.startsWith("block:")));
    expect(block.options.some((option) => option.id === "block:W")).toBe(false);
    expect(block.options.some((option) => option.id === "block:M")).toBe(true);
    const reaction = until(engine, (dp) => dp.seat === "Bob" && dp.options.some((option) =>
      option.kind === "playCard" && option.name === "Deflection"));
    expect(reaction.options.some((option) => option.kind === "playCard" && option.name === "Deflection" && option.minion === "W")).toBe(false);
    expect(reaction.options.some((option) => option.kind === "playCard" && option.name === "Deflection" && option.minion === "M")).toBe(true);
  });

  it("printed text: an expelled vampire casts no votes, but its controller's other vampires and ballots remain legal", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { title: "prince", blood: 5 });
    Object.assign(find(state, "W"), { title: "prince", expelledThisTurn: true });
    find(state, "M").title = "primogen";
    seatOf(state, "Alice").hand.push({ id: "krc", name: "Kine Resources Contested" });
    seatOf(state, "Bob").hand.push({ id: "ballot", name: "Conservative Agitation" });
    const engine = new VtesEngine(state, testRegistry);
    toTerms(engine, "Kine Resources Contested");
    engine.choose("terms:Alice=1,Bob=3");
    engine.choose(reach(engine, "vote:caller:for").id);
    const polling = until(engine, (dp) => dp.seat === "Bob" && dp.window === "referendum.polling");
    expect(polling.options.some((option) => option.id.startsWith("vote:W:"))).toBe(false);
    expect(polling.options.some((option) => option.id.startsWith("vote:M:"))).toBe(true);
    expect(polling.options.some((option) => option.kind === "castVote" && option.id.includes("ballot"))).toBe(true);
  });

  it("printed text: the prohibition expires when this turn ends", () => {
    const state = threeSeatGame();
    find(state, "W").expelledThisTurn = true;
    const engine = new VtesEngine(state, testRegistry);
    until(engine, () => {
      const frame = state.frames[0];
      return frame?.kind === "turn" && frame.seat === "Bob" && frame.phase === "minion";
    });
    expect(find(state, "W").expelledThisTurn).not.toBe(true);
  });
});
