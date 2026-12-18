/**
 * Wave 318 — priority Political Actions and their rulings:
 * Conservative Agitation (100414), Domain Challenge (100570),
 * Banishment (100131), Disputed Territory (100557), Neonate Breach (101271).
 *
 * Evidence: data/vtes-raw.json, every direct/group ruling printed by
 * rules:lookup, and the rulebook. Banishment/Disputed Territory rules also
 * pin the kernel sides: attachments out of play while uncontrolled, and a
 * location's controller changing for real (RTR 19960112 / G00047 / G00066).
 */
import { describe, expect, it } from "vitest";
import type {
  DecisionPoint,
  GameState,
  MinionState,
  PermanentInPlay,
} from "../../src/engine/index.ts";
import { VtesEngine, capacityOf, disciplinesOf } from "../../src/engine/index.ts";
import { makeAlly, makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };
type Option = DecisionPoint["options"][number];

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}

function seatOf(state: GameState, id: string) {
  const s = state.seats.find((x) => x.id === id);
  if (!s) throw new Error(`no seat ${id}`);
  return s;
}

function ids(engine: VtesEngine): string[] {
  return engine.decision()?.options.map((o) => o.id) ?? [];
}

function perm(id: string, name: string, over: Partial<PermanentInPlay> = {}): PermanentInPlay {
  return {
    card: { id, name },
    locked: false,
    usedThisPhase: false,
    statics: testRegistry[name]?.permanentStatics ?? {},
    tags: testRegistry[name]?.permanentTags ?? [],
    ...over,
  };
}

function politicalTrace(cardPrefix: string): Array<[string, string]> {
  return [
    ["Alice", cardPrefix],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // as played
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // announce
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // A
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // C → referendum terms/polling
  ];
}

function driveToTurn(engine: VtesEngine, state: GameState, limit = 150): void {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) return;
    if (state.frames.every((f) => f.kind === "turn")) return;
    const pick =
      dp.options.find((o) => o.id === "pass") ??
      dp.options.find((o) => o.id === "end") ??
      dp.options.find((o) => o.id === "strike:hand") ??
      dp.options.find((o) => o.id === "press:end") ??
      dp.options[0];
    if (!pick) break;
    engine.choose(pick.id);
  }
}

function until(
  engine: VtesEngine,
  stop: (dp: DecisionPoint) => boolean,
  prefer: (dp: DecisionPoint) => Option | undefined = () => undefined,
  limit = 250,
): DecisionPoint {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) break;
    if (stop(dp)) return dp;
    const choice =
      prefer(dp) ??
      dp.options.find((o) => o.id === "pass") ??
      dp.options.find((o) => o.id === "end") ??
      dp.options.find((o) => o.id === "strike:hand") ??
      dp.options.find((o) => o.id === "press:end") ??
      dp.options[0];
    if (!choice) break;
    engine.choose(choice.id);
  }
  throw new Error(`condition not reached; options: ${ids(engine).join(", ")}`);
}

function closeReferendum(engine: VtesEngine, state: GameState, terms?: string): void {
  if (terms) {
    const opt = engine.decision()?.options.find((o) => o.id === terms);
    expect(opt, `terms ${terms} in ${ids(engine).join(", ")}`).toBeDefined();
    engine.choose(opt!.id);
  }
  const vote = engine.decision()?.options.find((o) => o.id === "vote:caller:for");
  if (vote) engine.choose(vote.id);
  for (const seat of ["Alice", "Bob", "Carol"]) {
    const dp = engine.decision();
    if (dp?.seat === seat && dp.options.some((o) => o.id === "pass")) engine.choose("pass");
  }
  let guard = 0;
  while (state.frames.some((f) => f.kind === "referendum") && guard++ < 40) {
    const dp = engine.decision();
    if (!dp) break;
    engine.choose(dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id);
  }
}

// ---------------------------------------------------------------------------
// Conservative Agitation (100414)
// ---------------------------------------------------------------------------

