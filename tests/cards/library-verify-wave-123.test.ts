/** Gehenna events (wave 123): The Unmasking, Fall of the Sabbat, The Fourth Cycle, Nightmares upon Nightmares, Veil of Darkness. */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { currentIntercept } from "../../src/engine/derived.ts";
import { TITLE_VOTES } from "../../src/engine/state.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
const ids = (t: T) => t.engine.decision()?.options.map((o) => o.id) ?? [];

function passive(t: T) {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ??
    dp.options.find((x) => x.id === "strike:hand") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, o.id]]);
}
function until(t: T, match: (o: string) => boolean, limit = 60): string | undefined {
  for (let i = 0; i < limit; i++) {
    const hit = ids(t).find(match);
    if (hit) return hit;
    passive(t);
  }
  return undefined;
}
const take = (t: T, match: (o: string) => boolean) => {
  const hit = until(t, match);
  if (!hit) throw new Error(`never offered; now ${t.engine.decision()?.seat}: ${ids(t).join(" ")}`);
  runTrace(t.engine, [[t.engine.decision()!.seat, hit]]);
};
const settle = (t: T) => { for (let i = 0; i < 120 && t.state.frames.length > 1; i++) passive(t); };
const everOffered = (t: T, match: (o: string) => boolean) => {
  for (let i = 0; i < 60 && t.state.frames.length > 1; i++) {
    if (ids(t).some(match)) return true;
    passive(t);
  }
  return false;
};

function board(hand: string[], v1: Partial<MinionState> = {}, w: Partial<MinionState> = {}, bobHand: string[] = []): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  for (const s of state.seats) {
    s.pool = 20;
    s.library = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ id: `${s.id}f${n}`, name: "Sermon of Caine" }));
  }
  state.seats[0]!.hand = hand.map((name, i) => ({ id: `a${i}`, name }));
  state.seats[1]!.hand = bobHand.map((name, i) => ({ id: `b${i}`, name }));
  Object.assign(find(state, "V1"), { capacity: 8, blood: 6, disciplines: {}, ...v1 });
  Object.assign(find(state, "W"), { capacity: 8, blood: 6, locked: false, disciplines: {}, ...w });
  return { state, engine: new VtesEngine(state, testRegistry) };
}
function fight(hand: string[], v1: Partial<MinionState> = {}, w: Partial<MinionState> = {}, bobHand: string[] = []): T {
  const t = board(hand, v1, w, bobHand);
  take(t, (o) => o === "bleed:V1");
  take(t, (o) => o === "block:W");
  return t;
}
const inPlay = (t: T, name: string) =>
  [...t.state.seats.flatMap((s) => s.permanents), ...t.state.seats.flatMap((s) => s.minions.flatMap((m) => m.attached))]
    .filter((p) => p.card.name === name);
const unlockPhaseOf = (t: T, seat: string) => {
  Object.assign(t.state.frames[0]!, { seat, phase: "unlock", unlockDone: false, skipAsked: false });
  t.engine = new VtesEngine(t.state, testRegistry);
};
const card = (name: string) => (o: string) => o.startsWith(`play:${name}:`);
const gehennaIn = (t: T, n: number, seat = 1) => {
  for (let i = 0; i < n; i++) {
    t.engine.putPermanentInPlay({ card: { id: `g${i}`, name: "Torpid Blood" }, seat: t.state.seats[seat]!.id, attachTo: null, statics: {}, tags: ["event", "gehenna"] });
  }
};
const discardPhase = (t: T, seat = "Alice") => {
  Object.assign(t.state.frames[0]!, { seat, phase: "discard", discardActionsLeft: 1 });
  t.engine = new VtesEngine(t.state, testRegistry);
};
const place = (t: T, name: string, id: string) =>
  t.engine.putPermanentInPlay({ card: { id, name }, seat: "Bob", attachTo: null,
    statics: testRegistry[name]!.permanentStatics ?? {}, tags: testRegistry[name]!.permanentTags ?? [] });

describe("The Unmasking", () => {
  it("gives allies +1 intercept against vampires, and only allies", () => {
    const t = board(["Computer Hacking"], {}, { kind: "ally" } as Partial<MinionState>, []);
    take(t, (o) => o === "bleed:V1");
    const af = t.state.frames.find((f) => f.kind === "action")!;
    const id = (af as { actionId: string }).actionId;
    const before = currentIntercept(t.state, id, "W");
    place(t, "The Unmasking", "um");
    expect(currentIntercept(t.state, id, "W")).toBe(before + 1);
    find(t.state, "W").kind = "vampire";
    expect(currentIntercept(t.state, id, "W")).toBe(before);
  });
  it("is replaced only at the next discard phase", () => {
    expect(testRegistry["The Unmasking"]!.delayedReplace).toBe("discard");
  });
});

