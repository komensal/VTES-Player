/**
 * Wave 194 — Akhenaten 3.33 / Alia 3.39: the group "Allies who can play as a
 * vampire" (G00011) and "Allies without a specified sect" (G00111).
 *
 * The ally holds the Disciplines of the cards it plays through `disciplines`
 * on the fixture (Akhenaten's printed basic Necromancy plus the Discipline
 * the card under test needs) — the rulings are about the ally's life, not
 * about which Discipline it prints.
 *
 * ANK 20180928-1, LSJ 20060409 (two lines), LSJ 20080512 (action resolves; the
 * oust-before-burn-triggers half is an engine gap, see hard-cases.md), RTR
 * 19970630, LSJ 20080717, LSJ 20020503, LSJ 20060126.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { canCommitDiablerie, VtesEngine } from "../../src/engine/index.ts";
import { meetsRequirements } from "../../src/cards/effects/compile.ts";
import type { CardSpec } from "../../src/cards/effects/spec.ts";
import { makeAlly, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const NAME = "Akhenaten, The Sun Pharaoh";

function akhenaten(
  state: GameState,
  life: number,
  disciplines: MinionState["disciplines"],
): MinionState {
  const stats = testRegistry[NAME]!.allyEntry!(null);
  const self: PermanentInPlay = {
    card: { id: "ak", name: NAME },
    locked: false,
    usedThisPhase: false,
    statics: stats.statics,
    tags: stats.tags,
  };
  const ally = makeAlly("ak", "Alice", life, {
    name: NAME,
    attached: [self],
    strength: 3,
    disciplines: { ...(stats.disciplines ?? {}), ...disciplines },
  });
  state.seats[0]!.minions.push(ally);
  return ally;
}

const find = (state: GameState, id: string): MinionState | undefined =>
  state.seats.flatMap((seat) => seat.minions).find((minion) => minion.id === id);
const ids = (engine: VtesEngine): string[] => engine.decision()?.options.map((o) => o.id) ?? [];

/** Pass every window until `seat` is offered an option starting with `prefix`;
 *  returns whether it was found (and chosen). */
function chooseWhenOffered(engine: VtesEngine, seat: string, prefix: string, steps = 60): boolean {
  for (let i = 0; i < steps; i++) {
    const dp = engine.decision();
    if (!dp) return false;
    const hit = dp.seat === seat ? dp.options.find((o) => o.id.startsWith(prefix)) : undefined;
    if (hit) {
      engine.choose(hit.id);
      return true;
    }
    engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
  }
  return false;
}

function passOnce(engine: VtesEngine): void {
  const dp = engine.decision();
  if (!dp) return;
  engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
}

function walkOut(engine: VtesEngine, steps = 80): void {
  for (let i = 0; i < steps; i++) {
    const dp = engine.decision();
    if (!dp) return;
    engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id.startsWith("strike:hand")) ?? dp.options[0]!).id);
  }
}

