/** Action modifiers and reactions rewritten to their text, or verified (wave 16). */
import { describe, expect, it } from "vitest";
import type { ActionFrame, GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine, currentBleed, currentStealth } from "../../src/engine/index.ts";
import { makeAlly, makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
const action = (state: GameState) => state.frames.find((f): f is ActionFrame => f.kind === "action")!;
const ALL = Object.fromEntries(["cel", "val", "dem", "obt", "for", "ser", "nec", "dom", "chi", "ani", "pot", "tem", "obf", "vic"]
  .map((d) => [d, "superior"])) as MinionState["disciplines"];

/** Alice's V1 bleeds Bob. `mine` goes to Alice, `theirs` to Bob. */
function table(mine: string | null, theirs: string | null, setup: (s: GameState) => void = () => {}) {
  const state = threeSeatGame();
  for (const id of ["V1", "W", "M"]) Object.assign(find(state, id), { blood: 6, capacity: 9, disciplines: ALL });
  state.seats[0]!.hand = mine ? [{ id: "c1", name: mine }] : [];
  state.seats[1]!.hand = theirs ? [{ id: "d1", name: theirs }] : [];
  setup(state);
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [["Alice", "bleed:V1"]]);
  return { state, engine };
}

/** +n bleed on top of the printed 1. */
const bleedy = (s: GameState, n: number) => {
  find(s, "V1").attached.push({ card: { id: "bx", name: "bx" }, locked: false, usedThisPhase: false, statics: { bleed: n }, tags: [] });
};

const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];

