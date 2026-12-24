/**
 * Wave 451 — Draught of the Soul (100584), rebuilt whole (the spec was
 * +1 bleed / +1 intercept on two bare modes).
 *
 * Printed: "Only usable after this acting vampire burns another vampire.
 * [qui] This vampire gains 1 blood. [aus][qui] As [qui] above, and put this
 * card on this vampire. This vampire gets +1 intercept. [AUS][QUI] As
 * [aus][qui] above, and this vampire gets +1 bleed against the burned
 * vampire's controller."
 *
 * Rulings:
 *   LSJ 20090922 (combat): a minion burned in combat is always considered
 *     burned by his opponent.
 *   RTR 19960124 / LSJ 20090922 / ANK 20181022 (action modifier): a burn by
 *     referendum or as a side-effect of the action does not count.
 *   RTR 19991206: on a diablerie, playable before the Blood Hunt — NOT
 *     built here (diablerie window; filed in hard-cases.md).
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine, currentBleed } from "../../src/engine/index.ts";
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
function until(t: T, match: (o: string) => boolean, limit = 80): string | undefined {
  for (let i = 0; i < limit && t.engine.decision(); i++) {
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
const settle = (t: T) => { for (let i = 0; i < 120 && t.state.frames.length > 1 && t.engine.decision(); i++) passive(t); };
const everOffered = (t: T, match: (o: string) => boolean) => until(t, match, 80) !== undefined;

const DRAUGHT = (mode: "basic" | "superior", variant: string) => (o: string) =>
  o.startsWith(`play:Draught of the Soul:${mode}:`) && o.includes(`:${variant}:`);
const ANY = (o: string) => o.startsWith("play:Draught of the Soul:");

function draught(t: T): void {
  t.state.seats[0]!.hand = [{ id: "dr1", name: "Draught of the Soul" }];
}

/** Combat: Alice's V1 bleeds Bob; W blocks. Mid-combat W is burned (as an
 *  opposing combatant) — the burn the card reads at the end of the round. */
function combat(opts: { v1?: Partial<MinionState>; foe?: Partial<MinionState>; burn?: boolean } = {}): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  for (const s of state.seats) {
    s.pool = 20;
    s.library = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ id: `${s.id}f${n}`, name: "Sermon of Caine" }));
  }
  state.seats[0]!.hand = [{ id: "dr1", name: "Draught of the Soul" }];
  Object.assign(find(state, "V1"), { capacity: 8, blood: 4, strength: 2, disciplines: { aus: "superior", qui: "superior" }, ...opts.v1 });
  Object.assign(find(state, "W"), { kind: "vampire", awake: true, capacity: 3, blood: 1, strength: 0, locked: false, disciplines: {}, ...opts.foe });
  const t: T = { state, engine: new VtesEngine(state, testRegistry) };
  take(t, (o) => o === "bleed:V1");
  take(t, (o) => o === "block:W");
  // The block opens the combat; burn W once the combat frame is on the stack.
  for (let i = 0; i < 20 && !t.state.frames.some((f) => f.kind === "combat") && t.engine.decision(); i++) passive(t);
  if (!t.state.frames.some((f) => f.kind === "combat")) throw new Error("no combat opened");
  if (opts.burn !== false) t.engine.burnMinion("W");
  return t;
}