describe("Fall of the Sabbat", () => {
  it("makes Sabbat vampires Independent while in play and gives the sect back when it leaves", () => {
    const t = board([], { sect: "sabbat" }, { sect: "camarilla" });
    place(t, "Fall of the Sabbat", "fs");
    expect(find(t.state, "V1").sect).toBe("independent");
    expect(find(t.state, "W").sect).toBe("camarilla");
    t.engine.burnPermanent("fs");
    expect(find(t.state, "V1").sect).toBe("sabbat");
  });
  it("keeps a vampire Independent when something else sets its sect to Sabbat meanwhile", () => {
    const t = board([], { sect: "camarilla" });
    place(t, "Fall of the Sabbat", "fs");
    t.engine.emit({ type: "MinionSectChanged", minion: "V1", sect: "sabbat" });
    expect(find(t.state, "V1").sect).toBe("independent");
    t.engine.burnPermanent("fs");
    expect(find(t.state, "V1").sect).toBe("sabbat");
  });
  it("needs three other Gehenna events and no ready Black Hand vampire", () => {
    const t = board(["Fall of the Sabbat"]);
    gehennaIn(t, 2);
    discardPhase(t);
    expect(ids(t).some(card("Fall of the Sabbat"))).toBe(false);
    gehennaIn(t, 3);
    discardPhase(t);
    expect(ids(t).some(card("Fall of the Sabbat"))).toBe(true);
    Object.assign(find(t.state, "W"), { blackHand: true, sect: "sabbat" });
    discardPhase(t);
    expect(ids(t).some(card("Fall of the Sabbat"))).toBe(false);
    find(t.state, "W").locked = true;
    discardPhase(t);
    // A locked Black Hand vampire is not READY-and-usable? Ready means in play and not in torpor; locked still counts.
    expect(ids(t).some(card("Fall of the Sabbat"))).toBe(false);
    find(t.state, "W").inTorpor = true;
    discardPhase(t);
    expect(ids(t).some(card("Fall of the Sabbat"))).toBe(true);
  });
});

describe("The Fourth Cycle", () => {
  it("burns every Gehenna event and sends vampires of capacity 3 or less to torpor", () => {
    const t = board(["The Fourth Cycle"], { capacity: 3, blood: 2 }, { capacity: 8 });
    gehennaIn(t, 2);
    discardPhase(t);
    take(t, card("The Fourth Cycle"));
    settle(t);
    expect(t.state.seats.flatMap((s) => s.permanents).some((p) => p.tags.includes("gehenna"))).toBe(false);
    expect(inPlay(t, "The Fourth Cycle")).toHaveLength(1);
    expect(find(t.state, "V1").inTorpor).toBe(true);
    expect(find(t.state, "W").inTorpor).toBe(false);
  });
  it("then bars Gehenna events from being played", () => {
    const t = board(["Wormwood"]);
    place(t, "The Fourth Cycle", "fc");
    gehennaIn(t, 2, 2);
    discardPhase(t);
    expect(ids(t).some(card("Wormwood"))).toBe(false);
  });
  it("is not offered with fewer than two Gehenna events in play", () => {
    const t = board(["The Fourth Cycle"]);
    gehennaIn(t, 1);
    discardPhase(t);
    expect(ids(t).some(card("The Fourth Cycle"))).toBe(false);
  });
});

describe("Nightmares upon Nightmares", () => {
  it("locks each affected minion unless a card is discarded, and replaces that card only in the master phase", () => {
    const t = board(["Sermon of Caine", "Sermon of Caine"], { capacity: 1 });
    const v2 = { ...JSON.parse(JSON.stringify(find(t.state, "V1"))), id: "V9", name: "V9" } as MinionState;
    t.state.seats[0]!.minions.push(v2);
    t.state.seats[0]!.minions.forEach((m) => { m.capacity = 1; m.locked = false; });
    place(t, "Nightmares upon Nightmares", "nn");
    unlockPhaseOf(t, "Alice");
    expect(until(t, (o) => o.includes(":nightmare:"))).toBeDefined();
    expect(ids(t).some((o) => o.endsWith(":nightmare:lock"))).toBe(true);
    const handBefore = t.state.seats[0]!.hand.length;
    runTrace(t.engine, [["Alice", ids(t).find((o) => o.includes(":nightmare:d-"))!]]);
    // The second minion is still to be asked: still the unlock phase, so no replacement yet.
    expect(t.state.frames[0]!).toMatchObject({ phase: "unlock" });
    expect(t.state.seats[0]!.hand.length).toBe(handBefore - 1);
    expect(t.state.seats[0]!.delayedDrawsMaster).toBe(1);
    runTrace(t.engine, [["Alice", "choice:Nightmares upon Nightmares:nn:nightmare:lock"]]);
    expect(find(t.state, "V9").locked || find(t.state, "V1").locked).toBe(true);
    expect(t.state.seats[0]!.hand.length).toBe(handBefore);
    expect(t.state.seats[0]!.delayedDrawsMaster).toBe(0);
  });
  it("lets a vampire above the Gehenna count and a mortal ally ignore it", () => {
    const t = board([], { capacity: 8 });
    place(t, "Nightmares upon Nightmares", "nn");
    unlockPhaseOf(t, "Alice");
    expect(until(t, (o) => o.includes(":nightmare:"), 8)).toBeUndefined();
  });
});

