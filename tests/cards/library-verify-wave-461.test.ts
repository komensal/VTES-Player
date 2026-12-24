/**
 * Wave 461 — ruling-named tests for The Embrace (G00054: LSJ 20020115,
 * RTR 19990712, LSJ 20041201-2), Ennoia's Theater (ANK 20190203,
 * RTR 20180303) and Emergency Preparations (G00058 / G00155 cancel rulings).
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (s: GameState, id: string): MinionState | undefined =>
  s.seats.flatMap((x) => x.minions).find((m) => m.id === id);
const seat = (s: GameState, id: string) => s.seats.find((x) => x.id === id)!;
const opts = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];

function walkTo(engine: VtesEngine, prefix: string): boolean {
  for (let i = 0; i < 40; i++) {
    const dp = engine.decision();
    if (!dp) return false;
    if (dp.options.some((o) => o.id.startsWith(prefix))) return true;
    engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
  }
  return false;
}

function embrace() {
  const state = threeSeatGame();
  Object.assign(find(state, "V1")!, { capacity: 6, blood: 5, clan: "Toreador", sect: "camarilla" });
  seat(state, "Alice").hand.push({ id: "em", name: "The Embrace" });
  seat(state, "Alice").library = [{ id: "filler", name: "Conditioning" }, { id: "l1", name: "Celerity" }];
  const engine = new VtesEngine(state, testRegistry);
  expect(walkTo(engine, "play:The Embrace")).toBe(true);
  runTrace(engine, [["Alice", opts(engine).find((o) => o.startsWith("play:The Embrace"))!]]);
  for (let i = 0; i < 30; i++) {
    if (!state.frames.some((f) => f.kind === "action" || f.kind === "cardPlay")) break;
    const dp = engine.decision();
    if (!dp || dp.window === "choice") break;
    engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
  }
  return { state, engine };
}

describe("The Embrace rulings (G00054)", () => {
  it("LSJ 20020115: the card in play is a vampire, and is not in the ash heap", () => {
    const { state } = embrace();
    expect(find(state, "em")!.kind).toBe("vampire");
    expect(seat(state, "Alice").ashHeap?.some((c) => c.id === "em") ?? false).toBe(false);
  });

  it("RTR 19990712: moved to the uncontrolled region it stays a vampire and can be influenced", () => {
    const { state, engine } = embrace();
    engine.emit({ type: "MovedToUncontrolled", seat: "Alice", minion: "em" });
    const u = seat(state, "Alice").uncontrolled.find((x) => x.card.id === "em");
    expect(u).toBeDefined();
    expect(u!.card.kind).toBe("vampire");
    expect(find(state, "em")).toBeUndefined();
    u!.counters = 1;
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("no turn");
    tf.phase = "influence";
    tf.transfersLeft = 0;
    expect(opts(engine)).toContain("inf:out:em");
    engine.choose("inf:out:em");
    expect(find(state, "em")).toBeDefined();
  });

  it("LSJ 20041201-2: it would go to the crypt — it is burned instead, and is non-unique", () => {
    const { state, engine } = embrace();
    expect(find(state, "em")!.nonUnique).toBe(true);
    const crypt = seat(state, "Alice").crypt.length;
    engine.burnMinion("em");
    expect(find(state, "em")).toBeUndefined();
    expect(seat(state, "Alice").crypt.length).toBe(crypt);
    // Positive control: the same card before it was played was not in the crypt either.
    expect(seat(state, "Alice").crypt.some((c) => c.id === "em")).toBe(false);
  });
});

function inPlay(id: string, name: string, controller: string): PermanentInPlay {
  const h = testRegistry[name];
  if (!h) throw new Error(`no handler for ${name}`);
  return {
    card: { id, name },
    locked: false,
    usedThisPhase: false,
    statics: { ...(h.permanentStatics ?? {}) },
    tags: [...(h.permanentTags ?? [])],
    controller,
  };
}

describe("Ennoia's Theater rulings", () => {
  function mk(clan: string, transfers = 1) {
    const state = threeSeatGame();
    find(state, "V1")!.clan = clan;
    seat(state, "Alice").permanents.push(inPlay("et", "Ennoia's Theater", "Alice"));
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("no turn");
    tf.phase = "influence";
    tf.transfersLeft = transfers;
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  it("ANK 20190203: Gangrel antitribu alone satisfies the clan requirement (and Ventrue does not)", () => {
    const play = (clan: string) => {
      const state = threeSeatGame();
      const tf = state.frames[0]!;
      if (tf.kind === "turn") {
        tf.phase = "master";
        tf.masterActionsLeft = 1;
      }
      find(state, "V1")!.clan = clan;
      seat(state, "Alice").hand.push({ id: "et", name: "Ennoia's Theater" });
      return opts(new VtesEngine(state, testRegistry)).some((i) => i.startsWith("play:Ennoia's Theater"));
    };
    expect(play("Ventrue")).toBe(false);
    expect(play("Gangrel")).toBe(true);
    expect(play("Gangrel antitribu")).toBe(true);
  });

  it("RTR 20180303: the additional transfer can be taken at any moment of the influence phase", () => {
    // After spending the printed transfer down to 0, the lock still adds one.
    const { state, engine } = mk("Gangrel", 0);
    expect(opts(engine)).toContain("ability:Ennoia's Theater:et:gaintransfers");
    runTrace(engine, [["Alice", "ability:Ennoia's Theater:et:gaintransfers"]]);
    const tf = state.frames[0]!;
    expect(tf.kind === "turn" && tf.transfersLeft).toBe(1);
  });

  it("the transfer lock is not offered outside the influence phase (negative control)", () => {
    const { state, engine } = mk("Gangrel", 1);
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("no turn");
    tf.phase = "master";
    expect(opts(engine)).not.toContain("ability:Ennoia's Theater:et:gaintransfers");
    tf.phase = "influence";
    expect(opts(new VtesEngine(state, testRegistry))).toContain("ability:Ennoia's Theater:et:gaintransfers");
  });
});

// Emergency Preparations: the cancel rulings G00058 (LSJ 20061207, LSJ 20061013,
// LSJ 20080630, LSJ 20011023, LSJ 19980212, LSJ 20030224, LSJ 20060106) and
// G00155 (ANK 20260216) are shared cancel machinery; the card adds no code for
// them (it is built on outOfTurnCancel). ANK 20190104 (a canceled card is still
// played) and ANK 20260216 (its cost is still paid) are pinned in
// out-of-turn-cancels.test.ts. The remaining ids are covered per card in
// library-verify-wave-182/246/254/349/350 against the same machinery.
// LSJ 20061207: not applicable — no Emergency Preparations-specific code path.
// LSJ 20080630: not applicable — Emergency Preparations only cancels events, which have no "do not replace until" clause.
