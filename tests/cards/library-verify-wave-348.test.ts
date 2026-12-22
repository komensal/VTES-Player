/**
 * Verification wave 348 — Enkil Cog's out-of-turn action
 * (docs/enkil-cog-design.md).
 *
 * Printed: "Put this card on this vampire. This vampire gets +1 bleed. During
 * any Methuselah's minion phase, this vampire can lock this card to take an
 * action."
 * Rulings: LSJ 20081213-1 / ANK 20210124 — "If locked to take an action and
 * the action is canceled as it is played (not if it is canceled after) it
 * stays locked and the minion can choose to take an action again or let the
 * Cog effect be lost."
 */
import { describe, expect, it } from "vitest";
import type { DecisionPoint, GameState, MinionState, PermanentInPlay, SeatId } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { importCryptCard } from "../../src/ui/cardinfo.ts";
import { testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type Opt = DecisionPoint["options"][number];

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
const seatOf = (state: GameState, id: SeatId) => state.seats.find((s) => s.id === id)!;
const ids = (engine: VtesEngine): string[] => engine.decision()?.options.map((o) => o.id) ?? [];
function passivePick(dp: DecisionPoint): Opt | undefined {
  return (
    dp.options.find((o) => o.id === "pass") ??
    dp.options.find((o) => o.id === "end") ??
    dp.options.find((o) => o.id === "press:end") ??
    dp.options.find((o) => o.id.startsWith("strike:hand")) ??
    dp.options[0]
  );
}
function advance(engine: VtesEngine, pred: (dp: DecisionPoint) => boolean, limit = 300): DecisionPoint {
  const hist: string[] = [];
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) throw new Error(`engine ended; history: ${hist.join(" | ")}`);
    hist.push(`${dp.window}/${dp.seat}/${dp.options.map((o) => o.id).join(",")}`);
    if (hist.length > 6) hist.shift();
    if (pred(dp)) return dp;
    engine.choose(passivePick(dp)!.id);
  }
  throw new Error(`advance limit; history: ${hist.join(" | ")}`);
}
function cogEntry(controller: SeatId, over: Partial<PermanentInPlay> = {}): PermanentInPlay {
  return {
    card: { id: "cog", name: "Enkil Cog" },
    controller,
    owner: controller,
    locked: false,
    usedThisPhase: false,
    statics: { ...(testRegistry["Enkil Cog"]!.permanentStatics ?? {}) },
    tags: ["enkilCog"],
    ...over,
  };
}
function turnFrame(state: GameState) {
  const tf = state.frames.find((f) => f.kind === "turn");
  if (tf?.kind !== "turn") throw new Error("no turn frame");
  return tf;
}
/** Alice's V1 carries the Cog; run to the point where Bob (turn seat) ends
 *  his minion phase, so the out-of-turn queue reaches Alice. */
function setup(over: { cog?: boolean; locked?: boolean; vLocked?: boolean } = {}) {
  const state = threeSeatGame();
  const v1 = find(state, "V1");
  Object.assign(v1, { capacity: 10, blood: 5 });
  if (over.cog !== false) v1.attached.push(cogEntry("Alice", { locked: over.locked === true }));
  const engine = new VtesEngine(state, testRegistry);
  advance(engine, (d) => turnFrame(state).seat === "Bob" && turnFrame(state).phase === "minion" && d.seat === "Bob");
  if (over.vLocked) v1.locked = true;
  engine.choose("end");
  return { state, v1, engine };
}
const lockId = "act:Enkil Cog:cog:lock:V1";

describe("Enkil Cog: lock to take an action in another Methuselah's minion phase", () => {
  it("offers Alice the lock after Bob's own minion phase; locking the Cog then offers V1's ordinary actions", () => {
    const { state, v1, engine } = setup();
    const dp = engine.decision()!;
    expect(dp.seat).toBe("Alice");
    expect(dp.options.map((o) => o.id)).toContain(lockId);
    // Only the lock (and end) before locking: the action itself is not yet offered.
    expect(ids(engine)).not.toContain("bleed:V1");
    engine.choose(lockId);
    const cog = v1.attached.find((p) => p.card.id === "cog")!;
    expect(cog.locked).toBe(true);
    expect(engine.decision()!.seat).toBe("Alice");
    expect(ids(engine)).toContain("bleed:V1");
    expect(ids(engine)).not.toContain(lockId);
    expect(turnFrame(state).cogPermits).toEqual([{ seat: "Alice", minion: "V1", cardId: "cog" }]);
  });

  it("the action taken is a real one: V1 bleeds her prey and locks; the permit is spent", () => {
    const { state, v1, engine } = setup();
    engine.choose(lockId);
    const preyPool = seatOf(state, "Bob").pool;
    engine.choose("bleed:V1");
    advance(engine, (d) => d.seat === "Alice" && d.window === "turn.minion" && state.frames.every((f) => f.kind === "turn"));
    expect(v1.locked).toBe(true);
    expect(seatOf(state, "Bob").pool).toBeLessThan(preyPool); // the bleed happened
    expect(turnFrame(state).cogPermits ?? []).toEqual([]);
    expect(ids(engine)).not.toContain("bleed:V1");
    expect(ids(engine)).not.toContain(lockId);
  });

  it("negative space: no Cog, a locked Cog, or a locked vampire is offered nothing", () => {
    const none = setup({ cog: false });
    expect(none.engine.decision()!.seat).not.toBe("Alice");

    const lockedCog = setup({ locked: true });
    expect(lockedCog.engine.decision()!.seat).not.toBe("Alice");

    const lockedVamp = setup({ vLocked: true });
    expect(lockedVamp.engine.decision()!.seat).not.toBe("Alice");
  });

  it("not offered on the Cog owner's own turn (it gives nothing there)", () => {
    const state = threeSeatGame();
    const v1 = find(state, "V1");
    Object.assign(v1, { capacity: 10, blood: 5 });
    v1.attached.push(cogEntry("Alice"));
    const engine = new VtesEngine(state, testRegistry);
    advance(engine, (d) => turnFrame(state).seat === "Alice" && turnFrame(state).phase === "minion" && d.seat === "Alice");
    expect(ids(engine).some((i) => i.startsWith("act:Enkil Cog"))).toBe(false);
  });

  it("declining ('end') after Bob's phase simply moves on, the Cog stays unlocked", () => {
    const { v1, engine } = setup();
    engine.choose("end");
    expect(v1.attached.find((p) => p.card.id === "cog")!.locked).toBe(false);
    expect(engine.decision()!.seat).not.toBe("Alice");
  });
});