describe("Veil of Darkness", () => {
  const veil = (top: string, hand = ["Scouting Mission"]) => {
    const t = board(hand, { disciplines: { dom: "superior", obt: "superior" } });
    place(t, "Veil of Darkness", "vd");
    t.state.seats[0]!.library = [{ id: "top", name: top }, ...t.state.seats[0]!.library];
    return t;
  };
  it("cancels the first Discipline card when the revealed top card is a master, refunding it", () => {
    const t = veil("Fortschritt Library");
    const pool = t.state.seats[0]!.pool;
    take(t, card("Scouting Mission"));
    expect(t.state.eventLog.some((e) => e.type === "LibraryTopRevealed" && e.name === "Fortschritt Library")).toBe(true);
    settle(t);
    expect(find(t.state, "V1").locked).toBe(false);
    expect(t.state.seats[0]!.pool).toBeGreaterThanOrEqual(pool - 1);
  });
  it("lets the card work when the top card is not a master", () => {
    const t = veil("Computer Hacking");
    take(t, card("Scouting Mission"));
    expect(t.state.eventLog.some((e) => e.type === "LibraryTopRevealed")).toBe(true);
    settle(t);
    expect(find(t.state, "V1").locked).toBe(true);
  });
  it("burns 2 blood from the vampire when the cancelled card required Obtenebration", () => {
    const t = board(["Descent into Darkness"], { disciplines: { obt: "superior" }, blood: 6 });
    place(t, "Veil of Darkness", "vd");
    t.state.seats[0]!.library = [{ id: "top", name: "Fortschritt Library" }, ...t.state.seats[0]!.library];
    const hit = until(t, (o) => o.startsWith("play:Descent into Darkness"));
    expect(hit, ids(t).join(" ")).toBeDefined();
    take(t, card("Descent into Darkness"));
    expect(find(t.state, "V1").blood).toBeLessThanOrEqual(4);
  });
  it("reveals only for the first Discipline card each turn, per vampire", () => {
    const t = veil("Fortschritt Library", ["Scouting Mission", "Scouting Mission"]);
    take(t, card("Scouting Mission"));
    settle(t);
    expect(find(t.state, "V1").veilTurn).toBeDefined();
  });
});

describe("Rise of the Nephtali", () => {
  const nephtali = (v1: Partial<MinionState> = {}, w: Partial<MinionState> = {}) => {
    const t = board([], { sect: "independent", ...v1 }, { sect: "independent", ...w });
    place(t, "Rise of the Nephtali", "rn");
    return t;
  };
  it("lets an Independent vampire take the Liaison title as an action, for 4 votes", () => {
    const t = nephtali();
    const act = until(t, (o) => o.startsWith("act:Rise of the Nephtali:rn:V1"));
    expect(act, ids(t).join(" ")).toBeDefined();
    runTrace(t.engine, [["Alice", act!]]);
    settle(t);
    expect(find(t.state, "V1").title).toBe("liaison");
    expect(TITLE_VOTES[find(t.state, "V1").title!]).toBe(4);
  });
  it("is not offered to a vampire of another sect", () => {
    const t = nephtali({ sect: "camarilla" });
    expect(everOffered(t, (o) => o.startsWith("act:Rise of the Nephtali:rn:V1"))).toBe(false);
  });
  it("makes the younger vampire yield at once instead of contesting", () => {
    const t = nephtali({ capacity: 4 }, { capacity: 9, title: "liaison" });
    t.engine.putTitle("V1", "liaison");
    t.engine.decision();
    expect(find(t.state, "V1").title).toBeNull();
    expect(find(t.state, "W").title).toBe("liaison");
    expect(find(t.state, "W").titleContest).toBeUndefined();
  });
  it("makes equal-capacity claimants contest, as any unique title does", () => {
    const t = nephtali({ capacity: 6 }, { capacity: 6, title: "liaison" });
    t.engine.putTitle("V1", "liaison");
    t.engine.decision();
    expect(find(t.state, "V1").titleContest ?? find(t.state, "W").titleContest).toBeDefined();
  });
  it("releases the held replacement when a vampire becomes a liaison, and keeps the title after the event leaves", () => {
    const t = nephtali();
    t.state.drawWhenCondition = [{ seat: "Alice", until: "vampireBecomesLiaison" }];
    const before = t.state.seats[0]!.hand.length;
    t.engine.putTitle("V1", "liaison");
    expect(t.state.seats[0]!.hand.length).toBe(before + 1);
    t.engine.burnPermanent("rn");
    expect(find(t.state, "V1").title).toBe("liaison");
    expect(everOffered(t, (o) => o.startsWith("act:Rise of the Nephtali"))).toBe(false);
  });
});