/** Pass (blocking with `blocker` when asked) until `prefix` is on offer. */
function walk(t: ReturnType<typeof table>, prefix: string, blocker?: string, limit = 60): boolean {
  for (let i = 0; i < limit; i++) {
    const dp = t.engine.decision();
    if (!dp) return false;
    if (dp.options.some((o) => o.id.startsWith(prefix))) return true;
    if (!action(t.state)) return false;
    const block = blocker ? dp.options.find((o) => o.id === `block:${blocker}`) : undefined;
    runTrace(t.engine, [[dp.seat, (block ?? dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
  }
  return false;
}
function use(t: ReturnType<typeof table>, prefix: string, blocker?: string) {
  expect(walk(t, prefix, blocker)).toBe(true);
  const dp = t.engine.decision()!;
  runTrace(t.engine, [[dp.seat, dp.options.find((o) => o.id.startsWith(prefix))!.id]]);
}
/** Run on until `done`, never blocking and never playing anything. */
function until(t: ReturnType<typeof table>, done: () => boolean, limit = 80): boolean {
  for (let i = 0; i < limit; i++) {
    if (done()) return true;
    const dp = t.engine.decision();
    if (!dp) return false;
    runTrace(t.engine, [[dp.seat, (dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
  }
  return done();
}
const over = (t: ReturnType<typeof table>) => until(t, () => !action(t.state));

describe("reactions against a bleed", () => {
  it("Aversion [val]: X pool reduces the bleed by 2X+1", () => {
    const t = table(null, "Aversion", (s) => bleedy(s, 5));
    use(t, "play:Aversion:basic:W:val:2:");
    expect(until(t, () => t.state.seats[1]!.pool === 8)).toBe(true);
    expect(currentBleed(t.state, action(t.state))).toBe(1);
  });
  it("Aversion [VAL]: stays on the actor and bites only the next bleed against its controller", () => {
    const t = table(null, "Aversion", (s) => bleedy(s, 2));
    use(t, "play:Aversion:superior:W:");
    over(t);
    const card = find(t.state, "V1").attached.find((p) => p.card.name === "Aversion")!;
    expect(card.statics.conditional?.[0]).toMatchObject({ bleed: -1, targetSeat: "Bob" });
    expect(t.state.seats[1]!.pool).toBe(8);
  });
  it("Ecstasy [SER]: a bleed reduced to 0 costs the actor 1 blood", () => {
    const t = table(null, "Ecstasy");
    use(t, "play:Ecstasy:superior:W:");
    over(t);
    expect(find(t.state, "V1").blood).toBe(5);
  });
  it("Ecstasy [SER]: nothing burns while the bleed is still above 0", () => {
    const t = table(null, "Ecstasy", (s) => bleedy(s, 2));
    use(t, "play:Ecstasy:superior:W:");
    over(t);
    expect(find(t.state, "V1").blood).toBe(6);
  });
  it("Funeral Wake [NEC]: a locked vampire unlocks two zombies", () => {
    const t = table(null, "Funeral Wake", (s) => {
      find(s, "W").locked = true;
      for (const id of ["Z1", "Z2"]) {
        const z = makeAlly(id, "Bob", 2, { locked: true });
        z.attached.push({ card: { id, name: id }, locked: false, usedThisPhase: false, statics: {}, tags: ["zombie"] });
        s.seats[1]!.minions.push(z);
      }
    });
    use(t, "play:Funeral Wake:superior:W:Z1:Z2:");
    expect(until(t, () => !find(t.state, "Z1").locked && !find(t.state, "Z2").locked)).toBe(true);
  });
  it("Funeral Wake is not offered with no locked undead ally", () => {
    const t = table(null, "Funeral Wake");
    expect(walk(t, "play:Funeral Wake:")).toBe(false);
  });
  it("Babble [DEM]: lock to unlock another locked minion", () => {
    const t = table(null, "Babble", (s) => { find(s, "M").locked = true; });
    use(t, "play:Babble:superior:W:M:");
    expect(until(t, () => !find(t.state, "M").locked)).toBe(true);
    expect(find(t.state, "W").locked).toBe(true);
  });
  it("Babble [dem]: not offered when nobody else is attempting to block", () => {
    const t = table(null, "Babble");
    expect(walk(t, "play:Babble:basic:")).toBe(false);
  });
  it("The Deadliest Sin: not against a bleed", () => {
    const t = table(null, "The Deadliest Sin");
    expect(walk(t, "play:The Deadliest Sin:", "W")).toBe(false);
  });
});

describe("action modifiers", () => {
  it("Day Operation [for]: vampires cannot block; the actor goes to torpor", () => {
    const t = table("Day Operation", null, (s) => {
      s.seats[1]!.minions.push(makeMinion("Y", "Bob"));
    });
    use(t, "play:Day Operation:basic:V1:");
    expect(until(t, () => action(t.state)?.blockRestrictions.noVampires === true)).toBe(true);
    expect(ids(t.engine).some((i) => i.startsWith("block:"))).toBe(false);
    over(t);
    expect(find(t.state, "V1").inTorpor).toBe(true);
    expect(t.state.seats[1]!.pool).toBe(9);
  });
  it("Alacrity [CEL]: +1 stealth when needed", () => {
    const t = table("Alacrity", null);
    use(t, "play:Alacrity:superior:V1:", "W");
    expect(until(t, () => currentStealth(t.state, action(t.state).actionId) === 1)).toBe(true);
  });
  it("Ensemble: +X for ready unlocked Daughters, who all lock", () => {
    const t = table("Ensemble", null, (s) => {
      find(s, "V1").clan = "Daughter of Cacophony";
      for (const id of ["D1", "D2"]) s.seats[0]!.minions.push(makeMinion(id, "Alice", { clan: "Daughter of Cacophony" }));
    });
    use(t, "play:Ensemble:basic:V1:");
    expect(until(t, () => find(t.state, "D1").locked && find(t.state, "D2").locked)).toBe(true);
    expect(currentBleed(t.state, action(t.state))).toBe(3);
  });
  it("Ensemble: not offered with no Daughter to lock", () => {
    const t = table("Ensemble", null, (s) => { find(s, "V1").clan = "Daughter of Cacophony"; });
    expect(walk(t, "play:Ensemble:")).toBe(false);
  });
});

describe("modifiers that already matched their text", () => {
  it.each([
    ["Command of the Beast", "basic", 2, 0], ["Command of the Beast", "superior", 2, 0],
    ["Confusion", "superior", 2, 1], ["Eyes of Chaos", "superior", 3, 0],
    ["Changeling", "basic", 2, 0], ["Adhocracy", "basic", 2, 0],
  ] as const)("%s %s", (name, mode, bleed, stealth) => {
    const t = table(name, null, (s) => { find(s, "V1").sect = "anarch"; });
    use(t, `play:${name}:${mode}:V1:`, stealth ? "W" : undefined);
    expect(until(t, () => currentBleed(t.state, action(t.state)) === bleed)).toBe(true);
    expect(currentStealth(t.state, action(t.state).actionId)).toBe(stealth);
  });
  it("Fata Morgana [CHI] and Domain of Evernight [obf]", () => {
    const f = table("Fata Morgana", null);
    use(f, "play:Fata Morgana:superior:V1:bleed:");
    expect(until(f, () => currentBleed(f.state, action(f.state)) === 2)).toBe(true);
    const d = table("Domain of Evernight", null);
    use(d, "play:Domain of Evernight:basic:V1:obf:", "W");
    expect(until(d, () => currentStealth(d.state, action(d.state).actionId) === 1)).toBe(true);
  });
});
