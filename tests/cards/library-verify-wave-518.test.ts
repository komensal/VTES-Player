import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { actualDisciplinesOf, disciplinesOf, minionHasTag } from "../../src/engine/derived.ts";
import { testRegistry, threeSeatGame } from "../engine/fixtures.ts";

// Ghouled (3.820): "Only usable when the action to recruit a mortal ally is announced. If this
// action is successful, put this card on that ally and add 1 additional life to the ally from
// the blood bank. This ally is considered a ghoul and not a mortal. Once each combat, this ally
// can play a strike card that requires basic Potence [pot] as a vampire."
// G00052 ANK 20190425 / ANK 20181208 (as announced), G00044 (a ghoul, not a mortal),
// G00083 ANK 20180111 (never superior), G00085 LSJ 19980303 (not an actual Discipline).

const N = "Ghouled";
const find = (s: GameState, id: string): MinionState => s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;
const ids = (e: VtesEngine) => e.decision()!.options.map((o) => o.id);
const has = (e: VtesEngine, prefix: string) => ids(e).some((o) => o.startsWith(prefix));
const take = (e: VtesEngine, prefix: string) => {
  const o = ids(e).find((x) => x.startsWith(prefix));
  if (!o) throw new Error(`no ${prefix} in ${ids(e).join(", ")}`);
  e.choose(o);
};
const passUntil = (e: VtesEngine, done: () => boolean) => {
  for (let i = 0; i < 120 && e.decision() && !done(); i++) {
    const os = ids(e);
    e.choose(os.find((x) => x === "pass") ?? os.find((x) => x === "end") ?? os[0]!);
  }
};

function setup(ally = "Courier") {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 4, clan: "Nosferatu antitribu" });
  state.seats[0]!.hand = [{ id: "al", name: ally }, { id: "gh", name: N }, { id: "rh1", name: "Roundhouse" }, { id: "rh2", name: "Roundhouse" }];
  const engine = new VtesEngine(state, testRegistry);
  take(engine, `play:${ally}:`);
  return { state, engine };
}
/** Recruit with Ghouled and let the action resolve. */
function recruit(ally = "Courier") {
  const { state, engine } = setup(ally);
  passUntil(engine, () => has(engine, `play:${N}:`));
  take(engine, `play:${N}:`);
  passUntil(engine, () => !state.frames.some((f) => f.kind === "action"));
  return { state, engine };
}

describe("Ghouled (100820)", () => {
  it("on success goes onto the recruited ally, +1 life, ghoul not mortal; costs 1 blood", () => {
    const { state } = recruit();
    const al = find(state, "al");
    expect(al.attached.map((p) => p.card.name)).toContain(N);
    expect(al.blood).toBe(testRegistry["Courier"]!.allyEntry!("basic").life + 1);
    expect(minionHasTag(al, "ghoul")).toBe(true);
    expect(minionHasTag(al, "mortal")).toBe(false);
    expect((state.seats[0]!.ashHeap ?? []).some((c) => c.id === "gh")).toBe(false);
    expect(find(state, "V1").blood).toBe(4 - 2 - 1);
  });

  it("control: without Ghouled the ally is a mortal with its printed life", () => {
    const { state, engine } = setup();
    passUntil(engine, () => state.eventLog.some((e) => e.type === "AllyEnteredPlay") && !state.frames.some((f) => f.kind === "action"));
    const al = find(state, "al");
    expect(al.blood).toBe(testRegistry["Courier"]!.allyEntry!("basic").life);
    expect(minionHasTag(al, "mortal")).toBe(true);
    expect(minionHasTag(al, "ghoul")).toBe(false);
  });

  it("not offered when the ally is not a mortal (Procurer is a ghoul already)", () => {
    const { state, engine } = setup("Procurer");
    expect(offeredDuringAction(state, engine)).toBe(false);
    expect(state.eventLog.some((e) => e.type === "AllyEnteredPlay")).toBe(true);
  });

  it("not offered on an action that recruits no ally (bleed)", () => {
    const state = threeSeatGame();
    state.seats[0]!.hand = [{ id: "gh", name: N }];
    const engine = new VtesEngine(state, testRegistry);
    take(engine, "bleed:");
    expect(offeredDuringAction(state, engine)).toBe(false);
    expect(state.eventLog.some((e) => e.type === "ActionAnnounced")).toBe(true);
  });

  /** Whether any decision until the action is over offers Ghouled. */
  function offeredDuringAction(state: GameState, engine: VtesEngine): boolean {
    let seen = false;
    for (let i = 0; i < 40 && engine.decision(); i++) {
      seen ||= has(engine, `play:${N}:`);
      if (has(engine, "bleed:V1") || has(engine, "hunt:V1")) break;
      if (!has(engine, "pass")) break;
      engine.choose("pass");
    }
    return seen;
  }

  it("ANK 20220805: removed from the ash heap before success, it has no effect", () => {
    const { state, engine } = setup();
    passUntil(engine, () => has(engine, `play:${N}:`));
    take(engine, `play:${N}:`);
    passUntil(engine, () => (state.seats[0]!.ashHeap ?? []).some((c) => c.id === "gh"));
    state.seats[0]!.ashHeap = state.seats[0]!.ashHeap!.filter((c) => c.id !== "gh");
    passUntil(engine, () => !state.frames.some((f) => f.kind === "action"));
    const al = find(state, "al");
    expect(al.attached.map((p) => p.card.name)).not.toContain(N);
    expect(al.blood).toBe(testRegistry["Courier"]!.allyEntry!("basic").life);
    expect(minionHasTag(al, "mortal")).toBe(true);
  });

  it("LSJ 20030520-2: the ally is recruited as a mortal — its entry life is the printed one, the extra life comes after", () => {
    const { state } = recruit();
    const entered = state.eventLog.find((e) => e.type === "AllyEnteredPlay") as { life: number };
    expect(entered.life).toBe(testRegistry["Courier"]!.allyEntry!("basic").life);
    const gained = state.eventLog.filter((e) => e.type === "BloodGained" && (e as { minion: string }).minion === "al");
    expect(gained).toEqual([expect.objectContaining({ amount: 1 })]);
  });

  function fight() {
    const { state, engine } = recruit();
    const al = find(state, "al");
    al.cannotActThisTurn = false;
    passUntil(engine, () => has(engine, "bleed:al") || state.eventLog.length > 600);
    take(engine, "bleed:al");
    passUntil(engine, () => has(engine, "block:"));
    take(engine, "block:");
    passUntil(engine, () => has(engine, "strike:"));
    return { state, engine };
  }

  it("the ally plays a basic [pot] strike card, at basic only, once each combat", () => {
    const { state, engine } = fight();
    const al = find(state, "al");
    expect(disciplinesOf(al)["pot"]).toBe("basic");
    expect(actualDisciplinesOf(al)["pot"]).toBeUndefined();
    const offered = ids(engine).filter((o) => o.startsWith("play:Roundhouse:"));
    expect(offered.length).toBeGreaterThan(0);
    expect(offered.some((o) => o.includes(":superior:"))).toBe(false);
    engine.choose(offered[0]!);
    const combat = () => state.frames.find((f) => f.kind === "combat");
    // Force a second round so the once-each-combat limit can be seen.
    const cf = combat() as { presses: { acting: number; opposing: number }; round: number };
    cf.presses.acting = 1;
    passUntil(engine, () => has(engine, "press:continue"));
    take(engine, "press:continue");
    passUntil(engine, () => has(engine, "strike:"));
    expect((combat() as { round: number }).round).toBe(2);
    expect(has(engine, "play:Roundhouse:")).toBe(false);
  });

  it("control: a second round offers the card again when none was played in the first", () => {
    const { state, engine } = fight();
    const cf = state.frames.find((f) => f.kind === "combat") as { presses: { acting: number; opposing: number } };
    cf.presses.acting = 1;
    take(engine, "strike:hand");
    passUntil(engine, () => has(engine, "press:continue"));
    take(engine, "press:continue");
    passUntil(engine, () => has(engine, "strike:"));
    expect(has(engine, "play:Roundhouse:")).toBe(true);
  });
});

