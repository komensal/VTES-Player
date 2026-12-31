/**
 * Wave 558 — Song of Pan, Huitzilopochtli, Arika, Queen Anne, Fabrizia,
 * Effie Lowery, Fode Kourouma, Urenna Bunu. Official text: data/vtes-raw.json.
 * docs/song-of-pan-arika-design.md
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay, TurnFrame } from "../../src/engine/index.ts";
import { conditionalStaticNoAction, currentBleed, VtesEngine } from "../../src/engine/index.ts";
import { importCryptCard } from "../../src/ui/cardinfo.ts";
import { makeAlly, makeMinion, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };

const find = (s: GameState, id: string): MinionState =>
  s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;
const ids = (t: T) => t.engine.decision()?.options.map((o) => o.id) ?? [];
const turnOf = (s: GameState) => s.frames[0] as TurnFrame;
function passive(t: T) {
  const o = ids(t);
  t.engine.choose(o.includes("pass") ? "pass" : o.includes("end") ? "end" : o[0]!);
}
function until(t: T, match: (o: string) => boolean, limit = 40): string | null {
  for (let i = 0; i < limit; i++) {
    const hit = ids(t).find(match);
    if (hit) return hit;
    passive(t);
  }
  return null;
}
const take = (t: T, match: (o: string) => boolean) => {
  const hit = until(t, match);
  if (!hit) throw new Error(`never offered: ${ids(t).join(" ")}`);
  t.engine.choose(hit);
};
function start(phase: TurnFrame["phase"], tweak: (s: GameState) => void): T {
  const state = threeSeatGame();
  for (const s of state.seats) {
    s.hand = [];
    s.library = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ id: `${s.id}f${n}`, name: "Sermon of Caine" }));
  }
  Object.assign(turnOf(state), { phase, unlockAbilitiesDone: phase !== "unlock" });
  tweak(state);
  return { state, engine: new VtesEngine(state, testRegistry) };
}
function entryOf(m: MinionState, name: string): void {
  const c = testRegistry[name]!.cryptEntry!();
  m.name = name;
  m.attached.push({ card: { id: m.id, name }, controller: m.controller, owner: m.controller,
    locked: false, usedThisPhase: false, statics: c.statics, tags: c.tags });
}
const perm = (id: string, name: string, seat: string, tags: string[], extra: Partial<PermanentInPlay> = {}): PermanentInPlay =>
  ({ card: { id, name }, controller: seat, owner: seat, locked: false, usedThisPhase: false, statics: {}, tags, ...extra });
const changeling = (id: string, seat: string, life: number): MinionState => {
  const a = makeAlly(id, seat, life, { name: "Test Changeling", clan: null, sect: null });
  a.attached.push(perm(id, "Test Changeling", seat, ["changeling"]));
  return a;
};
const mortal = (id: string, seat: string): MinionState => makeAlly(id, seat, 2, { name: "War Ghoul", clan: null, sect: null });

describe("Song of Pan", () => {
  const setup = (clan: string | null) =>
    start("minion", (s) => {
      Object.assign(find(s, "V1"), { clan, blood: 4 });
      s.seats[0]!.hand = [{ id: "sp", name: "Song of Pan" }];
      s.seats[0]!.pool = 10;
    });
  const isPlay = (o: string) => o.includes("Song of Pan");

  it("needs a Kiasyd", () => {
    expect(ids(setup("Kiasyd")).some(isPlay)).toBe(true);
    expect(ids(setup("Ventrue")).some(isPlay)).toBe(false);
  });

  it("is a +1 stealth action costing 1 pool that unlocks the actor and goes in play, giving +1 bleed", () => {
    const t = setup("Kiasyd");
    take(t, isPlay);
    for (let i = 0; i < 80 && t.state.frames.length > 1; i++) passive(t);
    expect(t.state.seats[0]!.pool).toBe(9);
    expect(t.state.seats[0]!.permanents.map((p) => p.card.name)).toEqual(["Song of Pan"]);
    expect(t.state.seats[0]!.permanents[0]!.aura).toEqual({ scope: "global", clan: "Kiasyd", orAllyTag: "changeling", bleed: 1 });
    expect(find(t.state, "V1").locked).toBe(false);
  });

  const inPlay = (s: GameState) => {
    s.seats[0]!.permanents.push(perm("sp", "Song of Pan", "Alice", ["Song of Pan"],
      { aura: { scope: "global", clan: "Kiasyd", orAllyTag: "changeling", bleed: 1 } }));
  };

  it("+1 bleed for Kiasyd and changeling allies of any Methuselah, not for others", () => {
    const bleedOfMinion = (who: string, withSong: boolean) => {
      const t = start("minion", (s) => {
        if (withSong) inPlay(s);
        find(s, "V1").clan = "Kiasyd";
        s.seats[0]!.minions.push(changeling("CH", "Alice", 2), mortal("MO", "Alice"));
        s.seats[1]!.minions.push(changeling("CH2", "Bob", 2));
        turnOf(s).seat = who === "CH2" ? "Bob" : "Alice";
      });
      t.engine.choose(`bleed:${who}`);
      const af = t.state.frames.find((f) => f.kind === "action")!;
      return currentBleed(t.state, af as never);
    };
    for (const who of ["V1", "CH", "CH2"]) expect(bleedOfMinion(who, true)).toBe(bleedOfMinion(who, false) + 1);
    expect(bleedOfMinion("MO", true)).toBe(bleedOfMinion("MO", false));
  });

  it("burns in its controller's discard phase and damages each non-bleeding Kiasyd or changeling ally they control", () => {
    const t = start("discard", (s) => {
      turnOf(s).phase = "influence";
      inPlay(s);
      const turn = turnOf(s).turnNumber;
      Object.assign(find(s, "V1"), { clan: "Kiasyd", blood: 4 });
      s.seats[0]!.minions.push(
        makeMinion("BLED", "Alice", { clan: "Kiasyd", blood: 4, bledSeats: { Bob: turn } }),
        makeMinion("OLD", "Alice", { clan: "Kiasyd", blood: 4, bledSeats: { Bob: turn - 1 } }),
        makeMinion("OTHER", "Alice", { clan: "Ventrue", blood: 4 }),
        changeling("CH", "Alice", 3), mortal("MO", "Alice"));
      find(s, "W").clan = "Kiasyd";
    });
    for (let i = 0; i < 30 && t.state.seats[0]!.permanents.length > 0; i++) passive(t);
    expect(t.state.seats[0]!.permanents).toEqual([]);
    const blood = (id: string) => find(t.state, id).blood;
    expect([blood("V1"), blood("OLD"), blood("CH")]).toEqual([3, 3, 2]);
    expect([blood("BLED"), blood("OTHER"), blood("MO"), blood("W")]).toEqual([4, 4, 2, 3]);
  });

  it("does nothing in another Methuselah's discard phase", () => {
    const t = start("influence", (s) => {
      inPlay(s);
      find(s, "V1").clan = "Kiasyd";
      turnOf(s).seat = "Bob";
    });
    for (let i = 0; i < 6 && turnOf(t.state).seat === "Bob"; i++) passive(t);
    expect(t.state.seats[0]!.permanents.length).toBe(1);
  });

  it("Shadow Court Satyr enters as a changeling", () => {
    const spec = testRegistry["Shadow Court Satyr"]!;
    expect(spec.permanentTags).toContain("changeling");
  });
});

describe("Huitzilopochtli", () => {
  const setup = (tweak: (s: GameState) => void = () => {}) =>
    start("master", (s) => {
      entryOf(find(s, "V1"), "Huitzilopochtli (G2)");
      turnOf(s).masterActionsLeft = 1;
      s.seats[0]!.pool = 10;
      tweak(s);
    });
  const ab = (o: string) => o.startsWith("ability:Huitzilopochtli (G2):");

  it("burns 1 pool for +1 master phase action, once per master phase", () => {
    const t = setup();
    take(t, ab);
    expect(t.state.seats[0]!.pool).toBe(9);
    expect(turnOf(t.state).masterActionsLeft).toBe(2);
    expect(ids(t).some(ab)).toBe(false);
  });

  it("works with no master phase action left", () => {
    const t = setup((s) => { turnOf(s).masterActionsLeft = 0; });
    take(t, ab);
    expect(turnOf(t.state).masterActionsLeft).toBe(1);
  });

  it("is not offered while not ready, nor in another Methuselah's master phase", () => {
    expect(ids(setup()).some(ab)).toBe(true);
    expect(ids(setup((s) => { find(s, "V1").inTorpor = true; })).some(ab)).toBe(false);
    expect(ids(setup((s) => { turnOf(s).seat = "Bob"; })).some(ab)).toBe(false);
  });
});

describe("Arika", () => {
  // Carol's prey is Alice.
  const setup = (tweak: (s: GameState) => void = () => {}) =>
    start("unlock", (s) => {
      entryOf(find(s, "N"), "Arika (G2)");
      s.seats[0]!.pool = 10;
      s.seats[0]!.permanents.push(perm("l1", "Ennoia's Theater", "Alice", ["location"]));
      find(s, "V1").attached.push(perm("l2", "Secure Haven", "Alice", ["location"]));
      s.seats[0]!.permanents.push(perm("x1", "Army of Rats", "Alice", []));
      tweak(s);
    });
  const ab = (o: string) => o.startsWith("ability:Arika (G2):");
  const ch = (o: string) => o.startsWith("choice:Arika (G2):");
  const inPlayIds = (s: GameState) => [
    ...s.seats[0]!.permanents.map((p) => p.card.id), ...find(s, "V1").attached.map((p) => p.card.id)];

  it("8713.200135 ANK 20200629: offered among the prey's unlock effects, so locations can be used first", () => {
    const t = setup();
    expect(ids(t).some(ab)).toBe(true);
    // Nothing is taken before the prey lets it resolve.
    expect(inPlayIds(t.state)).toContain("l1");
    expect(inPlayIds(t.state)).toContain("l2");
  });

  it("the prey pays 1 pool or burns each location, attached ones included, other cards not", () => {
    const t = setup();
    expect(until(t, ch)).not.toBeNull();
    expect(ids(t).some((o) => o.includes(":pool:"))).toBe(true);
    expect(ids(t).some((o) => o.includes(":burn:"))).toBe(true);
    const asked: string[] = [];
    for (let i = 0; i < 2; i++) {
      const o = ids(t).find((x) => x.includes(i === 0 ? ":pool:" : ":burn:"))!;
      asked.push(o.split(":").pop()!);
      t.engine.choose(o);
    }
    expect(asked.sort()).toEqual(["l1", "l2"]);
    expect(t.state.seats[0]!.pool).toBe(9);
    expect(inPlayIds(t.state).filter((id) => id.startsWith("l")).length).toBe(1);
    expect(inPlayIds(t.state)).toContain("x1");
  });

  it("8714.200135 ANK 20250121: once per unlock phase; a later location is unaffected", () => {
    const t = setup();
    take(t, ab);
    take(t, (o) => o.includes(":pool:"));
    take(t, (o) => o.includes(":pool:"));
    t.state.seats[0]!.permanents.push(perm("l3", "Ennoia's Theater", "Alice", ["location"]));
    expect(ids(t).some(ab)).toBe(false);
    for (let i = 0; i < 10 && turnOf(t.state).phase === "unlock"; i++) {
      expect(ids(t).some(ch)).toBe(false);
      passive(t);
    }
    expect(t.state.seats[0]!.pool).toBe(8);
    expect(inPlayIds(t.state)).toContain("l3");
  });

  it("does nothing when Arika is not ready, or in a non-prey's unlock phase", () => {
    for (const tweak of [
      (s: GameState) => { find(s, "N").inTorpor = true; },
      (s: GameState) => { turnOf(s).seat = "Bob"; s.seats[1]!.permanents.push(perm("b1", "Powerbase: Montreal", "Bob", ["location"])); },
    ]) {
      const t = setup(tweak);
      for (let i = 0; i < 10 && turnOf(t.state).phase === "unlock"; i++) {
        expect(ids(t).some(ab) || ids(t).some(ch)).toBe(false);
        passive(t);
      }
      expect(inPlayIds(t.state)).toContain("l1");
    }
  });
});

describe("printed statics and traits", () => {
  it("Queen Anne (G2) bleeds +1, and +1 more against a Methuselah with a ready Tremere", () => {
    const bleed = (clan: string, torpid = false) => {
      const t = start("minion", (s) => {
        entryOf(find(s, "V1"), "Queen Anne (G2)");
        Object.assign(find(s, "W"), { clan, inTorpor: torpid });
      });
      t.engine.choose("bleed:V1");
      return currentBleed(t.state, t.state.frames.find((f) => f.kind === "action") as never);
    };
    expect(bleed("Tremere")).toBe(3);
    expect(bleed("Tremere", true)).toBe(2);
    expect(bleed("Tremere antitribu")).toBe(2);
    expect(bleed("Ventrue")).toBe(2);
  });

  it("8779.200452 PIB 20150713: Fabrizia has her votes only if her prey controls a ready Camarilla vampire", () => {
    const votes = (tweak: (s: GameState) => void) => {
      const s = threeSeatGame();
      entryOf(find(s, "V1"), "Fabrizia Contreraz (G4)");
      find(s, "W").sect = "camarilla";
      tweak(s);
      return conditionalStaticNoAction(s, find(s, "V1"), "votes");
    };
    expect(votes(() => {})).toBe(0);
    expect(votes((s) => { find(s, "W").inTorpor = true; })).toBe(-2);
    expect(votes((s) => { find(s, "W").sect = "sabbat"; })).toBe(-2);
  });

  it("Effie Lowery is a Sterile Sabbat Ahrimane", () => {
    const c = importCryptCard(200404);
    expect([c.sterile, c.sect, c.clan, c.capacity]).toEqual([true, "sabbat", "Ahrimane", 5]);
    expect(importCryptCard(200472).sterile).toBeFalsy();
  });

  it("Fode Kourouma and Urenna Bunu are Laibon Guruhi with no other ability", () => {
    for (const [id, name, cap] of [[200472, "Fode Kourouma (G4)", 5], [201414, "Urenna Bunu (G4)", 4]] as const) {
      const c = importCryptCard(id);
      expect([c.sect, c.clan, c.capacity]).toEqual(["laibon", "Guruhi", cap]);
      expect(testRegistry[name]!.cryptEntry!().statics).toEqual({});
    }
  });
});
