/**
 * Wave 555 — TWDA tier-0 vampires: Karl Schrekt, Abraham Mellon, Gabrielle
 * di Righetti, Gerald Windham, Maila, Diana Iadanza, and the three that
 * print only a sect (Janine, Esoara, Malcolm). Official text:
 * data/vtes-raw.json.
 *
 * // G00068 LSJ 20010714 (personal title survives a sect change): not
 * // applicable — tests/ui/crypt-personal-title.test.ts.
 * // G00069 ANK 20231221 (no title votes by impersonation): asserted below.
 * // G00070 ANK 20230503, LSJ 20050124 (sect-specific title of a gone sect):
 * // not applicable — no card here removes a sect.
 * // G00058 (cancel rulings): the as-played window's own rules; "cost is
 * // still paid" is asserted below.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { currentStealth, VtesEngine } from "../../src/engine/index.ts";
import { vampireVotes } from "../../src/engine/derived.ts";
import { cardSpecs, cryptSpecs } from "../../src/cards/effects/cards.ts";
import { meetsRequirements } from "../../src/cards/effects/compile.ts";
import raw from "../../data/vtes-raw.json";
import { makeMinion, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };

const text = (id: number) =>
  (raw as unknown as Array<{ id: number; card_text: string }>).find((c) => c.id === id)!.card_text;
const spec = (name: string) => [...cardSpecs, ...cryptSpecs].find((s) => s.name === name)!;
function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
function withAbility(m: MinionState, name: string): MinionState {
  const c = testRegistry[name]!.cryptEntry!();
  m.name = name;
  m.attached.push({
    card: { id: m.id, name }, controller: m.controller, owner: m.controller,
    locked: false, usedThisPhase: false, statics: c.statics, tags: c.tags,
  });
  return m;
}
const ids = (t: T) => t.engine.decision()?.options.map((o) => o.id) ?? [];
function passive(t: T) {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ??
    dp.options.find((x) => x.id === "strike:hand") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  t.engine.choose(o.id);
}
/** Passes until an option matches; false when the turn menu returns first. */
function until(t: T, match: (o: string) => boolean, limit = 60): boolean {
  for (let i = 0; i < limit; i++) {
    if (ids(t).some(match)) return true;
    if (i > 0 && t.state.frames.length === 1) return false;
    passive(t);
  }
  return false;
}
const take = (t: T, match: (o: string) => boolean) => {
  if (!until(t, match)) throw new Error(`never offered; ${t.engine.decision()?.seat}: ${ids(t).join(" ")}`);
  t.engine.choose(ids(t).find(match)!);
};
const settle = (t: T) => {
  for (let i = 0; i < 120 && t.state.frames.length > 1; i++) passive(t);
};
function game(tweak: (s: GameState) => void = () => {}): T {
  const state = threeSeatGame();
  for (const s of state.seats) {
    s.pool = 20;
    s.hand = [];
    s.library = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ id: `${s.id}f${n}`, name: "Sermon of Caine" }));
  }
  Object.assign(find(state, "V1"), { capacity: 10, blood: 6 });
  Object.assign(find(state, "W"), { capacity: 8, blood: 6 });
  tweak(state);
  return { state, engine: new VtesEngine(state, testRegistry) };
}

