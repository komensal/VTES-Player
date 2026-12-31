/**
 * Wave 557 — TWDA tier-0: Nose of the Hound, Vulture's Buffet, Caitlin,
 * Iliana, Chandler Hungerford, The Arcadian, Roderick Phillips March,
 * Sahana, Gentha Shale. Official text: data/vtes-raw.json.
 */
import { describe, expect, it } from "vitest";
import type { ActionFrame, GameState, MinionState } from "../../src/engine/index.ts";
import { currentBleed, currentIntercept, currentStealth, VtesEngine } from "../../src/engine/index.ts";
import raw from "../../data/vtes-raw.json";
import { makeMinion, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };

const text = (id: number) =>
  (raw as unknown as Array<{ id: number; card_text: string }>).find((c) => c.id === id)!.card_text;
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
const starts = (p: string) => (o: string) => o.startsWith(p);
/** The action frame, passing through the card play that announces it. */
const action = (t: T): ActionFrame => {
  for (let i = 0; i < 20 && !t.state.frames.some((f) => f.kind === "action"); i++) passive(t);
  return t.state.frames.find((f) => f.kind === "action") as ActionFrame;
};
const fought = (t: T) => t.state.eventLog.some((e) => e.type === "CombatBegan");
const hold = (s: GameState, name: string) => { s.seats[0]!.hand.push({ id: "h1", name }); };

describe("Vulture's Buffet", () => {
  const play = starts("play:Vulture's Buffet:");
  const buffet = (disc: MinionState["disciplines"], tweak: (s: GameState) => void = () => {}) =>
    game((s) => {
      hold(s, "Vulture's Buffet");
      Object.assign(find(s, "V1"), { disciplines: disc, blood: 2 });
      s.seats[1]!.ashHeap = [
        { id: "ally1", name: "Tunnel Runner" },
        { id: "ret1", name: "Raven Spy" },
        { id: "vamp1", name: "Sahana (G4)", crypt: true },
        { id: "eq1", name: ".44 Magnum" },
      ] as never;
      tweak(s);
    });
  const heap = (t: T) => (t.state.seats[1]!.ashHeap ?? []).map((c) => c.id);

  it("G00122 LSJ 20010627: undirected, offers minions and retainers only", () => {
    const t = buffet({ obf: "basic" });
    for (const id of ["ally1", "ret1", "vamp1"]) expect(ids(t).some((o) => o.includes(id))).toBe(true);
    expect(ids(t).some((o) => o.includes("eq1"))).toBe(false);
    take(t, (o) => play(o) && o.includes("ally1"));
    expect(action(t).directed).toBe(false);
    expect(currentStealth(t.state, action(t).actionId)).toBe(1);
  });
  it("8576.102135 ANK 20200421: is a hunt; [obf] hunts 1, removes the card and unlocks", () => {
    const t = buffet({ obf: "basic" });
    take(t, (o) => play(o) && o.includes("vamp1"));
    expect(action(t).actionKind).toBe("hunt");
    settle(t);
    expect(heap(t)).toEqual(["ally1", "ret1", "eq1"]);
    expect(find(t.state, "V1")).toMatchObject({ blood: 3, locked: false });
    expect(t.state.seats[0]!.pool).toBe(20);
  });
  it("[spi] is +1 hunt and no pool; [SPI] also gains 1 pool", () => {
    for (const [level, pool] of [["basic", 20], ["superior", 21]] as const) {
      const t = buffet({ spi: level });
      take(t, (o) => play(o) && o.includes("ret1"));
      settle(t);
      expect(find(t.state, "V1").blood).toBe(4);
      expect(t.state.seats[0]!.pool).toBe(pool);
    }
  });
  it("G00122 ANK 20200420-3: not offered without a target in any ash heap", () => {
    const t = buffet({ obf: "basic" }, (s) => { s.seats[1]!.ashHeap = [{ id: "eq1", name: ".44 Magnum" }]; });
    expect(ids(t).some(play)).toBe(false);
  });
  it("needs [obf] or [spi]", () => {
    expect(ids(buffet({ dom: "superior" })).some(play)).toBe(false);
  });
  it("G00064: once per turn per minion, even after unlocking", () => {
    const t = buffet({ obf: "basic" }, (s) => hold(s, "Vulture's Buffet"));
    t.state.seats[0]!.hand[1]!.id = "h2";
    take(t, (o) => play(o) && o.includes("ally1"));
    settle(t);
    expect(find(t.state, "V1").locked).toBe(false);
    expect(ids(t).some(play)).toBe(false);
  });
  // G00064 RBK action-card-or-card-in-play: the once-per-turn test above.
  // LSJ 20010627, ANK 20180202: undirected — the first test.
  // LSJ 20011204-3, PIB 20130704: [obf] or [spi] suffice — the Discipline cases
  // above; "counts as requiring any/all in hand or ash heap" is not applicable,
  // nothing in this card reads its own requirement there.
});