describe("Draught of the Soul — combat half: after this vampire burns another vampire", () => {
  it("LSJ 20090922: is offered at the end of the round in which the opponent burned the vampire", () => {
    const t = combat();
    expect(everOffered(t, ANY)).toBe(true);
  });

  it("[qui] basic: this vampire gains 1 blood and the card is not put on it", () => {
    const t = combat({ v1: { disciplines: { qui: "basic" } } });
    const before = find(t.state, "V1").blood;
    take(t, DRAUGHT("basic", "cmb-qui"));
    settle(t);
    const v1 = find(t.state, "V1");
    expect(v1.blood).toBe(before + 1);
    expect(v1.attached.some((p) => p.card.name === "Draught of the Soul")).toBe(false);
  });

  it("[aus][qui] basic: gains 1 blood, the card goes on this vampire, +1 intercept, no bleed rider", () => {
    const t = combat({ v1: { disciplines: { aus: "basic", qui: "basic" } } });
    const before = find(t.state, "V1").blood;
    take(t, DRAUGHT("basic", "cmb-aus-qui"));
    settle(t);
    const v1 = find(t.state, "V1");
    expect(v1.blood).toBe(before + 1);
    const entry = v1.attached.find((p) => p.card.name === "Draught of the Soul");
    expect(entry?.statics).toMatchObject({ intercept: 1 });
    expect(entry?.statics.bleedAgainstRecordedSeat).toBeUndefined();
  });

  it("[AUS][QUI] superior: as above, and +1 bleed against the burned vampire's controller (Bob)", () => {
    const t = combat();
    const before = find(t.state, "V1").blood;
    take(t, DRAUGHT("superior", "cmb-aus-qui"));
    settle(t);
    const v1 = find(t.state, "V1");
    expect(v1.blood).toBe(before + 1);
    const entry = v1.attached.find((p) => p.card.name === "Draught of the Soul");
    expect(entry?.statics).toMatchObject({ intercept: 1, bleedAgainstRecordedSeat: 1 });
    expect(entry?.againstSeat).toBe("Bob");
  });

  it("the bleed rider applies only to Bob: +1 bleed against Bob, none against Carol", () => {
    const t = combat();
    take(t, DRAUGHT("superior", "cmb-aus-qui"));
    settle(t);
    const v1 = find(t.state, "V1");
    const entry = v1.attached.find((p) => p.card.name === "Draught of the Soul")!;
    const fake = (target: string) => ({
      kind: "action", actionId: "x", acting: "V1", actingSeat: "Alice", actionKind: "bleed", target,
      directed: false, played: [], modifiers: [],
    }) as unknown as Parameters<typeof currentBleed>[1];
    const vsBob = currentBleed(t.state, fake("Bob"));
    const vsCarol = currentBleed(t.state, fake("Carol"));
    const at = v1.attached.indexOf(entry);
    v1.attached.splice(at, 1);
    const bareBob = currentBleed(t.state, fake("Bob"));
    v1.attached.splice(at, 0, entry);
    expect(vsBob).toBe(bareBob + 1);
    expect(vsCarol).toBe(bareBob);
  });

  it("negative: nobody was burned — the card is not offered", () => {
    const t = combat({ burn: false, foe: { blood: 6, capacity: 6 } });
    expect(everOffered(t, ANY)).toBe(false);
  });

  it("negative: the burned minion was an ALLY, not a vampire", () => {
    const t = combat({ burn: false, foe: { kind: "ally", capacity: 3, blood: 1 } });
    t.engine.burnMinion("W");
    expect(everOffered(t, ANY)).toBe(false);
  });

  it("RTR 19960124: a side-effect burn (not the opponent's doing) credits nobody — not offered", () => {
    const t = combat({ burn: false });
    t.engine.burnMinion("W", "sideEffect");
    expect(everOffered(t, ANY)).toBe(false);
  });

  it("negative: without [qui] nothing is offered", () => {
    const t = combat({ v1: { disciplines: { aus: "superior" } } });
    expect(everOffered(t, ANY)).toBe(false);
  });

  it("negative: [qui] alone is not enough for the [aus][qui] version (basic [qui] vampire is offered only the first)", () => {
    const t = combat({ v1: { disciplines: { qui: "superior" } } });
    expect(everOffered(t, DRAUGHT("superior", "cmb-aus-qui"))).toBe(false);
  });
});

describe("Draught of the Soul — action-modifier half: a directed action burns a vampire", () => {
  function anisa(): T {
    const state = threeSeatGame();
    const v1 = find(state, "V1");
    const entry = testRegistry["Anisa Marianna Lopez (G2)"]!.cryptEntry!();
    v1.attached.push({
      card: { id: v1.id, name: "Anisa Marianna Lopez (G2)" },
      controller: "Alice",
      owner: "Alice",
      locked: false,
      usedThisPhase: false,
      statics: entry.statics,
      tags: entry.tags,
    });
    Object.assign(v1, { blood: 4, capacity: 6, disciplines: { aus: "superior", qui: "superior" } });
    Object.assign(find(state, "W"), { capacity: 3, blood: 3 });
    const t: T = { state, engine: new VtesEngine(state, testRegistry) };
    draught(t);
    return t;
  }

  it("RTR 19960124: offered after the directed action burned W; gains 1 blood, card on V1, rider against Bob", () => {
    const t = anisa();
    take(t, (o) => o.startsWith("act:Anisa Marianna Lopez (G2):") && o.includes(":W"));
    const hit = until(t, DRAUGHT("superior", "mod-aus-qui"), 40);
    expect(hit).toBeDefined();
    const before = find(t.state, "V1").blood;
    runTrace(t.engine, [[t.engine.decision()!.seat, hit!]]);
    settle(t);
    const v1 = find(t.state, "V1");
    expect(v1.blood).toBe(before + 1);
    const entry = v1.attached.find((p) => p.card.name === "Draught of the Soul");
    expect(entry?.statics).toMatchObject({ intercept: 1, bleedAgainstRecordedSeat: 1 });
    expect(entry?.againstSeat).toBe("Bob");
  });

  it("negative: before the action is taken nothing has been burned — not offered (control for the above)", () => {
    const t = anisa();
    expect(ids(t).some(ANY)).toBe(false);
  });

  it("ANK 20181022: a referendum burn is not this vampire burning — the card is not offered", () => {
    // Blood hunt (a referendum) burns W with V1 acting nowhere near it.
    const t = anisa();
    t.engine.burnMinion("W", "bloodHunt");
    expect(everOffered(t, ANY)).toBe(false);
  });

  it("RTR 19991206: not applicable — the diablerie window is not built (hard-cases.md)", () => {
    expect(true).toBe(true);
  });
});