describe("Karl Schrekt: can play cards requiring a justicar", () => {
  const karl = (over: Partial<MinionState> = {}) =>
    withAbility(makeMinion("K", "Alice", { sect: "camarilla", title: null, ...over }), "Karl Schrekt (G6)");
  const decree = spec("Imperial Decree");
  const fist = spec("Camarilla's Iron Fist");

  it("meets a justicar requirement, never an Inner Circle one", () => {
    expect(meetsRequirements(karl(), decree)).toBe(true);
    expect(meetsRequirements(makeMinion("P", "Alice", { sect: "camarilla" }), decree)).toBe(false);
    expect(meetsRequirements(karl(), { ...decree, requiresTitle: ["innerCircle"] })).toBe(false);
  });
  it("LSJ 20050128: still Camarilla for a justicar card after changing sect", () => {
    const sectCard = { ...decree, requiresSect: ["camarilla" as const] };
    expect(meetsRequirements(karl({ sect: "anarch" }), sectCard)).toBe(true);
    expect(meetsRequirements(makeMinion("P", "Alice", { sect: "anarch", title: "justicar" }), sectCard)).toBe(false);
  });
  it("ANK 20250410: after changing sect, not a titled Camarilla vampire", () => {
    expect(meetsRequirements(karl({ sect: "camarilla", title: "primogen" }), fist)).toBe(true);
    expect(meetsRequirements(karl({ sect: "anarch", title: "primogen" }), fist)).toBe(false);
  });
  it("G00072 LSJ 20050119: not for a card that is not played normally", () => {
    expect(meetsRequirements(karl(), decree, true)).toBe(false);
  });
  it("is offered the justicar action, G00069 / G00073: without becoming justicar", () => {
    const hand = (s: GameState) => { s.seats[0]!.hand = [{ id: "id", name: "Imperial Decree" }]; };
    const own = (o: string) => o.startsWith("play:Imperial Decree");
    const yes = game((s) => { hand(s); withAbility(find(s, "V1"), "Karl Schrekt (G6)").sect = "camarilla"; });
    expect(ids(yes).some(own)).toBe(true);
    expect(find(yes.state, "V1").title ?? null).toBeNull();
    const no = game((s) => { hand(s); find(s, "V1").sect = "camarilla"; });
    expect(ids(no).some(own)).toBe(false);
  });
  it("+1 intercept", () => {
    expect(testRegistry["Karl Schrekt (G6)"]!.cryptEntry!().statics.intercept).toBe(1);
  });
});

describe("Abraham Mellon: can play cards requiring a Tremere", () => {
  const jar = (o: string) => o.startsWith("play:Jar of Skin Eaters");
  const run = (abraham: boolean) => game((s) => {
    s.seats[0]!.hand = [{ id: "j", name: "Jar of Skin Eaters" }];
    const v = find(s, "V1");
    v.clan = "Malkavian";
    if (abraham) withAbility(v, "Abraham Mellon (G6)");
  });
  it("is offered a Tremere card; another Malkavian is not", () => {
    expect(ids(run(true)).some(jar)).toBe(true);
    expect(ids(run(false)).some(jar)).toBe(false);
  });
  it("only Tremere requirements, and not for cards not played normally (G00072 LSJ 20050119)", () => {
    const m = withAbility(makeMinion("A", "Alice", { clan: "Malkavian" }), "Abraham Mellon (G6)");
    const sword = spec("Sword of Nuln");
    expect(meetsRequirements(m, sword)).toBe(true);
    expect(meetsRequirements(m, { ...sword, requiresClan: ["Ventrue"] })).toBe(false);
    expect(meetsRequirements(m, sword, true)).toBe(false);
    expect(m.clan).toBe("Malkavian"); // G00073: nothing else changes
  });
});

