/** Political actions that had no effect at all (wave 46). */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
const gone = (s: GameState, id: string) => !s.seats.some((x) => x.minions.some((m) => m.id === id));

/** Alice's V1 holds the title the card asks for unless the setup says else. */
function start(name: string, setup: (s: GameState) => void = () => {}) {
  const state = threeSeatGame();
  const turn = state.frames[0]!;
  if (turn.kind !== "turn") throw new Error("no turn");
  Object.assign(turn, { phase: "minion", unlockDone: true });
  state.seats[0]!.hand = [{ id: "c", name }];
  state.seats[0]!.library = [{ id: "f", name: "Sermon of Caine" }];
  Object.assign(find(state, "V1"), { sect: "camarilla", title: "justicar", blood: 3, capacity: 9 });
  setup(state);
  return { state, engine: new VtesEngine(state, testRegistry) };
}
type T = { state: GameState; engine: VtesEngine };

const ids = (t: T) => t.engine.decision()?.options.map((o) => o.id) ?? [];
const plays = (t: T) => ids(t).filter((i) => i.startsWith("play:"));
const terms = (t: T) => ids(t).filter((i) => i.startsWith("terms:"));
const choices = (t: T) => ids(t).filter((i) => i.startsWith("choice:"));

function passive(t: T) {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, o.id]]);
}

/** Plays the card and walks to the moment the terms are chosen. */
function call(t: T, id = plays(t)[0]!) {
  runTrace(t.engine, [["Alice", id]]);
  for (let i = 0; i < 30 && terms(t).length === 0; i++) passive(t);
  expect(terms(t).length).toBeGreaterThan(0);
}

/** Chooses terms, votes everything Alice has in favour, and finishes. Stops at
 *  a choice the referendum asks of somebody. */
function carry(t: T, term = terms(t)[0]!) {
  runTrace(t.engine, [["Alice", term]]);
  for (let i = 0; i < 60 && t.state.frames.length > 1 && choices(t).length === 0; i++) {
    const dp = t.engine.decision()!;
    const yes = dp.seat === "Alice" ? dp.options.find((o) => o.id.startsWith("vote:") && o.id.endsWith(":for")) : undefined;
    if (yes) runTrace(t.engine, [["Alice", yes.id]]);
    else passive(t);
  }
}
function answer(t: T, suffix: string) {
  const id = choices(t).find((i) => i.endsWith(suffix))!;
  expect(id).toBeDefined();
  runTrace(t.engine, [[t.engine.decision()!.seat, id]]);
}
const pools = (s: GameState) => s.seats.map((x) => x.pool);
const uncontrolled = (id: string, over: Partial<MinionState> = {}) => ({ card: makeMinion(id, "Bob", over), counters: 0 });

describe("titles", () => {
  it("Gangrel Justicar goes to a ready Camarilla Gangrel only", () => {
    const t = start("Gangrel Justicar", (s) => {
      Object.assign(find(s, "W"), { clan: "Gangrel", sect: "camarilla" });
      Object.assign(find(s, "M"), { clan: "Gangrel", sect: "sabbat" });
    });
    call(t);
    expect(terms(t)).toEqual(["terms:W"]);
    carry(t);
    expect(find(t.state, "W").title).toBe("justicar");
  });

  it("Praxis Seizure: Venice makes a prince and locks the Giovanni", () => {
    const t = start("Praxis Seizure: Venice", (s) => { find(s, "W").clan = "Giovanni"; });
    runTrace(t.engine, [["Alice", plays(t)[0]!]]);
    for (let i = 0; i < 40 && t.state.frames.length > 1; i++) {
      const dp = t.engine.decision()!;
      const yes = dp.seat === "Alice" ? dp.options.find((o) => o.id.startsWith("vote:") && o.id.endsWith(":for")) : undefined;
      if (yes) runTrace(t.engine, [["Alice", yes.id]]);
      else passive(t);
    }
    expect(find(t.state, "V1").title).toBe("prince");
    expect(find(t.state, "W").locked).toBe(true);
  });

  it("Crusade: Aragon goes to a Sabbat Lucita instead of the caller", () => {
    const t = start("Crusade: Aragon", (s) => {
      find(s, "V1").sect = "sabbat";
      Object.assign(find(s, "W"), { name: "Lucita (G2 ADV)", sect: "sabbat" });
    });
    call(t);
    carry(t);
    expect(find(t.state, "W").title).toBe("archbishop");
    expect(find(t.state, "V1").title).toBe("justicar");
  });
});