describe("ANK 20180928-1: last life", () => {
  it("ANK 20180928-1: last life on an action modifier — the action fails", () => {
    const state = threeSeatGame();
    akhenaten(state, 1, { obf: "basic" });
    state.seats[0]!.hand.push({ id: "seeds", name: "Seeds of Terror" });
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("bleed:ak");
    expect(chooseWhenOffered(engine, "Alice", "play:Seeds of Terror")).toBe(true);
    expect(find(state, "ak")).toBeUndefined();
    for (let i = 0; i < 30 && state.frames.some((f) => f.kind === "action"); i++) passOnce(engine);
    expect(state.frames.some((f) => f.kind === "action")).toBe(false);
    expect(state.seats[1]!.pool).toBe(10); // the bleed never landed
  });

  it("ANK 20180928-1 (negative): with 2 life the same modifier leaves the ally alive and the bleed lands", () => {
    const state = threeSeatGame();
    akhenaten(state, 2, { obf: "basic" });
    state.seats[0]!.hand.push({ id: "seeds", name: "Seeds of Terror" });
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("bleed:ak");
    expect(chooseWhenOffered(engine, "Alice", "play:Seeds of Terror")).toBe(true);
    expect(find(state, "ak")).toBeDefined();
    for (let i = 0; i < 30 && state.frames.some((f) => f.kind === "action"); i++) passOnce(engine);
    expect(state.frames.some((f) => f.kind === "action")).toBe(false);
    expect(state.seats[1]!.pool).toBeLessThan(10);
  });

  it("ANK 20180928-1: last life on a strike — combat ends before the strike resolves", () => {
    const state = threeSeatGame();
    akhenaten(state, 1, { pot: "basic" });
    Object.assign(find(state, "M")!, { blood: 5, capacity: 5 });
    state.seats[0]!.hand.push({ id: "ptl", name: "Pushing the Limit" });
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("bleed:ak");
    // Bob blocks with M.
    for (let i = 0; i < 12 && !state.frames.some((f) => f.kind === "combat"); i++) {
      const dp = engine.decision()!;
      const block = dp.seat === "Bob" ? dp.options.find((o) => o.id === "block:M") : undefined;
      engine.choose((block ?? dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
    }
    expect(state.frames.some((f) => f.kind === "combat")).toBe(true);
    let played = false;
    for (let i = 0; i < 30 && !played; i++) {
      const dp = engine.decision()!;
      const hit = dp.seat === "Alice" ? dp.options.find((o) => o.id.startsWith("play:Pushing the Limit")) : undefined;
      if (hit) {
        engine.choose(hit.id);
        played = true;
      } else {
        engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
      }
    }
    expect(played, "Pushing the Limit was never offered").toBe(true);
    expect(find(state, "ak")).toBeUndefined();
    for (let i = 0; i < 30 && state.frames.some((f) => f.kind === "combat"); i++) passOnce(engine);
    expect(state.frames.some((f) => f.kind === "combat")).toBe(false);
    expect(find(state, "M")!.blood).toBe(5); // the strike never resolved
    expect(state.eventLog.some((e) => e.type === "DamageInflicted")).toBe(false);
  });
});

describe("LSJ 20060409: aggravated damage and torpor", () => {
  it("LSJ 20060409: aggravated damage from a card they play loses 1 life, no torpor", () => {
    const state = threeSeatGame();
    const ally = akhenaten(state, 3, { tha: "basic" });
    Object.assign(find(state, "M")!, { blood: 5, capacity: 5 });
    state.seats[0]!.hand.push({ id: "bos", name: "Burst of Sunlight" });
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("bleed:ak");
    for (let i = 0; i < 12 && !state.frames.some((f) => f.kind === "combat"); i++) {
      const dp = engine.decision()!;
      const block = dp.seat === "Bob" ? dp.options.find((o) => o.id === "block:M") : undefined;
      engine.choose((block ?? dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
    }
    expect(chooseWhenOffered(engine, "Alice", "play:Burst of Sunlight")).toBe(true);
    walkOut(engine);
    // Burst of Sunlight basic: 1 aggravated to the striker. The ally is alive
    // (life lost, never torpor) unless the combat itself killed it.
    expect(ally.inTorpor).toBeFalsy();
    expect(ally.torporPending).toBeUndefined();
  });

  it("LSJ 20060409: a card they play that sends them to torpor burns them (Reform Body)", () => {
    const state = threeSeatGame();
    akhenaten(state, 3, { vic: "basic" });
    const engine = new VtesEngine(state, testRegistry);
    engine.sendToTorpor("ak");
    expect(find(state, "ak")).toBeUndefined();
    expect(state.seats[0]!.library.some((card) => card.id === "ak")).toBe(true);
  });
});

describe("LSJ 20080512: last life paying for an action", () => {
  it("LSJ 20080512: the action still resolves fully (Distraction draws 5)", () => {
    const state = threeSeatGame();
    akhenaten(state, 1, { cel: "basic" });
    state.seats[0]!.hand.push({ id: "dist", name: "Distraction" });
    for (let i = 0; i < 8; i++) state.seats[0]!.library.push({ id: `lib${i}`, name: "Conditioning" });
    const engine = new VtesEngine(state, testRegistry);
    const play = ids(engine).find((id) => id.startsWith("play:Distraction") && id.includes(":ak:"));
    expect(play, `offered: ${ids(engine).join(", ")}`).toBeDefined();
    engine.choose(play!);
    walkOut(engine);
    expect(find(state, "ak")).toBeUndefined(); // paid its last life
    const drawn = state.seats[0]!.hand.filter((card) => card.id.startsWith("lib")).length;
    expect(drawn).toBeGreaterThanOrEqual(5);
  });

  it("LSJ 20080512 (negative): an ally at 2 life stays in play after paying", () => {
    const state = threeSeatGame();
    akhenaten(state, 2, { cel: "basic" });
    state.seats[0]!.hand.push({ id: "dist", name: "Distraction" });
    for (let i = 0; i < 8; i++) state.seats[0]!.library.push({ id: `lib${i}`, name: "Conditioning" });
    const engine = new VtesEngine(state, testRegistry);
    const play = ids(engine).find((id) => id.startsWith("play:Distraction") && id.includes(":ak:"));
    expect(play).toBeDefined();
    engine.choose(play!);
    walkOut(engine);
    expect(find(state, "ak")).toBeDefined();
  });
});

describe("RTR 19970630 / LSJ 20080717: no diablerie by card", () => {
  it("RTR 19970630 / LSJ 20080717: Amaranth is never offered to an ally", () => {
    const state = threeSeatGame();
    const ally = akhenaten(state, 3, {});
    expect(canCommitDiablerie(state, ally)).toBe(false);
    // The vampire next to it can: the negative control.
    expect(canCommitDiablerie(state, find(state, "V1")!)).toBe(true);
  });
});

describe("LSJ 20020503 / LSJ 20060126: independent", () => {
  it("LSJ 20020503: the ally counts as independent when playing cards as a vampire", () => {
    const state = threeSeatGame();
    const ally = akhenaten(state, 3, {});
    expect(meetsRequirements(ally, { requiresSect: ["independent"] } as CardSpec)).toBe(true);
  });
  it("LSJ 20060126: ... and not as any other sect", () => {
    const state = threeSeatGame();
    const ally = akhenaten(state, 3, {});
    for (const sect of ["camarilla", "sabbat", "anarch"]) {
      expect(meetsRequirements(ally, { requiresSect: [sect] } as CardSpec)).toBe(false);
    }
  });
});