describe("Gabrielle di Righetti: steal 2 as a +1 stealth Ⓓ action", () => {
  const act = (target: string) => (o: string) => o.startsWith("act:Gabrielle") && o.includes(`:blood:${target}`);
  const run = (tweak: (s: GameState) => void = () => {}) => game((s) => {
    Object.assign(withAbility(find(s, "V1"), "Gabrielle di Righetti (G5)"), { blood: 4 });
    s.seats[0]!.minions.push(makeMinion("V2", "Alice", { blood: 3 }));
    tweak(s);
  });
  it("printed text", () => {
    expect(text(200489)).toContain("steal 2 blood or life (becoming blood) from a ready minion as a +1 stealth");
  });
  it("targets any other ready minion, not herself and not one in torpor", () => {
    const t = run((s) => { find(s, "M").inTorpor = true; });
    expect(ids(t).some(act("W"))).toBe(true);
    expect(ids(t).some(act("V2"))).toBe(true);
    expect(ids(t).some(act("V1"))).toBe(false);
    expect(ids(t).some(act("M"))).toBe(false);
  });
  it("steals 2 at +1 stealth", () => {
    const t = run();
    take(t, act("W"));
    const af = t.state.frames.find((f) => f.kind === "action");
    if (!af || af.kind !== "action") throw new Error("no action");
    expect(currentStealth(t.state, af.actionId)).toBe(1);
    settle(t);
    expect(find(t.state, "W").blood).toBe(4);
    expect(find(t.state, "V1").blood).toBe(6);
  });
  it("gives her no +1 stealth on anything else", () => {
    const t = run();
    take(t, (o) => o === "bleed:V1");
    const af = t.state.frames.find((f) => f.kind === "action");
    if (!af || af.kind !== "action") throw new Error("no action");
    expect(currentStealth(t.state, af.actionId)).toBe(0);
  });
});

describe("Gerald Windham: votes per titled vampire of other Methuselahs", () => {
  const votes = (tweak: (s: GameState) => void) => {
    const t = game((s) => {
      s.seats[0]!.minions.push(makeMinion("T", "Alice", { title: "prince" }));
      withAbility(find(s, "V1"), "Gerald Windham (G5)");
      find(s, "W").title = "prince";
      find(s, "M").title = "primogen";
      find(s, "N").title = "justicar";
      tweak(s);
    });
    const rf = { kind: "referendum", votes: [], variant: "political", callingMinion: null } as never;
    return vampireVotes(t.state, rf, find(t.state, "V1")).votes;
  };
  it("8785.200508 ANK 20190725: gets votes, but no title", () => {
    expect(votes(() => {})).toBe(3); // W, M, N — never his own side's T
  });
  it("counts only ready, titled vampires", () => {
    expect(votes((s) => { find(s, "W").title = null; })).toBe(2);
    expect(votes((s) => { find(s, "N").inTorpor = true; })).toBe(2);
  });
  it("nothing while he has a title of his own", () => {
    expect(votes((s) => { find(s, "V1").title = "primogen"; })).toBe(1);
  });
  it("+1 stealth", () => {
    expect(testRegistry["Gerald Windham (G5)"]!.cryptEntry!().statics.stealth).toBe(1);
  });
});

describe("Maila: discard a political action card for +1 stealth", () => {
  const use = (o: string) => o.startsWith("ability:Maila") && o.includes(":discardFor:stealth:");
  const run = (tweak: (s: GameState) => void = () => {}) => game((s) => {
    const v2 = makeMinion("V2", "Alice", { blood: 3 });
    s.seats[0]!.minions.push(v2);
    withAbility(v2, "Maila (G6)");
    s.seats[0]!.hand = [
      { id: "p1", name: "Anarchist Uprising" },
      { id: "p2", name: "Kine Resources Contested" },
      { id: "c1", name: "Conditioning" },
    ];
    tweak(s);
  });
  /** V1 bleeds and Bob attempts a block, so stealth is needed. */
  const blocked = (t: T) => {
    take(t, (o) => o === "bleed:V1");
    take(t, (o) => o.startsWith("block:"));
    return t;
  };
  it("gives another of her controller's minions +1 stealth, paid with a political action only", () => {
    const t = blocked(run());
    expect(until(t, use)).toBe(true);
    expect(ids(t).filter(use).map((o) => o.split(":").pop()).sort()).toEqual(["p1", "p2"]);
    const af = t.state.frames.find((f) => f.kind === "action");
    if (!af || af.kind !== "action") throw new Error("no action");
    const before = currentStealth(t.state, af.actionId);
    take(t, use);
    expect(currentStealth(t.state, af.actionId)).toBe(before + 1);
    expect(t.state.seats[0]!.hand.some((c) => c.id === "p1" || c.id === "p2")).toBe(true);
    expect((t.state.seats[0]!.ashHeap ?? []).length).toBe(1);
  });
  it("9056.201633 RBK wording-templates, ANK 20230122: once during each of your turns", () => {
    const t = blocked(run());
    take(t, use);
    settle(t);
    take(t, (o) => o === "bleed:V2");
    take(t, (o) => o.startsWith("block:"));
    expect(until(t, use)).toBe(false);
  });
  it("needs her to be ready, and it to be her controller's turn", () => {
    expect(until(blocked(run((s) => { find(s, "V2").inTorpor = true; })), use)).toBe(false);
    const other = blocked(run((s) => {
      find(s, "V2").name = "nobody";
      find(s, "V2").attached = [];
      withAbility(find(s, "N"), "Maila (G6)");
      s.seats[2]!.hand = [{ id: "p9", name: "Anarchist Uprising" }];
    }));
    expect(until(other, use)).toBe(false);
  });
  it("prints no stealth of her own", () => {
    expect(testRegistry["Maila (G6)"]!.cryptEntry!().statics.stealth).toBeUndefined();
  });
});