describe("Conservative Agitation (100414)", () => {
  it("printed: X = number of Methuselahs, split among two or more; caller may receive points", () => {
    const state = threeSeatGame();
    seatOf(state, "Alice").hand = [{ id: "ca", name: "Conservative Agitation" }];
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, politicalTrace("play:Conservative Agitation"));
    const dp = engine.decision()!;
    expect(dp.seat).toBe("Alice");
    const terms = dp.options.filter((o) => o.kind === "chooseTerms");
    expect(terms).toHaveLength(7); // 3 points among >= 2 of 3 seats
    for (const o of terms) {
      const parts = o.params["alloc"]!.split(",").map((p) => Number(p.split("=")[1]));
      expect(parts.reduce((a, b) => a + b, 0)).toBe(3);
      expect(parts.filter((n) => n > 0).length).toBeGreaterThanOrEqual(2);
    }
    expect(terms.some((o) => o.params["alloc"] === "Bob=3")).toBe(false);
    expect(terms.some((o) => o.params["alloc"] === "Alice=3")).toBe(false);
    const self = terms.find((o) => o.params["alloc"] === "Alice=1,Bob=2")!;
    expect(self).toBeDefined();
    engine.choose(self.id);
    runTrace(engine, [
      ["Alice", "vote:caller:for"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    expect(state.seats.map((s) => s.pool)).toEqual([9, 8, 10]);
  });

  it("LSJ 20000622: cannot allocate all X points to one Methuselah, but can allocate to yourself", () => {
    const state = threeSeatGame();
    seatOf(state, "Alice").hand = [{ id: "ca", name: "Conservative Agitation" }];
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, politicalTrace("play:Conservative Agitation"));
    const terms = engine.decision()!.options.filter((o) => o.kind === "chooseTerms");
    for (const o of terms) {
      const positive = o.params["alloc"]!.split(",").filter((p) => Number(p.split("=")[1]) > 0);
      expect(positive.length, o.id).toBeGreaterThanOrEqual(2);
    }
    expect(terms.some((o) => o.id === "terms:Alice=3")).toBe(false);
    const self = terms.find((o) => o.params["alloc"] === "Alice=2,Carol=1");
    expect(self, terms.map((o) => o.id).join(" ")).toBeDefined();
    engine.choose(self!.id);
    runTrace(engine, [
      ["Alice", "vote:caller:for"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    expect(state.seats[0]!.pool).toBe(8);
    expect(state.seats[2]!.pool).toBe(9);
  });

  it("LSJ 20020819 (G00135): allocation may exceed a Methuselah's remaining pool", () => {
    const state = threeSeatGame();
    seatOf(state, "Bob").pool = 1;
    seatOf(state, "Alice").hand = [{ id: "ca", name: "Conservative Agitation" }];
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, politicalTrace("play:Conservative Agitation"));
    closeReferendum(engine, state, "terms:Bob=2,Carol=1");
    driveToTurn(engine, state);
    expect(
      state.eventLog.some(
        (e) => e.type === "PoolBurned" && e.seat === "Bob" && e.amount === 2,
      ),
    ).toBe(true);
    expect(seatOf(state, "Bob").ousted).toBe(true);
    expect(seatOf(state, "Bob").pool).toBe(-1);
  });

  it("LSJ 20000309 (G00015): simultaneous ousts award prey VPs, only survivors gain the six pool", () => {
    const state = threeSeatGame();
    seatOf(state, "Bob").pool = 1;
    seatOf(state, "Carol").pool = 1;
    seatOf(state, "Alice").hand = [{ id: "ca", name: "Conservative Agitation" }];
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, politicalTrace("play:Conservative Agitation"));
    closeReferendum(engine, state, "terms:Bob=2,Carol=1");
    driveToTurn(engine, state);
    const [alice, bob, carol] = state.seats;
    // Alice gets 1 VP for ousting her prey and 1 for being the last survivor.
    expect(alice).toMatchObject({ ousted: false, victoryPoints: 2, pool: 16 });
    expect(bob).toMatchObject({ ousted: true, victoryPoints: 1, pool: -1 });
    expect(carol).toMatchObject({ ousted: true, victoryPoints: 0, pool: 0 });
  });
});

// ---------------------------------------------------------------------------
// Domain Challenge (100570)
// ---------------------------------------------------------------------------

describe("Domain Challenge (100570)", () => {
  function domainGame(setup: (s: GameState) => void = () => {}): T {
    const state = threeSeatGame();
    seatOf(state, "Alice").hand = [{ id: "dc", name: "Domain Challenge" }];
    setup(state);
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  it("printed: counts locked minions (allies too) per Methuselah, not unlocked ones", () => {
    const t = domainGame((s) => {
      seatOf(s, "Bob").minions[0]!.locked = true; // W
      seatOf(s, "Bob").minions[1]!.locked = false; // M
      seatOf(s, "Bob").minions.push(makeAlly("AL", "Bob", 2, { locked: true }));
      seatOf(s, "Carol").minions[0]!.locked = true; // N
    });
    runTrace(t.engine, [
      ...politicalTrace("play:Domain Challenge"),
      ["Alice", "vote:caller:for"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    expect(t.state.seats.map((s) => s.pool)).toEqual([9, 8, 9]);
  });

  it("RTR 19941109: locked minions are counted after polling finishes, not before", () => {
    function run(unlockDuringPolling: boolean): number {
      const t = domainGame((s) => {
        seatOf(s, "Bob").minions[0]!.locked = true; // W
      });
      runTrace(t.engine, politicalTrace("play:Domain Challenge"));
      expect(t.engine.decision()!.window).toBe("referendum.polling");
      if (unlockDuringPolling) find(t.state, "W").locked = false;
      runTrace(t.engine, [
        ["Alice", "vote:caller:for"],
        ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ]);
      return t.state.seats[1]!.pool;
    }
    expect(run(true)).toBe(10);
    expect(run(false)).toBe(9);
  });

  it("RTR 19941109: counts before a post-referendum unlock is applied (Warsaw Station)", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { clan: "Nosferatu" });
    seatOf(state, "Alice").hand = [{ id: "dc", name: "Domain Challenge" }];
    seatOf(state, "Alice").permanents.push(perm("ws", "Warsaw Station"));
    const engine = new VtesEngine(state, testRegistry);
    engine.choose(ids(engine).find((id) => id.startsWith("play:Domain Challenge"))!);
    const dp = until(
      engine,
      (d) => d.window === "referendum.polling",
      (d) => {
        const ws = d.options.find((o) => o.id.startsWith("ability:Warsaw Station"));
        if (ws) return ws;
        return d.options.find((o) => o.id === "pass");
      },
    );
    expect(dp.window).toBe("referendum.polling");
    runTrace(engine, [
      ["Alice", "vote:caller:for"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    driveToTurn(engine, state);
    // V1 was still locked when Domain Challenge counted, then unlocked.
    expect(seatOf(state, "Alice").pool).toBe(9);
    expect(find(state, "V1").locked).toBe(false);
    const burnAt = state.eventLog.findIndex(
      (e) => e.type === "PoolBurned" && e.seat === "Alice" && e.amount === 1,
    );
    const unlockAt = state.eventLog.findIndex(
      (e) => e.type === "MinionUnlocked" && e.minion === "V1",
    );
    expect(burnAt).toBeGreaterThanOrEqual(0);
    expect(unlockAt).toBeGreaterThan(burnAt);
  });

  it("LSJ 20000309 (G00015): simultaneous ousts award prey VPs, only survivors gain the six pool", () => {
    const t = domainGame((s) => {
      seatOf(s, "Bob").pool = 1;
      seatOf(s, "Bob").minions[0]!.locked = true; // W
      seatOf(s, "Carol").pool = 1;
      seatOf(s, "Carol").minions[0]!.locked = true; // N
    });
    runTrace(t.engine, [
      ...politicalTrace("play:Domain Challenge"),
      ["Alice", "vote:caller:for"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    driveToTurn(t.engine, t.state);
    const [alice, bob, carol] = t.state.seats;
    expect(alice).toMatchObject({ ousted: false, victoryPoints: 2, pool: 15 });
    expect(bob).toMatchObject({ ousted: true, victoryPoints: 1, pool: 0 });
    expect(carol).toMatchObject({ ousted: true, victoryPoints: 0, pool: 0 });
  });
});

// ---------------------------------------------------------------------------
// Banishment (100131)
// ---------------------------------------------------------------------------

describe("Banishment (100131)", () => {
  function banishGame(setup: (s: GameState) => void = () => {}): T {
    const state = threeSeatGame();
    find(state, "M").capacity = 3; // younger than V1 (5)
    seatOf(state, "Alice").hand = [{ id: "ban", name: "Banishment" }];
    setup(state);
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  function banish(t: T, target = "M"): void {
    runTrace(t.engine, [
      ...politicalTrace("play:Banishment"),
      ["Alice", `terms:${target}`],
      ["Alice", "vote:caller:for"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
  }

  it("printed: terms offer only ready younger vampires; moves the chosen one to uncontrolled, out of play", () => {
    const t = banishGame((s) => {
      find(s, "M").blood = 2;
      find(s, "M").title = "primogen";
      find(s, "M").attached.push(perm("ani", "Animalism"));
    });
    runTrace(t.engine, politicalTrace("play:Banishment"));
    const terms = ids(t.engine).filter((id) => id.startsWith("terms:"));
    expect(terms).toEqual(["terms:M"]);
    t.engine.choose("terms:M");
    runTrace(t.engine, [
      ["Alice", "vote:caller:for"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    const u = seatOf(t.state, "Bob").uncontrolled.find((x) => x.card.id === "M")!;
    expect(u).toBeDefined();
    expect(u.counters).toBe(2);
    expect(u.card.attachmentsOutOfPlay).toBe(true);
    expect(u.card.inUncontrolledRegion).toBe(true);
    expect(u.card.attached.map((p) => p.card.name)).toEqual(["Animalism"]);
    expect(seatOf(t.state, "Bob").minions.some((m) => m.id === "M")).toBe(false);
  });

  it("printed: only ready younger vampires — equal, older and torpid targets are not offered", () => {
    const noneReady = banishGame((s) => {
      find(s, "M").inTorpor = true; // W/N equal capacity 5
    });
    expect(ids(noneReady.engine).some((id) => id.startsWith("play:Banishment"))).toBe(false);
    const ready = banishGame((s) => {
      find(s, "W").capacity = 4; // younger than V1 (5)
      find(s, "M").capacity = 3;
      find(s, "M").inTorpor = true; // younger but not ready
    });
    runTrace(ready.engine, politicalTrace("play:Banishment"));
    expect(ids(ready.engine).filter((id) => id.startsWith("terms:"))).toEqual(["terms:W"]);
  });

  it("printed: breaking temporary control returns the vampire to its permanent controller's region", () => {
    const t = banishGame((s) => {
      const bob = seatOf(s, "Bob");
      const alice = seatOf(s, "Alice");
      const m = bob.minions.splice(bob.minions.findIndex((x) => x.id === "M"), 1)[0]!;
      Object.assign(m, { owner: "Bob", controller: "Alice", controlRevertsTo: "Bob" });
      alice.minions.push(m);
    });
    banish(t);
    const home = seatOf(t.state, "Bob").uncontrolled.find((u) => u.card.id === "M")!;
    expect(home).toBeDefined();
    expect(home.card.controller).toBe("Bob");
    expect(home.card.controlRevertsTo).toBeUndefined();
    expect(seatOf(t.state, "Alice").uncontrolled).toHaveLength(0);
  });

  it("ANK 20221019-3: is not directed — Secure Haven offers no protection", () => {
    const t = banishGame((s) => {
      find(s, "M").attached.push(perm("sh", "Secure Haven"));
    });
    runTrace(t.engine, politicalTrace("play:Banishment"));
    expect(ids(t.engine)).toContain("terms:M");
    t.engine.choose("terms:M");
    runTrace(t.engine, [
      ["Alice", "vote:caller:for"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    const announced = t.state.eventLog.find((e) => e.type === "ActionAnnounced");
    expect(announced).toMatchObject({ directed: false, target: null });
    expect(seatOf(t.state, "Bob").uncontrolled.some((u) => u.card.id === "M")).toBe(true);
  });

  it("PIB 20140122 / TOM 19951209: capacity cards do not apply while uncontrolled; extra blood does not drain on return", () => {
    const t = banishGame((s) => {
      const m = find(s, "M");
      Object.assign(find(s, "V1"), { capacity: 6 });
      Object.assign(m, { capacity: 4, blood: 5 });
      m.attached.push(perm("ani", "Animalism")); // +1 capacity
    });
    expect(capacityOf(find(t.state, "M"))).toBe(5);
    banish(t);
    const u = seatOf(t.state, "Bob").uncontrolled.find((x) => x.card.id === "M")!;
    expect(u.counters).toBe(5);
    expect(capacityOf(u.card)).toBe(4); // the attached +1 is out of play
    expect(u.card.attachmentsOutOfPlay).toBe(true);

    // Counters 4: capacity is 4, so another counter cannot be added; a
    // control vampire of capacity 5 can still receive one.
    u.counters = 4;
    seatOf(t.state, "Bob").uncontrolled.push({
      card: makeMinion("U", "Bob", { blood: 0, capacity: 5 }),
      counters: 4,
    });
    Object.assign(t.state.frames[0]!, {
      seat: "Bob",
      phase: "influence",
      unlockDone: true,
      transfersLeft: 3,
    });
    const at4 = ids(new VtesEngine(t.state, testRegistry));
    expect(at4).toContain("inf:add:U");
    expect(at4).not.toContain("inf:add:M");

    // Re-influenced with 5 counters: the resuming +1 keeps blood at 5.
    u.counters = 5;
    const e2 = new VtesEngine(t.state, testRegistry);
    const out = ids(e2).find((id) => id.startsWith("inf:out:M"));
    expect(out).toBeDefined();
    e2.choose(out!);
    const ready = find(t.state, "M");
    expect(ready.blood).toBe(5);
    expect(ready.attachmentsOutOfPlay).toBeUndefined();
    expect(capacityOf(ready)).toBe(5);
    expect(ready.attached.map((p) => p.card.name)).toEqual(["Animalism"]);
  });

  it("LSJ 20010809-3 / LSJ 20010809-2 / TOM 19960210 / RTR 20000501: remembers gained/lost titles and continuous card effects after re-influence", () => {
    const t = banishGame((s) => {
      const m = find(s, "M");
      m.title = "primogen";
      m.dormantTitle = "prince";
      m.attached.push(perm("ani", "Animalism"));
    });
    banish(t);
    const u = seatOf(t.state, "Bob").uncontrolled.find((x) => x.card.id === "M")!;
    expect(u.card.title).toBe("primogen");
    expect(u.card.dormantTitle).toBe("prince");
    const e2 = new VtesEngine(t.state, testRegistry);
    e2.moveUncontrolledToReady("Bob", "M");
    const back = find(t.state, "M");
    expect(back.title).toBe("primogen");
    expect(back.dormantTitle).toBe("prince");
    expect(back.attached.some((p) => p.card.name === "Animalism")).toBe(true);
    expect(disciplinesOf(back).ani).toBe("basic");
    expect(capacityOf(back)).toBe(4); // printed 3 + Animalism 1
  });

  it("LSJ 20060213 / LSJ 20060908: comes back unlocked and is not unlocked (Anima Gathering, Vampiric Disease)", () => {
    // Anima Gathering on a vampire that leaves and returns unlocked.
    const animaState = threeSeatGame();
    Object.assign(find(animaState, "V1"), { blood: 5, capacity: 6, disciplines: { aus: "basic" } });
    animaState.seats[0]!.minions.push(makeMinion("V2", "Alice", { blood: 4 }));
    animaState.seats[0]!.hand = [{ id: "ag", name: "Anima Gathering" }];
    const animaEngine = new VtesEngine(animaState, testRegistry);
    animaEngine.choose(
      ids(animaEngine).find((id) => id.startsWith("play:Anima Gathering:basic:V1:V2"))!,
    );
    for (let i = 0; i < 40; i++) {
      const dp = animaEngine.decision();
      if (!dp) break;
      if (dp.options.some((o) => o.id === "end")) break;
      const pass = dp.options.find((o) => o.id === "pass");
      if (!pass) break;
      animaEngine.choose(pass.id);
    }
    find(animaState, "V1").locked = true;
    animaEngine.emit({ type: "MovedToUncontrolled", seat: "Alice", minion: "V1", home: "lastController" });
    expect(animaState.seats.some((s) => s.minions.some((m) => m.id === "V1"))).toBe(false);
    const away = seatOf(animaState, "Alice").uncontrolled.find((u) => u.card.id === "V1")!;
    expect(away.card.locked).toBe(false);
    expect(away.card.attached.some((p) => p.card.name === "Anima Gathering")).toBe(true);
    animaEngine.moveUncontrolledToReady("Alice", "V1");
    const back = find(animaState, "V1");
    expect(back.locked).toBe(false);
    expect(back.attached.some((p) => p.card.name === "Anima Gathering")).toBe(true);
    expect(
      animaState.eventLog.some((e) => e.type === "MinionUnlocked" && e.minion === "V1"),
    ).toBe(false);

    // Vampiric Disease: returning unlocked must not fire the unlock penalty.
    const diseaseState = threeSeatGame();
    const w = find(diseaseState, "W");
    Object.assign(w, { blood: 1, locked: true, counters: { disease: 1 } });
    const diseaseEngine = new VtesEngine(diseaseState, testRegistry);
    diseaseEngine.emit({ type: "MovedToUncontrolled", seat: "Bob", minion: "W", home: "lastController" });
    diseaseEngine.moveUncontrolledToReady("Bob", "W");
    const diseaseBack = find(diseaseState, "W");
    expect(diseaseBack.blood).toBe(1);
    expect(diseaseBack.counters?.["disease"]).toBe(1);
    expect(diseaseState.eventLog.some((e) => e.type === "MinionUnlocked")).toBe(false);
  });

  it("ANK 20200408-2 / RTR 20000501: lands in the LAST PERMANENT controller's region; controller oust removes it", () => {
    function movedGame(): T {
      const t = banishGame((s) => {
        const bob = seatOf(s, "Bob");
        const carol = seatOf(s, "Carol");
        const m = bob.minions.splice(bob.minions.findIndex((x) => x.id === "M"), 1)[0]!;
        Object.assign(m, { owner: "Bob", controller: "Carol" });
        carol.minions.push(m);
      });
      banish(t);
      return t;
    }
    const t = movedGame();
    expect(seatOf(t.state, "Carol").uncontrolled.some((u) => u.card.id === "M")).toBe(true);
    expect(seatOf(t.state, "Bob").uncontrolled).toHaveLength(0);
    t.engine.emit({ type: "Ousted", seat: "Carol" });
    expect(seatOf(t.state, "Carol").uncontrolled).toHaveLength(0);

    const ownerOusted = movedGame();
    ownerOusted.engine.emit({ type: "Ousted", seat: "Bob" });
    expect(seatOf(ownerOusted.state, "Carol").uncontrolled.some((u) => u.card.id === "M")).toBe(true);
  });

  it("LSJ 20100129 / ANK 20191228 (G00158): cannot be played when no ready younger vampire exists", () => {
    const state = threeSeatGame();
    for (const id of ["W", "M", "N"]) find(state, id)!.capacity = 9;
    seatOf(state, "Alice").hand = [{ id: "ban", name: "Banishment" }];
    const engine = new VtesEngine(state, testRegistry);
    expect(ids(engine).some((id) => id.startsWith("play:Banishment"))).toBe(false);
    find(state, "M").capacity = 3;
    expect(
      ids(new VtesEngine(state, testRegistry)).some((id) => id.startsWith("play:Banishment")),
    ).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Disputed Territory (100557)
// ---------------------------------------------------------------------------

describe("Disputed Territory (100557)", () => {
  function disputeGame(setup: (s: GameState) => void = () => {}): T {
    const state = threeSeatGame();
    seatOf(state, "Alice").hand = [{ id: "dt", name: "Disputed Territory" }];
    setup(state);
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  function chooseAndPass(t: T, optionId: string): void {
    expect(ids(t.engine).some((id) => id.startsWith("play:Disputed Territory")), ids(t.engine).join(" ")).toBe(true);
    runTrace(t.engine, politicalTrace("play:Disputed Territory"));
    t.engine.choose(optionId);
    runTrace(t.engine, [
      ["Alice", "vote:caller:for"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
  }

  it("printed: chooses a location and a Methuselah; control moves but ownership does not", () => {
    const t = disputeGame((s) => {
      seatOf(s, "Bob").permanents.push(perm("gm", "Garibaldi-Meucci Museum", { owner: "Bob", locked: true }));
    });
    runTrace(t.engine, politicalTrace("play:Disputed Territory"));
    expect(ids(t.engine)).toContain("terms:gm:Alice");
    expect(ids(t.engine)).toContain("terms:gm:Carol");
    expect(ids(t.engine)).toContain("terms:gm:Bob");
    t.engine.choose("terms:gm:Alice");
    runTrace(t.engine, [
      ["Alice", "vote:caller:for"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    expect(seatOf(t.state, "Bob").permanents).toHaveLength(0);
    const moved = seatOf(t.state, "Alice").permanents.find((p) => p.card.id === "gm")!;
    expect(moved).toBeDefined();
    expect(moved.owner).toBe("Bob");
    expect(moved.locked).toBe(true); // changing controller has no other effect
  });

  it("TOM 19960226-1: requirements do not apply when taking control of a card already in play", () => {
    const t = disputeGame((s) => {
      // Oxford University requires a Brujah to play, but it is already in play.
      seatOf(s, "Bob").permanents.push(perm("ox", "Oxford University, England"));
    });
    expect(find(t.state, "V1").clan).toBeNull();
    chooseAndPass(t, "terms:ox:Alice");
    expect(seatOf(t.state, "Alice").permanents.some((p) => p.card.id === "ox")).toBe(true);
  });

  it("RTR 19960112: equipment representing a location moves to a minion of the new controller; multiple minions give a choice", () => {
    function locqGame(): T {
      return disputeGame((s) => {
        find(s, "W").attached.push(perm("cat", "Catacombs"));
        s.seats[0]!.minions.push(makeMinion("V2", "Alice", { blood: 2 }));
      });
    }
    const t = locqGame();
    expect(ids(t.engine).some((id) => id.startsWith("play:Disputed Territory")), ids(t.engine).join(" ")).toBe(true);
    runTrace(t.engine, politicalTrace("play:Disputed Territory"));
    expect(ids(t.engine)).toContain("terms:cat:Alice");
    t.engine.choose("terms:cat:Alice");
    runTrace(t.engine, [
      ["Alice", "vote:caller:for"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    const choice = t.engine.decision()!;
    expect(choice.seat).toBe("Alice");
    expect(choice.options.map((o) => o.id)).toEqual([
      "choice:Catacombs:cat:relocate:V1",
      "choice:Catacombs:cat:relocate:V2",
    ]);
    t.engine.choose("choice:Catacombs:cat:relocate:V2");
    expect(find(t.state, "W").attached.some((p) => p.card.id === "cat")).toBe(false);
    expect(find(t.state, "V2").attached.some((p) => p.card.id === "cat")).toBe(true);
    expect(find(t.state, "V2").attached.find((p) => p.card.id === "cat")!.controller).toBe("Alice");

    // With one minion the move is forced.
    const single = disputeGame((s) => {
      find(s, "W").attached.push(perm("cat", "Catacombs"));
    });
    chooseAndPass(single, "terms:cat:Alice");
    expect(find(single.state, "V1").attached.some((p) => p.card.id === "cat")).toBe(true);
    expect(find(single.state, "W").attached.some((p) => p.card.id === "cat")).toBe(false);
  });

  it("RTR 19960112 (G00066): with no minion for the new controller the location equipment burns; other location state is preserved", () => {
    const t = disputeGame((s) => {
      find(s, "W").attached.push(perm("cat", "Catacombs"));
      seatOf(s, "Carol").minions = [];
      seatOf(s, "Carol").permanents.push(perm("gm", "Garibaldi-Meucci Museum", { locked: true }));
    });
    expect(ids(t.engine).some((id) => id.startsWith("play:Disputed Territory")), ids(t.engine).join(" ")).toBe(true);
    runTrace(t.engine, politicalTrace("play:Disputed Territory"));
    expect(ids(t.engine)).toContain("terms:cat:Carol");
    t.engine.choose("terms:cat:Carol");
    runTrace(t.engine, [
      ["Alice", "vote:caller:for"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    expect(find(t.state, "W").attached.some((p) => p.card.id === "cat")).toBe(false);
    expect(
      seatOf(t.state, "Carol").permanents.some((p) => p.card.id === "cat"),
    ).toBe(false);
    // A seat location changes controller with no other effect.
    const seatLoc = disputeGame((s) => {
      seatOf(s, "Bob").permanents.push(perm("gm", "Garibaldi-Meucci Museum", { locked: true }));
    });
    chooseAndPass(seatLoc, "terms:gm:Carol");
    const moved = seatOf(seatLoc.state, "Carol").permanents.find((p) => p.card.id === "gm")!;
    expect(moved.locked).toBe(true);
  });

  it("RTR 19980623 (G00066): changing controller of a location has no other effect", () => {
    const t = disputeGame((s) => {
      const loc = perm("gm", "Garibaldi-Meucci Museum", { locked: true, counters: 2 });
      seatOf(s, "Bob").permanents.push(loc);
    });
    chooseAndPass(t, "terms:gm:Alice");
    const moved = seatOf(t.state, "Alice").permanents.find((p) => p.card.id === "gm")!;
    expect(moved).toMatchObject({ locked: true, counters: 2 });
  });

  it("LSJ 19971002: choosing the current controller is a no-op and does not move a location equipment to another minion", () => {
    const t = disputeGame((s) => {
      find(s, "W").attached.push(perm("cat", "Catacombs"));
    });
    chooseAndPass(t, "terms:cat:Bob");
    expect(find(t.state, "W").attached.some((p) => p.card.id === "cat")).toBe(true);
    expect(
      t.state.eventLog.some((e) => e.type === "ControlChanged" && e.id === "cat"),
    ).toBe(false);
    expect(ids(t.engine).some((id) => id.startsWith("choice:Catacombs"))).toBe(false);
  });

  it("LSJ 20100129 / ANK 20191228 (G00158): cannot be played with no location in play", () => {
    const state = threeSeatGame();
    seatOf(state, "Alice").hand = [{ id: "dt", name: "Disputed Territory" }];
    expect(
      ids(new VtesEngine(state, testRegistry)).some((id) => id.startsWith("play:Disputed Territory")),
    ).toBe(false);
    seatOf(state, "Bob").permanents.push(perm("gm", "Garibaldi-Meucci Museum"));
    expect(
      ids(new VtesEngine(state, testRegistry)).some((id) => id.startsWith("play:Disputed Territory")),
    ).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Neonate Breach (101271)
// ---------------------------------------------------------------------------

describe("Neonate Breach (101271)", () => {
  function neonateGame(setup: (s: GameState) => void = () => {}): T {
    const state = threeSeatGame();
    seatOf(state, "Alice").hand = [{ id: "nb", name: "Neonate Breach" }];
    setup(state);
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  it("printed: choose one or more Methuselahs (self allowed); each burns 1, +3 with a ready capacity <= 4 vampire", () => {
    const t = neonateGame((s) => {
      find(s, "M").capacity = 3; // Bob has a ready young vampire
      seatOf(s, "Carol").minions.push(makeAlly("AL", "Carol", 2, { capacity: 1 }));
    });
    runTrace(t.engine, politicalTrace("play:Neonate Breach"));
    const terms = t.engine.decision()!.options.filter((o) => o.kind === "chooseTerms");
    expect(terms).toHaveLength(7); // every non-empty subset of the 3 seats
    expect(terms.some((o) => o.params["seats"] === "Alice")).toBe(true);
    expect(terms.some((o) => o.params["seats"] === "Bob,Carol")).toBe(true);
    t.engine.choose(terms.find((o) => o.params["seats"] === "Bob,Carol")!.id);
    runTrace(t.engine, [
      ["Alice", "vote:caller:for"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    // Bob burns 1 + 3 (small vampire); Carol only 1 (her ally is not a vampire).
    expect(t.state.seats.map((s) => s.pool)).toEqual([10, 6, 9]);
  });

  it("capacity rider counts ready vampires only, uses derived capacity, and adds +3 once per chosen seat", () => {
    function payForCapacity(
      capacity: number,
      torpor = false,
      attachedBonus = 0,
      extraYoung = false,
    ): number {
      const t = neonateGame((s) => {
        const m = find(s, "M");
        Object.assign(m, { capacity, inTorpor: torpor });
        if (attachedBonus !== 0) {
          m.attached.push({ card: { id: "b", name: "bonus" }, locked: false, usedThisPhase: false,
            statics: { capacityBonus: attachedBonus }, tags: [] });
        }
        if (extraYoung) s.seats[1]!.minions.push(makeMinion("M2", "Bob", { capacity: 2 }));
      });
      runTrace(t.engine, politicalTrace("play:Neonate Breach"));
      t.engine.choose("terms:Bob");
      runTrace(t.engine, [
        ["Alice", "vote:caller:for"],
        ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ]);
      return t.state.seats[1]!.pool;
    }
    expect(payForCapacity(4, false, 0, true)).toBe(6); // +3 once despite two young vampires
    expect(payForCapacity(5)).toBe(9); // too old
    expect(payForCapacity(5, false, -1)).toBe(6); // derived capacity 4
    expect(payForCapacity(3, true)).toBe(9); // torpor is not ready
  });

  it("failed referendum burns nobody", () => {
    const t = neonateGame();
    runTrace(t.engine, politicalTrace("play:Neonate Breach"));
    t.engine.choose("terms:Bob,Carol");
    runTrace(t.engine, [
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    driveToTurn(t.engine, t.state);
    expect(t.state.eventLog.find((e) => e.type === "ReferendumResolved")).toMatchObject({
      passed: false,
    });
    expect(t.state.seats.map((s) => s.pool)).toEqual([10, 10, 10]);
  });

  it("LSJ 20000309 (G00015): simultaneous ousts award prey VPs, only survivors gain the six pool", () => {
    const t = neonateGame((s) => {
      seatOf(s, "Bob").pool = 1;
      seatOf(s, "Carol").pool = 1;
    });
    runTrace(t.engine, politicalTrace("play:Neonate Breach"));
    t.engine.choose("terms:Bob,Carol");
    runTrace(t.engine, [
      ["Alice", "vote:caller:for"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    driveToTurn(t.engine, t.state);
    const [alice, bob, carol] = t.state.seats;
    expect(alice).toMatchObject({ ousted: false, victoryPoints: 2, pool: 16 });
    expect(bob).toMatchObject({ ousted: true, victoryPoints: 1, pool: 0 });
    expect(carol).toMatchObject({ ousted: true, victoryPoints: 0, pool: 0 });
  });
});
