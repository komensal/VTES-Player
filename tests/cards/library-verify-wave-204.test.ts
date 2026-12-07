import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { currentIntercept, currentStealth } from "../../src/engine/index.ts";
import { makeAlly, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function game() {
  const state = threeSeatGame();
  const actor = state.seats[0]!.minions[0]!;
  Object.assign(actor, { blood: 5, capacity: 7, locked: false });
  const wolf = makeAlly("wolf", "Alice", 3, { cannotActThisTurn: true });
  wolf.attached.push({ card: { id: "wolf", name: "Test Werewolf" }, locked: false, usedThisPhase: false, statics: {}, tags: ["werewolf"] });
  state.seats[0]!.minions.push(wolf);
  state.seats[0]!.hand.push({ id: "abom", name: "Abomination" });
  const engine = new VtesEngine(state, testRegistry);
  engine.choose("play:Abomination:basic:V1:wolf:3:abom");
  for (let i = 0; i < 40 && state.frames.some((f) => f.kind === "action" || f.kind === "cardPlay"); i++) {
    engine.choose(engine.decision()!.options.find((o) => o.id === "pass")!.id);
  }
  return { state, engine };
}
const ash = (s: GameState) => s.seats[0]!.ashHeap ?? [];

describe("Abomination ruling ids (wave 204)", () => {
  it("LSJ 20020115: burned, it is a plain action card in the ash heap, not a vampire", () => {
    const { state, engine } = game();
    engine.burnMinion("abom");
    const cards = ash(state).filter((c) => c.name === "Abomination");
    expect(cards.length).toBe(1);
    expect(cards.some((c) => c.crypt === true || c.burntVampire !== undefined)).toBe(false);
    expect(state.seats[0]!.crypt.some((c: MinionState) => c.id === "abom")).toBe(false);
  });

  it("RTR 20180303: a werewolf recruited this same turn can be burned to play it", () => {
    const state = threeSeatGame();
    const wolf = makeAlly("wolf", "Alice", 3, { cannotActThisTurn: true });
    wolf.attached.push({ card: { id: "wolf", name: "Test Werewolf" }, locked: false, usedThisPhase: false, statics: {}, tags: ["werewolf"] });
    state.seats[0]!.minions.push(wolf);
    Object.assign(state.seats[0]!.minions[0]!, { blood: 5, capacity: 7, locked: false });
    state.seats[0]!.hand.push({ id: "abom", name: "Abomination" });
    const engine = new VtesEngine(state, testRegistry);
    expect(wolf.cannotActThisTurn).toBe(true); // recruited this turn
    expect(engine.decision()!.options.some((o) => o.id === "play:Abomination:basic:V1:wolf:3:abom")).toBe(true);
    // negative: a locked recruit is still refused
    wolf.locked = true;
    expect(engine.decision()!.options.some((o) => o.id.startsWith("play:Abomination:"))).toBe(false);
  });

  it("LSJ 20020115: not a vampire in the ash heap (negative: it is a vampire while in play)", () => {
    const { state, engine } = game();
    expect(state.seats[0]!.minions.find((m) => m.id === "abom")!.kind).toBe("vampire");
    engine.burnMinion("abom");
    const cards = ash(state).filter((c) => c.name === "Abomination");
    expect(cards.length).toBe(1);
    expect(cards.some((c) => c.crypt === true || c.burntVampire !== undefined)).toBe(false);
    expect(state.seats[0]!.crypt.some((c: MinionState) => c.id === "abom")).toBe(false);
  });

  it("RTR 19990712: moved to the uncontrolled region it stays a vampire and can be influenced", () => {
    const { state, engine } = game();
    const token = state.seats[0]!.minions.find((m) => m.id === "abom")!;
    engine.emit({ type: "MovedToUncontrolled", seat: "Alice", minion: "abom" });
    const u = state.seats[0]!.uncontrolled.find((x) => x.card.id === "abom")!;
    expect(u.card.kind).toBe("vampire");
    expect(token.actionCard).toBe(true);
    u.counters = 4;
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("no turn");
    tf.phase = "influence"; tf.transfersLeft = 0;
    const opt = engine.decision()!.options.find((o) => o.id === "inf:out:abom");
    expect(opt).toBeDefined();
    engine.choose("inf:out:abom");
    expect(state.seats[0]!.minions.some((m) => m.id === "abom")).toBe(true);
    expect(state.seats[0]!.uncontrolled.some((x) => x.card.id === "abom")).toBe(false);
  });

  it("LSJ 20041201-2: put into the crypt, it is burned instead (ash heap, not crypt)", () => {
    const { state, engine } = game();
    engine.emit({ type: "MovedToUncontrolled", seat: "Alice", minion: "abom" });
    const crypt = state.seats[0]!.crypt.length;
    engine.emit({ type: "UncontrolledReturnedToCrypt", seat: "Alice", minion: "abom" });
    expect(state.seats[0]!.crypt.length).toBe(crypt);
    expect(state.seats[0]!.crypt.some((c: MinionState) => c.id === "abom")).toBe(false);
    expect(ash(state).filter((c) => c.name === "Abomination" && !c.burntVampire).length).toBe(1);
    expect(state.seats[0]!.uncontrolled.some((x) => x.card.id === "abom")).toBe(false);
  });

  it("PIB 20121028: the additional strike is mandatory (not optional)", () => {
    const { state, engine } = game();
    const token = state.seats[0]!.minions.find((m) => m.id === "abom")!;
    expect(token.attached.find((a) => a.card.id === "abom")!.statics.additionalStrikesPerRound).toBe(1);
    engine.choose("bleed:abom");
    for (let i = 0; i < 30 && !state.frames.some((f) => f.kind === "combat"); i++) {
      const dp = engine.decision()!;
      engine.choose((dp.options.find((o) => o.id === "block:M") ?? dp.options.find((o) => o.id === "pass")!).id);
    }
    const cf = state.frames.find((f) => f.kind === "combat");
    if (cf?.kind !== "combat") throw new Error("no combat");
    expect(cf.additionalStrikes.acting).toBe(1);
    expect(cf.optionalAdditionalStrike?.acting ?? false).toBe(false);
    // negative: the defender (not Abomination) gets no free additional strike
    expect(cf.additionalStrikes.opposing).toBe(0);
  });
});

describe("Ahrimane Protectorate (wave 204 assertions)", () => {
  const CARD = "Ahrimane Protectorate";
  function inPlay(engine: VtesEngine) {
    engine.putPermanentInPlay({ card: { id: "ap", name: CARD }, seat: "Alice", controller: "Alice", attachTo: null, statics: {}, tags: [CARD] });
  }
  function forestBoard(owner: 0 | 2) {
    const state = threeSeatGame();
    const tf = state.frames[0]!;
    if (tf.kind === "turn") tf.seat = "Bob";
    state.seats[owner]!.permanents.push({ card: { id: "fs", name: "Forest of Shadows" }, locked: false, usedThisPhase: false, statics: {}, tags: ["location"] });
    const engine = new VtesEngine(state, testRegistry);
    inPlay(engine);
    return { state, engine };
  }
  function walk(engine: VtesEngine, id: string) {
    for (let i = 0; i < 16; i++) {
      const dp = engine.decision();
      if (!dp) return false;
      if (dp.options.some((o) => o.id === id)) return true;
      const pass = dp.options.find((o) => o.id === "pass");
      if (!pass) return false;
      engine.choose(pass.id);
    }
    return false;
  }

  it("burns to fail an action directed at a location you control", () => {
    const { state, engine } = forestBoard(0);
    engine.choose("act:Forest of Shadows:fs:burn:W");
    expect(walk(engine, `ability:${CARD}:ap:fail`)).toBe(true);
    engine.choose(`ability:${CARD}:ap:fail`);
    expect(state.frames.some((f) => f.kind === "action")).toBe(false);
    expect(state.seats[0]!.permanents.some((e) => e.card.id === "ap")).toBe(false);
    expect(state.seats[0]!.permanents.some((e) => e.card.id === "fs")).toBe(true); // the location survives
  });

  it("does not fail an action directed at another Methuselah's location", () => {
    const { engine } = forestBoard(2);
    engine.choose("act:Forest of Shadows:fs:burn:W");
    expect(walk(engine, `ability:${CARD}:ap:fail`)).toBe(false);
  });

  it("is Unique: a second copy cannot be played while one is in play", () => {
    const state = threeSeatGame();
    Object.assign(state.seats[0]!.minions[0]!, { clan: "Ahrimane", blood: 3 });
    state.seats[0]!.hand.push({ id: "ap2", name: CARD });
    const engine = new VtesEngine(state, testRegistry);
    expect(engine.decision()!.options.some((o) => o.kind === "playCard" && o.card === "ap2")).toBe(true);
    inPlay(engine);
    expect(engine.decision()!.options.some((o) => o.kind === "playCard" && o.card === "ap2")).toBe(false);
  });

  it("gives +1 intercept only to an Ahrimane, not to another clan", () => {
    const state = threeSeatGame();
    state.seats[0]!.minions[0]!.clan = "Brujah";
    const tf = state.frames[0]!;
    if (tf.kind === "turn") tf.seat = "Carol";
    state.seats[2]!.minions[0]!.attached.push({ card: { id: "st", name: "Test Stealth" }, locked: false, usedThisPhase: false, statics: { stealth: 1 }, tags: [] });
    const engine = new VtesEngine(state, testRegistry);
    inPlay(engine);
    runTrace(engine, [["Carol", "bleed:N"], ["Carol", "pass"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    expect(engine.decision()!.options.some((o) => o.id.startsWith(`ability:${CARD}:ap:intercept`))).toBe(false);
    void currentIntercept;
  });

  it("the unlock may be declined, and is offered once (no blood burned)", () => {
    const state = threeSeatGame();
    const actor = state.seats[0]!.minions[0]!;
    Object.assign(actor, { clan: "Ahrimane", blood: 3 });
    state.seats[0]!.hand.push({ id: "ap", name: CARD });
    const engine = new VtesEngine(state, testRegistry);
    const play = engine.decision()!.options.find((o) => o.kind === "playCard" && o.card === "ap")!;
    runTrace(engine, [
      ["Alice", play.id],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    const dp = engine.decision()!;
    const ids = dp.options.map((o) => o.id);
    expect(ids).toContain(`choice:${CARD}:ap:unlockAfterResolution:yes`);
    expect(ids).toContain("pass"); // declining
    engine.choose("pass");
    expect(actor.blood).toBe(3);
    expect(actor.locked).toBe(true);
    expect(engine.decision()?.options.some((o) => o.id.includes("unlockAfterResolution"))).toBe(false);
    void currentStealth;
  });
});