describe("Diana Iadanza: cancel a reaction during a referendum she calls", () => {
  const cancel = (o: string) => o.startsWith("ability:Diana Iadanza");
  const run = (diana: string, tweak: (s: GameState) => void = () => {}) => {
    const t = game((s) => {
      Object.assign(find(s, "V1"), { title: "justicar", blood: 3 });
      s.seats[0]!.minions.push(makeMinion("A2", "Alice", { blood: 3, title: "prince" }));
      withAbility(find(s, diana), "Diana Iadanza (G7)");
      s.seats[0]!.hand = [{ id: "kr", name: "Kine Resources Contested" }];
      find(s, "M").blood = 3;
      s.seats[1]!.hand = [{ id: "dt", name: "Delaying Tactics" }];
      tweak(s);
    });
    take(t, (o) => o.startsWith("play:Kine Resources Contested") && o.includes(":V1:"));
    take(t, (o) => o === "play:Delaying Tactics:basic:M:dt");
    return t;
  };
  it("burns 1 blood, cancels the card, and its cost is still paid", () => {
    const t = run("V1");
    const blood = find(t.state, "V1").blood;
    take(t, cancel);
    expect(find(t.state, "V1").blood).toBe(blood - 1);
    expect(t.state.frames.some((f) => f.kind === "referendum")).toBe(true);
    expect(find(t.state, "M").blood).toBe(2);
    expect(t.state.eventLog.some((e) => e.type === "CardResolved" && e.name === "Delaying Tactics")).toBe(false);
  });
  it("not in a referendum another vampire calls, nor without blood", () => {
    expect(until(run("A2"), cancel)).toBe(false);
    // Drained after the call (a drained vampire must hunt, p. 21).
    const dry = run("V1");
    find(dry.state, "V1").blood = 0;
    dry.engine = new VtesEngine(dry.state, testRegistry);
    expect(until(dry, cancel)).toBe(false);
  });
  it("+1 bleed", () => {
    expect(testRegistry["Diana Iadanza (G7)"]!.cryptEntry!().statics.bleed).toBe(1);
  });
});

describe("vampires that print only their sect", () => {
  it.each([
    [200674, "Janine (G4)", "Sabbat."],
    [200437, "Esoara (G4)", "Sabbat."],
    [200902, "Malcolm (G5)", "Independent."],
  ] as const)("%s %s has no ability", (id, name, printed) => {
    expect(text(id)).toBe(printed);
    const entry = testRegistry[name]!.cryptEntry!();
    expect(entry.statics).toEqual({});
    expect(entry.tags).toEqual([]);
    const t = game((s) => { withAbility(find(s, "V1"), name); });
    expect(ids(t).some((o) => o.includes(name.split(" ")[0]!) && /^(ability|act):/.test(o))).toBe(false);
  });
});