describe("Tradition Upheld", () => {
  it("burns a Caitiff, and cannot be called with none ready", () => {
    expect(plays(start("Tradition Upheld"))).toEqual([]);
    const t = start("Tradition Upheld", (s) => { find(s, "W").clan = "Caitiff"; });
    call(t);
    expect(terms(t)).toEqual(["terms:W"]);
    carry(t);
    expect(gone(t.state, "W")).toBe(true);
  });
});

describe("Honor the Elders", () => {
  it("feeds old vampires in play and uncontrolled, not young ones", () => {
    const t = start("Honor the Elders", (s) => {
      Object.assign(find(s, "W"), { capacity: 8, blood: 2 });
      Object.assign(find(s, "M"), { capacity: 7, blood: 2 });
      s.seats[1]!.uncontrolled = [uncontrolled("U", { capacity: 8 }), uncontrolled("Y", { capacity: 7 })];
    });
    call(t);
    carry(t);
    expect(find(t.state, "W").blood).toBe(3);
    expect(find(t.state, "M").blood).toBe(2);
    expect(t.state.seats[1]!.uncontrolled.map((u) => u.counters)).toEqual([1, 0]);
  });
});

describe("Justicar Retribution", () => {
  it("burns vampires bleeding for 3 and leaves the others", () => {
    const t = start("Justicar Retribution", (s) => { find(s, "W").bleedAmount = 3; find(s, "M").bleedAmount = 2; });
    call(t);
    carry(t);
    expect(gone(t.state, "W")).toBe(true);
    expect(gone(t.state, "M")).toBe(false);
    expect(gone(t.state, "V1")).toBe(false);
  });
});

describe("Benefit Performance", () => {
  it("pays the caller per ready Daughter and nothing without one", () => {
    for (const clan of ["Daughter of Cacophony", "Brujah"]) {
      const t = start("Benefit Performance", (s) => { find(s, "V1").clan = clan; });
      // The clan icon is a requirement (p. 10).
      if (clan === "Brujah") {
        expect(plays(t)).toEqual([]);
        continue;
      }
      const before = t.state.seats[0]!.pool;
      call(t);
      carry(t);
      expect(t.state.seats[0]!.pool).toBe(before + 1);
      // A Daughter voting in favour gains no blood.
      expect(find(t.state, "V1").blood).toBe(3);
    }
  });
});

describe("Might of the Camarilla", () => {
  it("makes each Methuselah burn the uncontrolled vampire they pick", () => {
    const t = start("Might of the Camarilla", (s) => {
      s.seats[1]!.uncontrolled = [uncontrolled("U1"), uncontrolled("U2")];
    });
    call(t);
    carry(t);
    expect(t.engine.decision()!.seat).toBe("Bob");
    answer(t, ":U2");
    expect(t.state.seats[1]!.uncontrolled.map((u) => u.card.id)).toEqual(["U1"]);
  });
});

describe("Finding the Path", () => {
  it("offers only half the table or more, and moves pool both ways", () => {
    const t = start("Finding the Path");
    call(t);
    expect(terms(t)).not.toContain("terms:Bob");
    expect(terms(t)).toContain("terms:Bob,Carol");
    const before = pools(t.state);
    carry(t, "terms:Bob,Carol");
    expect(pools(t.state)).toEqual([before[0]! + 1, before[1]! - 1, before[2]! - 1]);
  });
});

describe("Code of Milan Suspended", () => {
  const sabbat = (edge: string | null) =>
    start("Code of Milan Suspended", (s) => { find(s, "V1").sect = "sabbat"; s.edge = edge; });
  it("needs someone to hold the Edge and costs them 1 pool", () => {
    expect(plays(sabbat(null))).toEqual([]);
    const t = sabbat("Carol");
    call(t);
    const before = t.state.seats[2]!.pool;
    carry(t);
    expect(t.state.seats[2]!.pool).toBe(before - 1);
  });
});

describe("Lily Prelude", () => {
  const sing = (level: "basic" | "superior") =>
    start("Lily Prelude", (s) => { find(s, "V1").disciplines = { mel: level }; });
  it("needs Melpomine", () => {
    expect(plays(start("Lily Prelude"))).toEqual([]);
    expect(plays(sing("basic")).every((i) => !i.includes(":superior:"))).toBe(true);
  });
  it("burns the allocation; superior also pays the chosen Methuselah", () => {
    const t = sing("superior");
    call(t, plays(t).find((i) => i.includes(":superior:"))!);
    const term = terms(t).find((i) => i.startsWith("terms:Alice:Bob=4"))!;
    expect(term).toBeDefined();
    const before = pools(t.state);
    carry(t, term);
    expect(pools(t.state)).toEqual([before[0]! + 1, before[1]! - 4, before[2]!]);
  });
});