describe("LSJ 20081213-1 / ANK 20210124: an action canceled as it is played keeps the effect", () => {
  function sakuraSetup() {
    const state = threeSeatGame();
    const v1 = find(state, "V1");
    const imp = importCryptCard(201771);
    const entry = testRegistry[imp.name]!.cryptEntry!();
    Object.assign(v1, {
      name: imp.name, clan: imp.clan, capacity: imp.capacity, blood: imp.capacity,
      disciplines: { ...imp.disciplines }, sect: imp.sect, title: imp.title,
    });
    if (imp.path !== undefined) v1.path = imp.path;
    v1.attached.push({
      card: { id: v1.id, name: imp.name }, controller: "Alice", owner: "Alice", locked: false,
      usedThisPhase: false, statics: entry.statics, tags: entry.tags,
    });
    v1.attached.push(cogEntry("Alice"));
    seatOf(state, "Alice").hand.push({ id: "dod", name: "Dance of the Dead" });
    seatOf(state, "Carol").hand.push({ id: "di", name: "Direct Intervention" });
    const engine = new VtesEngine(state, testRegistry);
    advance(engine, (d) => turnFrame(state).seat === "Bob" && turnFrame(state).phase === "minion" && d.seat === "Bob");
    engine.choose("end");
    return { state, v1, engine };
  }

  it("cancel as played: the Cog stays locked, V1 stays unlocked and may take an action again; the effect is spent only by a resolved action", () => {
    const { state, v1, engine } = sakuraSetup();
    engine.choose(lockId);
    const play = ids(engine).find((o) => o.startsWith("play:Dance of the Dead:"));
    expect(play).toBeDefined();
    engine.choose(play!);
    advance(engine, (d) => d.seat === "Carol" && d.options.some((o) => o.id.startsWith("play:Direct Intervention:")));
    engine.choose(ids(engine).find((o) => o.startsWith("play:Direct Intervention:"))!);
    advance(engine, (d) => d.seat === "Alice" && d.window === "turn.minion" && state.frames.every((f) => f.kind === "turn"));
    expect(v1.attached.find((p) => p.card.id === "cog")!.locked).toBe(true);
    expect(turnFrame(state).cogPermits).toEqual([{ seat: "Alice", minion: "V1", cardId: "cog" }]);
    expect(v1.locked).toBe(false);
    // …and the minion can choose to take an action again.
    expect(ids(engine)).toContain("bleed:V1");
    // Control: an action that RESOLVES spends the effect (a second action is not offered).
    engine.choose("bleed:V1");
    advance(engine, (d) => d.seat === "Alice" && d.window === "turn.minion" && state.frames.every((f) => f.kind === "turn"));
    expect(turnFrame(state).cogPermits ?? []).toEqual([]);
    expect(ids(engine)).not.toContain("bleed:V1");
  });
});

describe("LSJ 20081213-1: canceled AFTER it was announced (not as played) the effect is spent", () => {
  it("Tangle Atropos' Hand cancels the bleed: V1 is unlocked again, the Cog stays locked, and no second action is offered", () => {
    const state = threeSeatGame();
    const v1 = find(state, "V1");
    Object.assign(v1, { capacity: 10, blood: 5, disciplines: { pot: "basic" } });
    v1.attached.push(cogEntry("Alice"));
    seatOf(state, "Alice").hand.push({ id: "tang", name: "Tangle Atropos' Hand" });
    const engine = new VtesEngine(state, testRegistry);
    advance(engine, (d) => turnFrame(state).seat === "Bob" && turnFrame(state).phase === "minion" && d.seat === "Bob");
    engine.choose("end");
    engine.choose(lockId);
    engine.choose("bleed:V1");
    // Bob blocks; Alice answers the block attempt with Tangle [pot].
    for (let i = 0; i < 40; i++) {
      const d = engine.decision()!;
      const tangle = d.seat === "Alice" ? d.options.find((o) => o.id.startsWith("play:Tangle Atropos' Hand:basic:V1")) : undefined;
      if (tangle) { engine.choose(tangle.id); break; }
      const block = d.seat === "Bob" ? d.options.find((o) => o.id.startsWith("block:")) : undefined;
      engine.choose((block ?? passivePick(d)!).id);
    }
    advance(engine, (d) => d.seat === "Alice" && d.window === "turn.minion" && state.frames.every((f) => f.kind === "turn"));
    expect(state.eventLog.some((e) => e.type === "ActionResolved" || e.type === "ActionAnnounced")).toBe(true);
    expect(v1.locked).toBe(false);
    expect(v1.attached.find((p) => p.card.id === "cog")!.locked).toBe(true);
    expect(turnFrame(state).cogPermits ?? []).toEqual([]);
    expect(ids(engine)).not.toContain("bleed:V1");
    expect(ids(engine)).not.toContain(lockId);
  });
});
