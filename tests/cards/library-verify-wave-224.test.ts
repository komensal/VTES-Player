/** Wave 224 — Bloodform's superior timing and Monocle of Clarity's
 *  structured, truthful question/answer prompts. */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeAlly, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const ids = (engine: VtesEngine): string[] => engine.decision()?.options.map((o) => o.id) ?? [];
const minion = (state: GameState, id: string): MinionState => {
  const found = state.seats.flatMap((s) => s.minions).find((m) => m.id === id);
  if (!found) throw new Error(`missing minion ${id}`);
  return found;
};
const combat = (state: GameState): CombatFrame => {
  const found = state.frames.find((f) => f.kind === "combat");
  if (found?.kind !== "combat") throw new Error("missing combat");
  return found;
};
function equip(state: GameState, bearer: string, cardId: string, name: string): PermanentInPlay {
  const handler = testRegistry[name];
  if (!handler) throw new Error(`missing handler ${name}`);
  const entry: PermanentInPlay = {
    card: { id: cardId, name }, controller: minion(state, bearer).controller,
    locked: false, usedThisPhase: false,
    statics: handler.permanentStatics ?? {}, tags: handler.permanentTags ?? [],
  };
  minion(state, bearer).attached.push(entry);
  return entry;
}
function intoCombat(name = "Bloodform", bearer: "V1" | "M" = "V1", ally = false) {
  const state = threeSeatGame();
  const controller = bearer === "V1" ? "Alice" : "Bob";
  Object.assign(minion(state, bearer), { blood: 10, capacity: 10, disciplines: { vic: "superior" } });
  Object.assign(minion(state, bearer === "V1" ? "M" : "V1"), { blood: 10, capacity: 10 });
  if (ally) Object.assign(minion(state, "M"), makeAlly("M", "Bob", 10));
  state.seats.find((s) => s.id === controller)!.hand.push({ id: "bf", name });
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  return { state, engine };
}
function superiorPlayed() {
  const setup = intoCombat();
  runTrace(setup.engine, [
    ["Alice", "play:Bloodform:superior:V1:bf"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  return setup;
}
function passTo(engine: VtesEngine, predicate: () => boolean, preferred?: (options: string[]) => string | undefined): void {
  for (let i = 0; i < 120 && !predicate(); i++) {
    const dp = engine.decision();
    if (!dp) return;
    const options = dp.options.map((o) => o.id);
    const pick = preferred?.(options) ?? options.find((id) => id === "pass") ?? options[0]!;
    engine.choose(pick);
  }
  if (!predicate()) throw new Error(`did not reach expected decision; at ${engine.decision()?.window}`);
}

describe("Bloodform (100219)", () => {
  it("superior is offered before range and applies every printed rider; the unprinted [qui] mode does not exist", () => {
    const { state, engine } = superiorPlayed();
    const cf = combat(state);
    expect(cf.nonAggravatedShieldRound?.acting?.amount).toBeNull();
    expect(cf.cannotStrikeRound?.acting).toBe(true);
    expect(cf.pressesEndOnlyRound?.acting).toBe(1);
    expect(ids(engine)).not.toContain("play:Bloodform:basic:V1:bf");
    expect(testRegistry["Bloodform"]!.requiresDisciplines?.("basic")).toEqual(["vic"]);
    expect(testRegistry["Bloodform"]!.requiresDisciplines?.("superior")).toEqual(["vic"]);
  });

  it("superior is not offered after range; basic remains a strike against an ally", () => {
    const afterRange = intoCombat();
    combat(afterRange.state).step = "beforeStrikes";
    expect(ids(afterRange.engine).some((id) => id.startsWith("play:Bloodform:superior"))).toBe(false);

    const basic = intoCombat("Bloodform", "V1", true);
    expect(ids(basic.engine).some((id) => id.startsWith("play:Bloodform:basic"))).toBe(false);
    passTo(basic.engine, () => basic.engine.decision()?.window === "combat.chooseStrike");
    expect(ids(basic.engine)).toContain("play:Bloodform:basic:V1:bf");
  });

  it("LSJ 20010627: non-aggravated environmental damage is not inflicted", () => {
    const { state, engine } = superiorPlayed();
    engine.applyEnvironmentalDamage("V1", 3, false);
    expect(minion(state, "V1").blood).toBe(10);
    expect(state.eventLog.some((e) => e.type === "DamageInflicted" && e.minion === "V1")).toBe(false);
  });

  it("LSJ 20010629: immunity does not stop aggravated damage", () => {
    const { state, engine } = superiorPlayed();
    engine.applyEnvironmentalDamage("V1", 1, true);
    expect(state.eventLog.some((e) => e.type === "DamageInflicted" && e.minion === "V1" && e.aggravated)).toBe(true);
  });

  it("LSJ 20090304-1: even an unpreventable non-aggravated weapon packet inflicts no damage", () => {
    const setup = intoCombat("Bloodform", "M");
    equip(setup.state, "V1", "gun", ".44 Magnum");
    runTrace(setup.engine, [
      ["Alice", "pass"], ["Bob", "play:Bloodform:superior:M:bf"],
    ]);
    combat(setup.state).range = "long";
    passTo(setup.engine, () => setup.state.eventLog.some((e) => e.type === "StrikeChosen" && e.minion === "V1"),
      (options) => options.find((id) => id === "ability:.44 Magnum:gun:strike"));
    passTo(setup.engine, () => !setup.state.frames.some((f) => f.kind === "combat"));
    expect(minion(setup.state, "M").blood).toBe(10);
    expect(setup.state.eventLog.some((e) => e.type === "DamageMended" && e.minion === "M")).toBe(false);
  });

  it("LSJ 20010627 (7188.100219): immune means no damage even from an UNPREVENTABLE combat strike", () => {
    const struck = (immune: boolean): number => {
      const setup = intoCombat("Bloodform", "M");
      equip(setup.state, "V1", "coag", "Enhanced Coagulant");
      if (immune) runTrace(setup.engine, [["Alice", "pass"], ["Bob", "play:Bloodform:superior:M:bf"]]);
      passTo(setup.engine, () => setup.state.eventLog.some((e) => e.type === "StrikeChosen" && e.minion === "V1"),
        (options) => options.find((id) => id === "ability:Enhanced Coagulant:coag:strike"));
      passTo(setup.engine, () => !setup.state.frames.some((f) => f.kind === "combat"),
        (options) => options.find((id) => id === "strike:hand"));
      return minion(setup.state, "M").blood;
    };
    expect(struck(false)).toBe(7);
    expect(struck(true)).toBe(10);
  });

  it("LSJ 20001126: a vampire who cannot strike cannot use a strike weapon's maneuver", () => {
    const normal = intoCombat();
    equip(normal.state, "V1", "ak", "AK-47");
    const normalCf = combat(normal.state);
    normalCf.step = "range"; normalCf.awaiting = "acting"; normalCf.maneuverCredits.acting = 1;
    expect(ids(normal.engine)).toContain("ability:AK-47:ak:maneuver");

    const restricted = superiorPlayed();
    equip(restricted.state, "V1", "ak", "AK-47");
    const cf = combat(restricted.state);
    cf.step = "range"; cf.awaiting = "acting"; cf.maneuverCredits.acting = 1;
    expect(ids(restricted.engine)).not.toContain("ability:AK-47:ak:maneuver");
  });

  it("LSJ 19970814-2: additional strikes can be gained uselessly, but no strike can be declared", () => {
    const { state, engine } = superiorPlayed();
    minion(state, "V1").disciplines.cel = "superior";
    state.seats[0]!.hand.push({ id: "blur", name: "Blur" });
    for (let i = 0; i < 120 && engine.decision()?.window !== "combat.grantAdditionalStrikes"; i++) {
      const dp = engine.decision()!;
      if (dp.seat === "Alice" && dp.window === "combat.chooseStrike") {
        expect(dp.options.some((o) => o.id === "strike:hand")).toBe(false);
      }
      const options = dp.options.map((o) => o.id);
      const pick = dp.seat === "Bob" && options.includes("strike:hand")
        ? "strike:hand"
        : options.find((id) => id === "pass") ?? options[0]!;
      engine.choose(pick);
    }
    expect(engine.decision()?.window).toBe("combat.grantAdditionalStrikes");
    expect(ids(engine)).toContain("play:Blur:superior:V1:blur");
    expect(state.eventLog.some((e) => e.type === "StrikeChosen" && e.minion === "V1")).toBe(false);

    // LSJ 19970814-2: the useless additional strikes are gained but cannot
    // produce a strike. They must be spent without reopening chooseStrike
    // forever (the additional-strike sub-round loop that stalled self-play).
    runTrace(engine, [["Alice", "play:Blur:superior:V1:blur"]]);
    for (let i = 0; i < 120 && state.frames.some((f) => f.kind === "combat"); i++) {
      const dp = engine.decision();
      if (!dp) break;
      if (dp.window === "combat.chooseStrike") {
        expect(dp.options.some((o) => o.id === "strike:hand")).toBe(false);
      }
      const options = dp.options.map((o) => o.id);
      engine.choose(options.find((id) => id === "pass") ?? options[0]!);
    }
    expect(state.frames.some((f) => f.kind === "combat")).toBe(false);
    expect(state.eventLog.filter((e) => e.type === "StrikeChosen" && e.minion === "V1")).toHaveLength(0);
  });

  it("TOM 19960521: the optional press expires with this round", () => {
    const { state, engine } = superiorPlayed();
    const cf = combat(state);
    cf.step = "press"; cf.awaiting = "acting"; cf.willContinue = true; cf.presses.opposing = 1;
    expect(ids(engine)).toContain("press:end");
    expect(ids(engine)).not.toContain("press:continue");
    cf.willContinue = false;
    runTrace(engine, [["Alice", "pass"], ["Bob", "press:continue"]]);
    passTo(engine, () => cf.round === 2);
    expect(cf.round).toBe(2);
    expect(cf.pressesEndOnlyRound?.acting ?? 0).toBe(0);
  });
});

function monocleStart() {
  const state = threeSeatGame();
  const entry = equip(state, "V1", "monocle", "Monocle of Clarity");
  const turn = state.frames[0]!;
  if (turn.kind !== "turn") throw new Error("missing turn");
  turn.phase = "unlock"; turn.unlockDone = true; turn.unlockAbilitiesDone = false;
  const engine = new VtesEngine(state, testRegistry);
  return { state, engine, entry };
}
function monocleQuestion(code: string, target = "Bob") {
  const setup = monocleStart();
  runTrace(setup.engine, [
    ["Alice", `ability:Monocle of Clarity:monocle:ask:${target}`],
    ["Alice", `choice:Monocle of Clarity:monocle:question:${code}`],
  ]);
  return setup;
}

describe("Monocle of Clarity (101240)", () => {
  it("offers its once-per-unlock-phase ability only for a ready bearer on the controller's unlock phase", () => {
    const ready = monocleStart();
    expect(ids(ready.engine)).toContain("ability:Monocle of Clarity:monocle:ask:Bob");
    expect(ids(ready.engine)).toContain("ability:Monocle of Clarity:monocle:ask:Carol");

    const locked = monocleStart();
    minion(locked.state, "V1").locked = true;
    // A locked vampire is still in the ready region.
    expect(ids(locked.engine)).toContain("ability:Monocle of Clarity:monocle:ask:Bob");

    const torpor = monocleStart();
    minion(torpor.state, "V1").inTorpor = true;
    expect(ids(torpor.engine).some((id) => id.startsWith("ability:Monocle of Clarity"))).toBe(false);

    const otherTurn = monocleStart();
    const turn = otherTurn.state.frames[0]!;
    if (turn.kind === "turn") turn.seat = "Bob";
    expect(ids(otherTurn.engine).some((id) => id.startsWith("ability:Monocle of Clarity"))).toBe(false);
  });

  it("LSJ 20021122-4: a factual answer offers only the truthful YES", () => {
    const { engine } = monocleQuestion("pool", "Bob");
    expect(engine.decision()!.seat).toBe("Bob");
    expect(ids(engine)).toEqual(["choice:Monocle of Clarity:monocle:answer:yes"]);
  });

  it("LSJ 20021122-4: a factual answer offers only the truthful NO", () => {
    const { engine } = monocleQuestion("hand", "Carol");
    expect(engine.decision()!.seat).toBe("Carol");
    expect(ids(engine)).toEqual(["choice:Monocle of Clarity:monocle:answer:no"]);
  });

  it("LSJ 20030908: both seats receive the same explicit terms before the answer", () => {
    const asked = monocleStart();
    runTrace(asked.engine, [["Alice", "ability:Monocle of Clarity:monocle:ask:Bob"]]);
    const question = asked.engine.decision()!.options.find((o) => o.id.endsWith(":question:ready"))!;
    const wording = question.label;
    asked.engine.choose(question.id);
    const answer = asked.engine.decision()!.options[0]!;
    expect(answer.label).toContain(wording);
    expect(answer.label).toContain("at least one ready minion");
  });

  it("LSJ 20021121-3: deck contents may be answered inexactly, so YES and NO are both legal", () => {
    const { engine } = monocleQuestion("deckMaster");
    expect(ids(engine).sort()).toEqual([
      "choice:Monocle of Clarity:monocle:answer:no",
      "choice:Monocle of Clarity:monocle:answer:yes",
    ]);
  });

  it("PIB 20111213: choosing NO to the unverifiable deck question is legal and reveals no library card", () => {
    const { state, engine } = monocleQuestion("deckMaster");
    runTrace(engine, [["Bob", "choice:Monocle of Clarity:monocle:answer:no"]]);
    expect(state.eventLog.some((e) => e.type === "MonocleAnswered" && e.answer === "no")).toBe(true);
    expect(state.eventLog.some((e) => e.type === "CardsRevealed")).toBe(false);
  });

  it("LSJ 20021121-4: the public log identifies the Monocle, question and answer", () => {
    const { state, engine } = monocleQuestion("ready");
    runTrace(engine, [["Bob", "choice:Monocle of Clarity:monocle:answer:yes"]]);
    const event = state.eventLog.find((e) => e.type === "MonocleAnswered");
    expect(event).toMatchObject({ cardId: "monocle", asker: "Alice", answerer: "Bob", answer: "yes" });
    expect(event?.type === "MonocleAnswered" && event.question).toContain("ready minion");
  });

  it("LSJ 20021212: a conjunction is answered as one whole question", () => {
    const yes = monocleQuestion("poolAndHand");
    expect(ids(yes.engine)).toEqual(["choice:Monocle of Clarity:monocle:answer:yes"]);
    const no = monocleStart();
    runTrace(no.engine, [
      ["Alice", "ability:Monocle of Clarity:monocle:ask:Carol"],
      ["Alice", "choice:Monocle of Clarity:monocle:question:poolAndHand"],
    ]);
    expect(ids(no.engine)).toEqual(["choice:Monocle of Clarity:monocle:answer:no"]);
  });

  it("a future answer is non-binding and the Monocle cannot be used twice in the phase", () => {
    const { state, engine, entry } = monocleQuestion("futureBleed");
    expect(ids(engine).sort()).toEqual([
      "choice:Monocle of Clarity:monocle:answer:no",
      "choice:Monocle of Clarity:monocle:answer:yes",
    ]);
    expect(engine.decision()!.options[0]!.label).toContain("not binding");
    runTrace(engine, [["Bob", "choice:Monocle of Clarity:monocle:answer:yes"]]);
    expect(entry.usedThisPhase).toBe(true);
    expect(ids(engine).some((id) => id.startsWith("ability:Monocle of Clarity"))).toBe(false);
    expect(state.eventLog.some((e) => e.type === "MonocleAnswered" && e.answer === "yes")).toBe(true);
  });
});