describe("Protect Thine Own", () => {
  const setup = (title: "justicar" | "innerCircle") =>
    start("Protect Thine Own", (s) => {
      find(s, "V1").title = title;
      Object.assign(find(s, "W"), { sect: "sabbat", capacity: 5 });
      Object.assign(find(s, "M"), { sect: "sabbat", capacity: 6 });
    });
  it("a justicar reaches only the young", () => {
    const t = setup("justicar");
    call(t);
    expect(terms(t)).toContain("terms:W");
    expect(terms(t)).not.toContain("terms:M"); // capacity 6
    carry(t, "terms:W");
    expect(gone(t.state, "W")).toBe(true);
  });
  it("the Inner Circle reaches any non-Camarilla vampire", () => {
    const t = setup("innerCircle");
    call(t);
    expect(terms(t)).toContain("terms:M");
    expect(terms(t)).not.toContain("terms:V1");
  });
});

describe("Auto-da-fé", () => {
  const burn = (title: "cardinal" | "prince") =>
    start("Auto-da-fé", (s) => {
      find(s, "V1").title = title;
      find(s, "W").capacity = 5;
      find(s, "M").capacity = 8;
    });
  it("needs a cardinal, regent or Inquisitor", () => {
    expect(plays(burn("prince"))).toEqual([]);
  });
  it("lets the controller pay the difference or lose the vampire", () => {
    for (const how of [":pool", ":burn"]) {
      const t = burn("cardinal");
      call(t);
      expect(terms(t)).not.toContain("terms:M");
      const before = t.state.seats[1]!.pool;
      carry(t, "terms:W");
      expect(t.engine.decision()!.seat).toBe("Bob");
      answer(t, how);
      expect(gone(t.state, "W")).toBe(how === ":burn");
      expect(t.state.seats[1]!.pool).toBe(how === ":burn" ? before : before - 3);
    }
  });
});

describe("Wrath of the Inner Circle", () => {
  it("strips a justicar of the title and a capacity", () => {
    const t = start("Wrath of the Inner Circle", (s) => {
      find(s, "V1").title = "innerCircle";
      Object.assign(find(s, "W"), { title: "justicar", capacity: 7 });
    });
    call(t);
    expect(terms(t)).toEqual(["terms:W"]);
    carry(t);
    expect(find(t.state, "W").title).toBeNull();
    expect(find(t.state, "W").attached.map((p) => p.card.name)).toContain("Wrath of the Inner Circle");
  });
});

describe("Sabbat Inquisitor", () => {
  const appoint = (crypt: MinionState) => {
    const t = start("Sabbat Inquisitor", (s) => {
      Object.assign(find(s, "V1"), { sect: "sabbat", title: "cardinal" });
      s.seats[1]!.crypt = [crypt];
    });
    call(t);
    expect(terms(t)).toEqual(["terms:V1"]);
    carry(t);
    const v = find(t.state, "V1");
    expect(v.attached.map((p) => p.card.name)).toContain("Sabbat Inquisitor");
    v.locked = false;
    Object.assign(t.state.frames[0]!, { seat: "Alice", phase: "minion", unlockDone: true });
    const next = { state: t.state, engine: new VtesEngine(t.state, testRegistry) };
    const look = ids(next).find((i) => i.startsWith("act:Sabbat Inquisitor:"))!;
    expect(look).toBeDefined();
    runTrace(next.engine, [["Alice", look]]);
    for (let i = 0; i < 30 && next.state.frames.length > 1; i++) passive(next);
    return next;
  };
  it("burns a Blood Sorcery crypt card", () => {
    const t = appoint(makeMinion("T", "Bob", { disciplines: { tha: "basic" } }));
    expect(t.state.seats[1]!.crypt).toEqual([]);
  });
  it("leaves any other crypt card where it is", () => {
    const t = appoint(makeMinion("P", "Bob", { disciplines: { pot: "basic" } }));
    expect(t.state.seats[1]!.crypt.map((c) => c.id)).toEqual(["P"]);
  });
});
