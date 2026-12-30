/**
 * Wave 526 — The Grandest Trick (3.849, rulings 7646-7648.100849).
 * "Only usable when an action is announced. Vampires cannot block this minion.
 * This acting vampire is treated as a mortal ally for the duration of the
 * action (cannot spend or burn blood, cannot use Disciplines, will burn if
 * reduced to 0 life, etc.). This vampire's blood represents his or her life
 * while he or she is an ally. Only usable on an action that doesn't cost blood
 * or require a vampire, clan or Discipline." Cost 2 blood, Kiasyd.
 * docs/grandest-trick-design.md
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { testRegistry, threeSeatGame } from "../engine/fixtures.ts";
import { meetsRequirements } from "../../src/cards/effects/compile.ts";
import type { CardSpec } from "../../src/cards/effects/spec.ts";

const find = (s: GameState, id: string): MinionState | undefined =>
  s.seats.flatMap((x) => x.minions).find((m) => m.id === id);
const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];
const trick = (i: string) => i.startsWith("play:The Grandest Trick:basic:V1");

function arrange(o: { clan?: string; blood?: number; hand?: string[] } = {}) {
  const state = threeSeatGame();
  const turn = state.frames.find((f) => f.kind === "turn")!;
  if (turn.kind !== "turn") throw new Error("no turn");
  Object.assign(turn, { phase: "minion", unlockDone: true, edgeDone: true, unlockAbilitiesDone: true });
  Object.assign(find(state, "V1")!, {
    clan: o.clan ?? "Kiasyd",
    disciplines: { obf: "superior" },
    blood: o.blood ?? 5,
    capacity: 8,
  });
  state.seats[0]!.hand = (o.hand ?? ["The Grandest Trick"]).map((name, i) => ({ id: `h${i}`, name }));
  state.seats[0]!.library = Array.from({ length: 6 }, (_, i) => ({ id: `lib${i}`, name: "Conditioning" }));
  return { state, engine: new VtesEngine(state, testRegistry) };
}

type Game = ReturnType<typeof arrange>;

function walk(g: Game, want: (id: string) => boolean): boolean {
  for (let i = 0; i < 80; i++) {
    const o = ids(g.engine);
    if (o.some(want)) return true;
    const dp = g.engine.decision();
    if (!dp || dp.options.some((x) => x.id === "end")) return false;
    const next = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id.startsWith("strike:hand")) ??
      dp.options.find((x) => x.id === "press:end") ?? dp.options[0]!;
    g.engine.choose(next.id);
  }
  return false;
}
const take = (g: Game, want: (id: string) => boolean): void => {
  if (!walk(g, want)) throw new Error(`not offered: ${ids(g.engine).join(", ")}`);
  g.engine.choose(ids(g.engine).find(want)!);
};
const bleed = (g: Game) => take(g, (i) => i === "bleed:V1" || i.startsWith("bleed:V1"));
const offered = (g: Game) => ids(g.engine).some(trick);
/** Pass the announce window; true if the trick is ever offered. */
const reach = (g: Game) => walk(g, trick);
const playTrick = (g: Game) => {
  bleed(g);
  take(g, trick);
  // Let the card resolve (as-played window).
  for (let i = 0; i < 10 && find(g.state, "V1")?.kind === "vampire"; i++) g.engine.choose("pass");
};
const offeredOnBleed = (o: Parameters<typeof arrange>[0] = {}) => {
  const g = arrange(o);
  bleed(g);
  return reach(g);
};