describe("Nose of the Hound", () => {
  const play = starts("play:Nose of the Hound:");
  const nose = (disc: MinionState["disciplines"], tweak: (s: GameState) => void = () => {}) =>
    game((s) => {
      hold(s, "Nose of the Hound");
      find(s, "V1").disciplines = disc;
      s.seats[0]!.minions.push(makeMinion("own", "Alice", { locked: true }));
      find(s, "W").locked = true;
      tweak(s);
    });
  const at = (t: T, id: string) => ids(t).some((o) => play(o) && o.includes(`:${id}:h1`));

  it("[aus]: +1 stealth, locked minion of another Methuselah, one maneuver", () => {
    const t = nose({ aus: "basic" });
    expect(at(t, "W")).toBe(true);
    expect(at(t, "M")).toBe(false); // unlocked
    expect(at(t, "own")).toBe(false);
    take(t, play);
    expect(currentStealth(t.state, action(t).actionId)).toBe(1);
    expect(action(t).rushRiders?.maneuver).toBe(1);
  });
  it("[spi]: two maneuvers, still locked only; [aus]+[spi] does not make three", () => {
    for (const disc of [{ spi: "basic" }, { spi: "basic", aus: "superior" }] as const) {
      const t = nose(disc);
      expect(at(t, "M")).toBe(false);
      take(t, play);
      expect(action(t).rushRiders?.maneuver).toBe(2);
    }
  });
  it("[SPI]: any ready minion of another Methuselah, never your own", () => {
    const t = nose({ spi: "superior" });
    expect(at(t, "M")).toBe(true);
    expect(at(t, "own")).toBe(false);
    take(t, (o) => play(o) && o.includes(":M:h1"));
    settle(t);
    expect(fought(t)).toBe(true);
  });
  it("G00078 ANK 20210124: fizzles when the locked target is unlocked at resolution", () => {
    for (const unlock of [false, true]) {
      const t = nose({ aus: "basic" });
      take(t, play);
      if (unlock) find(t.state, "W").locked = false;
      settle(t);
      expect(fought(t)).toBe(!unlock);
    }
  });
  it("needs [aus] or [spi]", () => {
    expect(ids(nose({ dom: "superior" })).some(play)).toBe(false);
  });
  // LSJ 20070411, LSJ 20090514: the same fizzle ruling as ANK 20210124 above.
  // LSJ 20011204-3, PIB 20130704: each Discipline alone and both together are
  // covered above; the hand/ash-heap clause is not applicable to this card.
});

describe("Iliana: contracts cannot be placed on her", () => {
  it("prints it", () => expect(text(200626)).toContain("Contracts cannot be placed on Iliana."));
  for (const name of ["Contract", "Priority Contract", "Haqim's Law: Judgment", "Clandestine Contract"]) {
    it(name, () => {
      for (const iliana of [false, true]) {
        const t = game((s) => {
          hold(s, name);
          Object.assign(find(s, "V1"), { clan: "Banu Haqim", sect: "anarch", capacity: 9 });
          if (iliana) withAbility(find(s, "W"), "Iliana (G2)");
          if (name !== "Clandestine Contract") Object.assign(s.frames[0]!, { phase: "master", masterActionsLeft: 1 });
        });
        const onW = ids(t).some((o) => o.startsWith(`play:${name}:`) && o.includes(":W:"));
        const onM = ids(t).some((o) => o.startsWith(`play:${name}:`) && o.includes(":M:"));
        expect(onW).toBe(!iliana);
        expect(onM).toBe(true);
      }
    });
  }
});