describe("Ghouled (100820) — limits", () => {
  it("G00052 ANK 20190425: only as the action is announced — gone once a block has been declared", () => {
    const { engine } = setup();
    passUntil(engine, () => has(engine, "block:"));
    take(engine, "block:");
    for (let i = 0; i < 6 && engine.decision(); i++) {
      expect(has(engine, `play:${N}:`)).toBe(false);
      if (!has(engine, "pass")) break;
      engine.choose("pass");
    }
  });

  /** Recruit, then let the ally bleed, be blocked, and watch for Immortal Grapple. */
  function grappleOffered(real: boolean): boolean {
    const { state, engine } = recruit();
    state.seats[0]!.hand.push({ id: "ig", name: "Immortal Grapple" });
    const al = find(state, "al");
    al.cannotActThisTurn = false;
    if (real) al.disciplines = { pot: "basic" };
    passUntil(engine, () => has(engine, "bleed:al") || state.eventLog.length > 600);
    take(engine, "bleed:al");
    passUntil(engine, () => has(engine, "block:"));
    take(engine, "block:");
    let seen = false;
    passUntil(engine, () => {
      seen ||= has(engine, "play:Immortal Grapple:");
      return seen || has(engine, "strike:");
    });
    return seen;
  }

  it("the borrowed [pot] is for strike cards only: Immortal Grapple is not offered", () => {
    expect(grappleOffered(false)).toBe(false);
  });

  it("control: a real [pot] on the same ally does offer Immortal Grapple", () => {
    expect(grappleOffered(true)).toBe(true);
  });
});

// Ghouled's other rulings:
// ANK 20181208: not applicable — replacing the announced action card before this one is the
//   engine's replacement-on-play, not a choice the card makes.
// LSJ 20011217, LSJ 20090508: not applicable — "one of a multi-Discipline card's requirements"
//   is the shared borrow gate (engine legality filter), exercised by the Bestow Vigor tests.
// LSJ 20020218, LSJ 20080205-2, LSJ 20060417: not applicable — stacking two effects or an
//   effect's associated cards; Ghouled grants one strike card's requirement only.
// LSJ 20020503, LSJ 20060126: not applicable — an ally with no sect already counts as
//   independent when playing cards.
describe("Ghouled (100820) — rulings", () => {
  it("ANK 20200203-2, LSJ 20060515: the ghoul is not a mortal", () => {
    const al = find(recruit().state, "al");
    expect(minionHasTag(al, "mortal")).toBe(false);
  });

  it("ANK 20180111: it never stacks to superior", () => {
    const al = find(recruit().state, "al");
    al.disciplines = { pot: "basic" };
    expect(disciplinesOf(al)["pot"]).toBe("basic");
  });

  it("LSJ 19980303: the ally does not actually have the Discipline", () => {
    expect(actualDisciplinesOf(find(recruit().state, "al"))["pot"]).toBeUndefined();
  });
});