describe("The Grandest Trick", () => {
  it("offered to a Kiasyd at the announcement of a bleed, not to another clan", () => {
    expect(offeredOnBleed()).toBe(true);
    expect(offeredOnBleed({ clan: "Toreador" })).toBe(false);
  });

  it("costs 2 blood, then the vampire is a mortal ally without Disciplines", () => {
    const g = arrange();
    playTrick(g);
    const v = find(g.state, "V1")!;
    expect(v.blood).toBe(3);
    expect(v.kind).toBe("ally");
    expect(v.disciplines).toEqual({});
  });

  it("vampires cannot block: the prey's vampire gets no block, its ally still may", () => {
    const blockers = (asAlly: boolean, play: boolean) => {
      const g = arrange();
      if (asAlly) find(g.state, "W")!.kind = "ally";
      bleed(g);
      if (play) take(g, trick);
      return walk(g, (i) => i.startsWith("block:"));
    };
    expect(blockers(false, false)).toBe(true);
    expect(blockers(false, true)).toBe(false);
    expect(blockers(true, true)).toBe(true);
  });

  it("is a vampire again, with its Disciplines, once the action is over", () => {
    const g = arrange();
    playTrick(g);
    walk(g, () => false);
    const v = find(g.state, "V1")!;
    expect(v.kind).toBe("vampire");
    expect(v.disciplines).toEqual({ obf: "superior" });
    expect(v.asAlly).toBeUndefined();
  });

  it("blood is life: blocked, damage burns it, and at 0 the vampire burns into the ash heap as a vampire", () => {
    const g = arrange({ blood: 3 });
    find(g.state, "W")!.kind = "ally";
    playTrick(g);
    expect(find(g.state, "V1")!.blood).toBe(1);
    take(g, (i) => i.startsWith("block:"));
    walk(g, () => false);
    expect(find(g.state, "V1")).toBeUndefined();
    expect((g.state.seats[0]!.ashHeap ?? []).some((c) => c.id === "V1" && c.crypt)).toBe(true);
  });

  it("blocked and damaged but surviving: damage comes off its life, no torpor", () => {
    const g = arrange({ blood: 5 });
    find(g.state, "W")!.kind = "ally";
    playTrick(g);
    take(g, (i) => i.startsWith("block:"));
    walk(g, () => false);
    const v = find(g.state, "V1")!;
    expect(v.inTorpor).toBe(false);
    expect(v.blood).toBeLessThan(3);
    expect(v.kind).toBe("vampire");
  });

  it("stays an ally through the combat of its own rush, fought after the action resolves", () => {
    const g = arrange({ hand: ["The Grandest Trick", "Bum's Rush"] });
    take(g, (i) => i.startsWith("play:Bum's Rush:") && i.includes(":V1"));
    take(g, trick);
    expect(walk(g, (i) => i.startsWith("strike:"))).toBe(true);
    expect(find(g.state, "V1")!.kind).toBe("ally");
    walk(g, () => false);
    expect(find(g.state, "V1")!.kind).toBe("vampire");
  });

  it("only as the action is announced: not after another modifier", () => {
    const g = arrange({ hand: ["The Grandest Trick", "Conditioning"] });
    find(g.state, "V1")!.disciplines = { dom: "superior" };
    bleed(g);
    expect(reach(g)).toBe(true);
    take(g, (i) => i.startsWith("play:Conditioning"));
    expect(reach(g)).toBe(false);
  });

  it("not on a hunt (a vampire action)", () => {
    const g = arrange();
    take(g, (i) => i.startsWith("hunt:V1"));
    expect(reach(g)).toBe(false);
  });

  it("not on an action card that costs blood or requires a Discipline or clan; offered on one that does neither", () => {
    const onCard = (name: string, set: Partial<MinionState> = {}) => {
      const g = arrange({ hand: ["The Grandest Trick", name] });
      Object.assign(find(g.state, "V1")!, set);
      take(g, (i) => i.startsWith(`play:${name}:`) && i.includes(":V1"));
      return reach(g);
    };
    // Equipment with a pool cost and no requirement.
    expect(onCard("Dagger")).toBe(true);
    // An action card that costs blood.
    expect(onCard("Procurer")).toBe(false);
    // A political action needs a vampire.
    expect(onCard("Kine Resources Contested")).toBe(false);
    // Requires a Discipline.
    expect(onCard("Govern the Unaligned", { disciplines: { dom: "basic" } })).toBe(false);
  });

  it("on a granted action: offered when any minion may take it, not when only a vampire may", () => {
    const onGrant = (name: string) => {
      const g = arrange();
      g.state.seats[1]!.permanents.push({
        card: { id: "loc", name }, controller: g.state.seats[1]!.id, statics: {}, tags: [], locked: false,
        usedThisPhase: false, counters: 0,
      });
      take(g, (i) => i.startsWith(`act:${name}:loc`) && i.includes("V1"));
      return reach(g);
    };
    expect(onGrant("Arcanum Chapterhouse, Alexandria")).toBe(true);
    expect(onGrant("Smiling Jack, The Anarch")).toBe(false);
  });

  it("has no clan while an ally, so clan cards are closed to it until the action ends", () => {
    const g = arrange();
    const kiasyd = { requiresClan: ["Kiasyd"] } as unknown as CardSpec;
    playTrick(g);
    expect(meetsRequirements(find(g.state, "V1")!, kiasyd)).toBe(false);
    walk(g, () => false);
    expect(meetsRequirements(find(g.state, "V1")!, kiasyd)).toBe(true);
  });

  it("LSJ 20070301: Mata Hari still plays clan cards as if of the clan while an ally", () => {
    const can = (hari: boolean) => {
      const g = arrange();
      playTrick(g);
      const v = find(g.state, "V1")!;
      if (hari) v.attached.push({ card: { id: "V1", name: "Mata Hari (G4)" }, statics: { impersonatesRequirements: "all" }, tags: [], locked: false, usedThisPhase: false, counters: 0 });
      return meetsRequirements(v, { requiresClan: ["Toreador"] } as unknown as CardSpec);
    };
    expect(can(false)).toBe(false);
    expect(can(true)).toBe(true);
  });

  it("LSJ 20011214-1: no starting life, so Vagabond Mystic cannot heal it", () => {
    const heal = (play: boolean) => {
      const g = arrange({ blood: 5 });
      find(g.state, "V1")!.blood = 5;
      g.state.seats[0]!.minions.push({
        ...structuredClone(find(g.state, "W")!), id: "VM", name: "Vagabond Mystic", kind: "ally",
        controller: g.state.seats[0]!.id, blood: 2, capacity: 2, disciplines: {}, locked: false,
        attached: [{ card: { id: "VM", name: "Vagabond Mystic" }, statics: {}, tags: ["mortal"], locked: false, usedThisPhase: false, counters: 0 }],
      });
      // A second ally, as positive control for the ability itself.
      g.state.seats[0]!.minions.push({
        ...structuredClone(find(g.state, "W")!), id: "A2", name: "War Ghoul", kind: "ally",
        controller: g.state.seats[0]!.id, blood: 1, capacity: 3, disciplines: {}, locked: false, attached: [],
      });
      bleed(g);
      if (play) {
        take(g, trick);
        for (let i = 0; i < 10 && find(g.state, "V1")!.kind === "vampire"; i++) g.engine.choose("pass");
      }
      const seen = new Set<string>();
      walk(g, (i) => {
        if (i.startsWith("ability:Vagabond Mystic")) seen.add(i.split(":").at(-1)!);
        return false;
      });
      return seen;
    };
    expect(heal(true).has("A2")).toBe(true);
    expect(heal(true).has("V1")).toBe(false);
  });

  it("LSJ 20070301: 'as if' permissions still work and cost life", () => {
    const g = arrange({ hand: ["The Grandest Trick", "Conditioning"] });
    playTrick(g);
    expect(ids(g.engine).some((i) => i.startsWith("play:Conditioning"))).toBe(false);
    find(g.state, "V1")!.asIfDisciplinesThisAction = { dom: "superior" };
    expect(walk(g, (i) => i.startsWith("play:Conditioning"))).toBe(true);
    const before = find(g.state, "V1")!.blood;
    take(g, (i) => i.startsWith("play:Conditioning"));
    for (let i = 0; i < 4; i++) g.engine.choose("pass");
    expect(find(g.state, "V1")!.blood).toBe(before - 1);
  });

  it("cannot use Disciplines granted by a card either", () => {
    const g = arrange({ hand: ["The Grandest Trick", "Conditioning"] });
    find(g.state, "V1")!.attached.push({ card: { id: "g", name: "Lookout" }, statics: { disciplineGrant: { discipline: "dom", level: "superior" } }, tags: [], locked: false, usedThisPhase: false, counters: 0 });
    playTrick(g);
    expect(walk(g, (i) => i.startsWith("play:Conditioning"))).toBe(false);
  });

  // 7648.100849 LSJ 20100527 is exercised below.
  it("LSJ 20100527: Left for Dead can save it when it would burn", () => {
    const g = arrange({ blood: 3 });
    find(g.state, "W")!.kind = "ally";
    g.state.seats[0]!.hand.push({ id: "lfd", name: "Left for Dead" });
    playTrick(g);
    take(g, (i) => i.startsWith("block:"));
    take(g, (i) => i.startsWith("play:Left for Dead"));
    walk(g, () => false);
    const v = find(g.state, "V1")!;
    expect(v).toBeDefined();
    expect(v.attached.some((p) => p.card.name === "Left for Dead")).toBe(true);
  });
});