describe("Chandler Hungerford: +1 intercept against other Gangrel", () => {
  it("only when the actor is a Gangrel", () => {
    for (const [clan, bonus] of [["Gangrel", 1], ["Brujah", 0]] as const) {
      const t = game((s) => {
        find(s, "V1").clan = clan;
        withAbility(find(s, "W"), "Chandler Hungerford (G2)");
      });
      take(t, (o) => o.startsWith("bleed:"));
      expect(currentIntercept(t.state, action(t).actionId, "W")).toBe(bonus);
      expect(currentIntercept(t.state, action(t).actionId, "M")).toBe(0);
    }
  });
});

describe("The Arcadian: +1 bleed, +1 stealth bleed for 1 blood", () => {
  const act = starts("act:The Arcadian (G5)");
  const arcadian = () => game((s) => { withAbility(find(s, "V1"), "The Arcadian (G5)"); });
  it("the granted action costs 1 blood and bleeds for 2 at +1 stealth", () => {
    const t = arcadian();
    take(t, act);
    expect(action(t).actionKind).toBe("bleed");
    expect(action(t).directed).toBe(true);
    expect(currentStealth(t.state, action(t).actionId)).toBe(1);
    expect(currentBleed(t.state, action(t))).toBe(2);
    settle(t);
    expect(find(t.state, "V1").blood).toBe(5);
    expect(t.state.seats[1]!.pool).toBe(18);
  });
  it("the ordinary bleed gets neither", () => {
    const t = arcadian();
    take(t, (o) => o.startsWith("bleed:"));
    expect(currentStealth(t.state, action(t).actionId)).toBe(0);
    expect(currentBleed(t.state, action(t))).toBe(1);
    settle(t);
    expect(find(t.state, "V1").blood).toBe(6);
  });
});

describe("Roderick Phillips March: your minions +1 stealth on equip actions", () => {
  const equip = (where: "V1" | "W" | "none", torpor = false) => {
    const t = game((s) => {
      hold(s, ".44 Magnum");
      s.seats[0]!.minions.push(makeMinion("G1", "Alice", { blood: 3 }));
      if (where !== "none") withAbility(find(s, where), "Roderick Phillips March (G4)").inTorpor = torpor;
    });
    take(t, (o) => o.startsWith("play:.44 Magnum:") && o.includes(":G1:"));
    return currentStealth(t.state, action(t).actionId);
  };
  it("adds 1 to another minion of yours while he is ready", () => {
    expect(equip("none")).toBe(1);
    expect(equip("V1")).toBe(2);
    expect(equip("V1", true)).toBe(1);
    expect(equip("W")).toBe(1); // another Methuselah's Roderick
  });
  it("not on other actions", () => {
    const t = game((s) => { withAbility(find(s, "V1"), "Roderick Phillips March (G4)"); });
    take(t, (o) => o.startsWith("bleed:"));
    expect(currentStealth(t.state, action(t).actionId)).toBe(0);
  });
});

describe("Gentha Shale: +1 bleed against a ready Follower of Set", () => {
  it("only while the target controls a ready one", () => {
    for (const [clan, torpor, amount] of [["Ministry", false, 2], ["Ministry", true, 1], ["Brujah", false, 1]] as const) {
      const t = game((s) => {
        withAbility(find(s, "V1"), "Gentha Shale (G4)");
        Object.assign(find(s, "W"), { clan, inTorpor: torpor });
      });
      take(t, (o) => o.startsWith("bleed:"));
      expect(currentBleed(t.state, action(t))).toBe(amount);
    }
  });
});

describe("trait-only vampires", () => {
  // Sterile itself is read from the printed text and tested for every
  // sterile crypt card in tests/ui/crypt-sterile.test.ts.
  it("Caitlin and Sahana carry no ability beyond their printed traits", () => {
    expect(text(200233)).toBe("Sabbat bishop.");
    expect(text(201220)).toBe("Sabbat: Sterile.");
    for (const name of ["Caitlin (G2)", "Sahana (G4)"]) {
      expect(testRegistry[name]!.cryptEntry!().statics).toEqual({});
    }
  });
});
