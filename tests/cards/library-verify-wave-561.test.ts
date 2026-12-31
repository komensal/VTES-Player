/**
 * Wave 561 — tier-0 crypt abilities (docs/tier0-crypt-abilities-3-design.md).
 * Official text: data/vtes-raw.json.
 *
 * Khalu, group G00058 "Cancel":
 *   LSJ 20061013: covered by the LSJ 20061207 test (same window).
 *   RBK playing-a-card, RBK cancel-a-card: covered by the same tests.
 *   LSJ 20011023: covered by the LSJ 20080630 test.
 *   LSJ 19980212: covered by the ANK 20190104 test.
 *   LSJ 20060106: not applicable — the ability is keyed on the pending card
 *   frame, whatever the card was played from.
 */
import { describe, expect, it } from "vitest";
import type { ActionFrame, GameState, MinionState, TurnFrame } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { currentBleed, currentIntercept, currentStealth, prospectiveBleed } from "../../src/engine/derived.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };

const find = (s: GameState, id: string): MinionState =>
  s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;
const ids = (t: T) => t.engine.decision()?.options.map((o) => o.id) ?? [];
function passive(t: T) {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ??
    dp.options.find((x) => x.id === "strike:hand") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, o.id]]);
}
function until(t: T, match: (o: string) => boolean, limit = 60): string | undefined {
  for (let i = 0; i < limit; i++) {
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
/** Pass until `seat` is asked. */
const toSeat = (t: T, seat: string) => {
  for (let i = 0; i < 10 && t.engine.decision()!.seat !== seat; i++) passive(t);
};
const action = (t: T) => t.state.frames.find((f) => f.kind === "action") as ActionFrame | undefined;
const settle = (t: T) => { for (let i = 0; i < 80 && t.state.frames.length > 1; i++) passive(t); };

/** Make `m` the named crypt card, with its own printed ability on it. */
function become(m: MinionState, name: string): MinionState {
  const c = testRegistry[name]!.cryptEntry!();
  m.name = name;
  m.attached.push({ card: { id: m.id, name }, controller: m.controller, owner: m.controller,
    locked: false, usedThisPhase: false, statics: c.statics, tags: c.tags, ...(c.aura ? { aura: c.aura } : {}) });
  return m;
}
function start(tweak: (s: GameState) => void): T {
  const state = threeSeatGame();
  for (const s of state.seats) {
    s.pool = 20;
    s.hand = [];
    s.library = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ id: `${s.id}f${n}`, name: "Sermon of Caine" }));
  }
  tweak(state);
  return { state, engine: new VtesEngine(state, testRegistry) };
}

describe("Helena (G3)", () => {
  const wake = (o: string) => o.startsWith("ability:Helena (G3):") && o.endsWith(":wake");
  const bobHand = ["Spirit's Touch", "Legwork", "On the Qui Vive", "Deflection"];
  const setup = (over: Partial<MinionState> = {}, extra?: (s: GameState) => void) =>
    start((s) => {
      Object.assign(become(find(s, "W"), "Helena (G3)"),
        { locked: true, blood: 5, capacity: 10, disciplines: { aus: "superior", dom: "superior" } }, over);
      find(s, "V1").turnStealth = 1;
      s.seats[1]!.hand = bobHand.map((name, i) => ({ id: `h${i}`, name }));
      extra?.(s);
    });
  const declare = (t: T) => { take(t, (o) => o === "bleed:V1"); toSeat(t, "Bob"); };
  const plays = (t: T, name: string) => ids(t).filter((o) => o.startsWith(`play:${name}:`) && o.includes(":W:"));

  it("may burn 1 blood while locked and ready, then attempt to block while staying locked", () => {
    const t = setup();
    declare(t);
    expect(ids(t)).not.toContain("block:W");
    take(t, wake);
    expect([find(t.state, "W").blood, find(t.state, "W").locked]).toEqual([4, true]);
    toSeat(t, "Bob");
    expect(ids(t)).toContain("block:W");
    expect(ids(t).some(wake)).toBe(false);
  });

  it("plays reaction cards requiring Auspex, not other reactions; a wake card stays playable", () => {
    const t = setup();
    declare(t);
    take(t, wake);
    take(t, (o) => o === "block:W");
    toSeat(t, "Bob");
    expect(plays(t, "Spirit's Touch")).not.toEqual([]);
    expect(plays(t, "Legwork")).toEqual([]);
    expect(plays(t, "On the Qui Vive")).not.toEqual([]);
    // Control: unlocked, the same moment offers Legwork.
    const u = setup({ locked: false });
    declare(u);
    take(u, (o) => o === "block:W");
    toSeat(u, "Bob");
    expect(plays(u, "Legwork")).not.toEqual([]);
  });

  it("does not get a Dominate reaction out of it, and a full wake lifts the limit", () => {
    const deflects = (t: T) => ids(t).some((o) => o.startsWith("play:Deflection:") && o.includes(":W:"));
    const reaches = (t: T) => until(t, (o) => o.startsWith("play:Deflection:") && o.includes(":W:"), 8) !== undefined;
    const t = setup();
    declare(t);
    take(t, wake);
    expect(deflects(t)).toBe(false);
    expect(reaches(t)).toBe(false);
    expect(reaches((() => { const u = setup({ locked: false }); declare(u); return u; })())).toBe(true);
    const f = setup();
    declare(f);
    take(f, wake);
    toSeat(f, "Bob");
    take(f, (o) => o.startsWith("play:On the Qui Vive:"));
    expect(reaches(f)).toBe(true);
  });

  it("is not offered unlocked, with no blood, or in torpor", () => {
    for (const over of [{ locked: false }, { blood: 0 }, { inTorpor: true }]) {
      const t = setup(over);
      declare(t);
      expect(until(t, wake, 8)).toBeUndefined();
    }
  });

  it("the wake ends with the action", () => {
    const t = setup();
    declare(t);
    take(t, wake);
    settle(t);
    expect([find(t.state, "W").awake, find(t.state, "W").wakeLimit]).toEqual([false, undefined]);
  });

  it("costs a pool more under Burden the Mind", () => {
    const t = setup({}, (s) => {
      find(s, "W").attached.push({ card: { id: "bm", name: "Burden the Mind" }, controller: "Alice", owner: "Alice",
        locked: false, usedThisPhase: false, statics: { unlockEffectPoolTax: 1 }, tags: [] });
    });
    declare(t);
    take(t, wake);
    expect(t.state.seats[1]!.pool).toBe(19);
  });

  it("has +1 bleed", () => {
    const t = setup();
    expect(prospectiveBleed(t.state, find(t.state, "W"), "Carol")).toBe(2);
  });
});

describe("Khalu (G3)", () => {
  const cancel = (o: string) => o.startsWith("ability:Khalu (G3):") && o.endsWith(":cancel");
  const setup = (blood = 6, seat = "Bob", extra?: (s: GameState) => void) =>
    start((s) => {
      s.seats.push({ ...structuredClone(s.seats[2]!), id: "Dave", minions: [makeMinion("D", "Dave")], hand: [] });
      const id = { Alice: "V1", Bob: "W", Carol: "N", Dave: "D" }[seat]!;
      Object.assign(become(find(s, id), "Khalu (G3)"), { blood, capacity: 7 });
      s.seats[0]!.hand = [
        { id: "c1", name: "Conditioning" },
        { id: "c2", name: "Conditioning" },
        { id: "t1", name: "Threats" },
      ];
      find(s, "V1").blood = 4;
      extra?.(s);
    });
  const conditioning = (t: T) => {
    take(t, (o) => o === "bleed:V1");
    take(t, (o) => o.startsWith("play:Conditioning:") && o.endsWith(":c1"));
  };
  const offered = (t: T, seat: string) => {
    toSeat(t, seat);
    return t.engine.decision()!.seat === seat && ids(t).some(cancel);
  };

  it("LSJ 20061207: only passing and cancelling in the window; 5 blood cancels, and no cost is paid", () => {
    const t = setup();
    conditioning(t);
    expect(offered(t, "Bob")).toBe(true);
    expect(ids(t).filter((o) => o !== "pass" && !cancel(o))).toEqual([]);
    take(t, cancel);
    expect([find(t.state, "W").blood, find(t.state, "V1").blood]).toEqual([1, 4]);
    expect(currentBleed(t.state, action(t)!)).toBe(1);
  });

  it("ANK 20190104, LSJ 20030224: the same modifier cannot be replayed, another limited one can", () => {
    const t = setup();
    conditioning(t);
    take(t, cancel);
    until(t, (o) => o.startsWith("play:Threats:"));
    expect(ids(t).some((o) => o.startsWith("play:Threats:"))).toBe(true);
    expect(ids(t).some((o) => o.startsWith("play:Conditioning:"))).toBe(false);
  });

  it("is the prey's and predator's cards only, never its own or a stranger's", () => {
    for (const seat of ["Bob", "Dave"]) {
      const t = setup(6, seat);
      conditioning(t);
      expect(offered(t, seat)).toBe(true);
    }
    for (const seat of ["Carol", "Alice"]) {
      const t = setup(6, seat);
      conditioning(t);
      expect(offered(t, seat)).toBe(false);
    }
  });

  it("needs 5 blood", () => {
    for (const [blood, yes] of [[5, true], [4, false]] as const) {
      const t = setup(blood);
      conditioning(t);
      expect(offered(t, "Bob")).toBe(yes);
    }
  });

  it("cancels a minion card only, not a master", () => {
    const t = setup(6, "Bob", (s) => {
      Object.assign(s.frames[0] as TurnFrame, { phase: "master", masterActionsLeft: 1 });
      s.seats[0]!.hand = [{ id: "bd", name: "Blood Doll" }];
    });
    take(t, (o) => o.startsWith("play:Blood Doll:"));
    expect(offered(t, "Bob")).toBe(false);
  });

  it("cancels an action card: the actor is not locked", () => {
    const t = setup(6, "Bob", (s) => { s.seats[0]!.hand = [{ id: "ch", name: "Computer Hacking" }]; });
    take(t, (o) => o.startsWith("play:Computer Hacking:"));
    expect(offered(t, "Bob")).toBe(true);
    take(t, cancel);
    settle(t);
    expect([find(t.state, "V1").locked, t.state.seats[1]!.pool]).toEqual([false, 20]);
  });

  it("LSJ 20080630: a \"do not replace\" card that is canceled is replaced at once", () => {
    const t = setup(6, "Alice", (s) => {
      Object.assign(find(s, "V1"), { blood: 6 });
      find(s, "V1").turnStealth = 1;
      s.seats[1]!.hand = [{ id: "lw", name: "Legwork" }];
    });
    take(t, (o) => o === "bleed:V1");
    take(t, (o) => o === "block:W");
    take(t, (o) => o.startsWith("play:Legwork:"));
    expect(offered(t, "Alice")).toBe(true);
    take(t, cancel);
    for (let i = 0; i < 10 && t.state.frames.some((f) => f.kind === "cardPlay"); i++) passive(t);
    expect(t.state.seats[1]!.hand.map((c) => c.id)).toEqual(["Bobf1"]);
    expect(t.state.seats[1]!.delayedDraws).toBe(0);
  });
});

describe("Ira Rivers (G3)", () => {
  const draw = (o: string) => o.startsWith("choice:Ira Rivers (G3):") && o.includes(":draw:");
  const setup = (card = "Spirit's Touch", filler = 0) =>
    start((s) => {
      Object.assign(become(find(s, "W"), "Ira Rivers (G3)"), { blood: 5, capacity: 7, disciplines: { aus: "basic" } });
      find(s, "V1").turnStealth = 1;
      s.seats[1]!.hand = [{ id: "r", name: card },
        ...Array.from({ length: filler }, (_, i) => ({ id: `x${i}`, name: "Sermon of Caine" }))];
    });
  const playReaction = (t: T, card: string) => {
    take(t, (o) => o === "bleed:V1");
    take(t, (o) => o === "block:W");
    take(t, (o) => o.startsWith(`play:${card}:`));
  };

  it("may draw an additional card after playing an Auspex card", () => {
    const t = setup();
    playReaction(t, "Spirit's Touch");
    expect(ids(t).filter(draw).map((o) => o.split(":").pop())).toEqual(["yes", "no"]);
    take(t, (o) => o.endsWith(":draw:yes"));
    // The replacement and the extra card.
    expect(t.state.seats[1]!.hand.map((c) => c.id)).toEqual(["Bobf1", "Bobf2"]);
  });

  it("may decline, and is not asked for a card without Auspex", () => {
    const t = setup();
    playReaction(t, "Spirit's Touch");
    take(t, (o) => o.endsWith(":draw:no"));
    expect(t.state.seats[1]!.hand.map((c) => c.id)).toEqual(["Bobf1"]);
    const u = setup("Legwork");
    playReaction(u, "Legwork");
    expect(ids(u).some(draw)).toBe(false);
  });

  it("discards down to hand size afterward", () => {
    const t = setup("Spirit's Touch", 6);
    playReaction(t, "Spirit's Touch");
    take(t, (o) => o.endsWith(":draw:yes"));
    expect(ids(t).some((o) => o.includes("handSizeDown"))).toBe(true);
    take(t, (o) => o.includes("handSizeDown"));
    expect(t.state.seats[1]!.hand.length).toBe(7);
  });

  it("has +1 intercept against political actions only", () => {
    const t = start((s) => {
      become(find(s, "W"), "Ira Rivers (G3)");
      s.seats[0]!.hand = [{ id: "krc", name: "Kine Resources Contested" }];
    });
    take(t, (o) => o.startsWith("play:Kine Resources Contested:"));
    until(t, (o) => o === "block:W");
    expect(currentIntercept(t.state, action(t)!.actionId, "W")).toBe(1);
    const u = start((s) => { become(find(s, "W"), "Ira Rivers (G3)"); });
    take(u, (o) => o === "bleed:V1");
    expect(currentIntercept(u.state, action(u)!.actionId, "W")).toBe(0);
  });
});

describe("Tryphosa (G4)", () => {
  const setup = (clan = "Malkavian", torpid = false, extra?: (s: GameState) => void) =>
    start((s) => {
      Object.assign(become(find(s, "N"), "Tryphosa (G4)"), { clan: "Malkavian", inTorpor: torpid, blood: 5 });
      Object.assign(find(s, "V1"), { clan, blood: 3 });
      find(s, "W").strength = 0;
      extra?.(s);
    });
  const bleed = (t: T) => take(t, (o) => o === "bleed:V1");

  it("another Methuselah's Malkavian bleeds at +1 stealth and pays 1 blood on success", () => {
    const t = setup();
    bleed(t);
    expect(currentStealth(t.state, action(t)!.actionId)).toBe(1);
    expect(find(t.state, "V1").blood).toBe(3);
    settle(t);
    expect([find(t.state, "V1").blood, t.state.seats[1]!.pool]).toEqual([2, 19]);
  });

  it("leaves other clans alone, and does nothing from torpor", () => {
    for (const t of [setup("Ventrue"), setup("Malkavian", true)]) {
      bleed(t);
      expect(currentStealth(t.state, action(t)!.actionId)).toBe(0);
      settle(t);
      expect([find(t.state, "V1").blood, t.state.seats[1]!.pool]).toEqual([3, 19]);
    }
  });

  it("PIB 20121031: the additional blood is not paid if the action does not succeed", () => {
    const t = setup("Malkavian", false, (s) => { find(s, "W").turnStealth = 0;
      find(s, "W").attached.push({ card: { id: "eye", name: "x" }, controller: "Bob", owner: "Bob",
        locked: false, usedThisPhase: false, statics: { intercept: 1 }, tags: [] }); });
    bleed(t);
    take(t, (o) => o === "block:W");
    settle(t);
    expect([find(t.state, "V1").blood, t.state.seats[1]!.pool]).toEqual([3, 20]);
  });

  it("an unpayable cost leaves the bleed with no effect", () => {
    const t = setup();
    bleed(t);
    find(t.state, "V1").blood = 0;
    settle(t);
    expect(t.state.seats[1]!.pool).toBe(20);
  });

  it("a bleed card the vampire cannot also pay the toll for is not offered", () => {
    const vermin = (clan: string) => setup(clan, false, (s) => {
      Object.assign(find(s, "V1"), { blood: 1 });
      s.seats[0]!.hand = [{ id: "v", name: "Vermin Channel" }];
    });
    const offers = (t: T) => ids(t).some((o) => o.startsWith("play:Vermin Channel:"));
    const control = vermin("Nosferatu antitribu");
    expect(offers(control)).toBe(true);
    const tolled = vermin("Nosferatu antitribu");
    // A fresh object: the attached statics are the registry's own.
    find(tolled.state, "N").attached[0]!.statics = { clanBleedToll: { clan: "Nosferatu antitribu", blood: 1, stealth: 1 } };
    expect(offers({ state: tolled.state, engine: new VtesEngine(tolled.state, testRegistry) })).toBe(false);
  });

  it("her own bleed is a Malkavian's too", () => {
    const t = setup("Ventrue", false, (s) => { (s.frames[0] as TurnFrame).seat = "Carol"; });
    take(t, (o) => o === "bleed:N");
    expect(currentStealth(t.state, action(t)!.actionId)).toBe(1);
    settle(t);
    expect(find(t.state, "N").blood).toBe(4);
  });

  it("has no stealth on her other actions", () => {
    const t = setup("Ventrue", false, (s) => { (s.frames[0] as TurnFrame).seat = "Carol"; });
    take(t, (o) => o === "hunt:N");
    // The hunt's own +1 and nothing more.
    expect(currentStealth(t.state, action(t)!.actionId)).toBe(1);
  });
});

describe("Alonso Petrodon (G5)", () => {
  const setup = () =>
    start((s) => {
      become(find(s, "V1"), "Alonso Petrodon (G5)");
      Object.assign(find(s, "V1"), { blood: 8, capacity: 10 });
      Object.assign(find(s, "W"), { sect: "anarch", blood: 3, strength: 0 });
      Object.assign(find(s, "M"), { sect: "camarilla", blood: 3 });
      s.seats[1]!.minions.push(makeMinion("R", "Bob", { sect: "anarch", inTorpor: true, blood: 2 }));
      Object.assign(find(s, "N"), { sect: "anarch", blood: 3 });
    });
  const bloods = (t: T) => ["W", "M", "R", "N"].map((id) => find(t.state, id).blood);

  it("burns 1 from each anarch the bled Methuselah controls, torpid ones too", () => {
    const t = setup();
    take(t, (o) => o === "bleed:V1");
    settle(t);
    expect(bloods(t)).toEqual([2, 3, 1, 3]);
    expect(find(t.state, "R").inTorpor).toBe(true);
    expect(t.state.seats[1]!.pool).toBe(18);
  });

  it("does nothing when the bleed is blocked", () => {
    const t = setup();
    take(t, (o) => o === "bleed:V1");
    take(t, (o) => o === "block:W");
    settle(t);
    expect([find(t.state, "M").blood, find(t.state, "R").blood]).toEqual([3, 2]);
  });

  it("does nothing for another vampire's bleed", () => {
    const t = setup();
    t.state.seats[0]!.minions.push(makeMinion("V2", "Alice"));
    take(t, (o) => o === "bleed:V2");
    settle(t);
    expect(bloods(t)).toEqual([3, 3, 2, 3]);
  });
});

describe("Orlando Oriundus (G4)", () => {
  const HALL = "Hall of Hades' Court";
  const setup = (orlando: "Alice" | "Bob" | null, torpid = false) =>
    start((s) => {
      Object.assign(find(s, "V1"), { title: "prince", sect: "camarilla", capacity: 8, blood: 6 });
      s.seats[0]!.minions.push(makeMinion("V2", "Alice", { capacity: 8, blood: 6, disciplines: { tem: "superior" } }));
      if (orlando) {
        const seat = s.seats[orlando === "Alice" ? 0 : 1]!;
        seat.minions.push(makeMinion("O", orlando, { blood: 6, capacity: 9, inTorpor: torpid }));
        become(find(s, "O"), "Orlando Oriundus (G4)");
      }
      s.seats[0]!.hand = [{ id: "krc", name: "Kine Resources Contested" }, { id: "h1", name: HALL }];
    });
  const call = (t: T) => {
    take(t, (o) => o.startsWith("play:Kine Resources Contested:"));
    until(t, (o) => o.startsWith("vote:"));
  };
  const tally = (t: T) => {
    for (let i = 0; i < 60 && t.state.frames.some((f) => f.kind === "referendum"); i++) {
      const own = ids(t).find((o) => o.startsWith("vote:V1:for"));
      if (own) runTrace(t.engine, [[t.engine.decision()!.seat, own]]);
      else passive(t);
    }
    const done = t.state.eventLog.find((e) => e.type === "ReferendumResolved");
    return done?.type === "ReferendumResolved" ? done.votesFor : -1;
  };

  it("doubles his controller's vampires' votes at the tally, not another Methuselah's", () => {
    const base = setup(null);
    call(base);
    const plain = tally(base);
    const mine = setup("Alice");
    call(mine);
    expect(tally(mine)).toBe(plain + 2);
    const theirs = setup("Bob");
    call(theirs);
    expect(tally(theirs)).toBe(plain);
    const asleep = setup("Alice", true);
    call(asleep);
    expect(tally(asleep)).toBe(plain);
  });

  it("bars a printed multiplier on his vampires", () => {
    const offered = (t: T) =>
      until(t, (o) => o.startsWith(`play:${HALL}:superior:V2:multiplier`), 6) !== undefined;
    const base = setup(null);
    call(base);
    expect(offered(base)).toBe(true);
    const mine = setup("Alice");
    call(mine);
    expect(offered(mine)).toBe(false);
  });

  it("has +1 bleed", () => {
    const t = setup("Alice");
    expect(prospectiveBleed(t.state, find(t.state, "O"), "Bob")).toBe(2);
  });
});

describe("Mistress Fanchon (G4)", () => {
  it("searches as a +1 stealth action and has +2 bleed", () => {
    const t = start((s) => {
      Object.assign(become(find(s, "V1"), "Mistress Fanchon (G4)"), { blood: 8, capacity: 11 });
      s.seats[0]!.library = [{ id: "m1", name: ".44 Magnum" }, { id: "d1", name: "Dreams of the Sphinx" }];
    });
    expect(prospectiveBleed(t.state, find(t.state, "V1"), "Bob")).toBe(3);
    take(t, (o) => o.includes("Mistress Fanchon"));
    expect(currentStealth(t.state, action(t)!.actionId)).toBe(1);
  });
});

describe("Socrate Cidibe, Nestor Kaba, Yvette", () => {
  it("print only their sect: no ability of any kind", () => {
    for (const name of ["Socrate Cidibe (G4)", "Nestor Kaba (G4)", "Yvette, The Hopeless (G3)"]) {
      const h = testRegistry[name]!;
      expect(h.cryptEntry!().statics).toEqual({});
      const t = start((s) => { become(find(s, "V1"), name); });
      expect(ids(t).filter((o) => o.startsWith("ability:") || o.startsWith("act:"))).toEqual([]);
      expect(prospectiveBleed(t.state, find(t.state, "V1"), "Bob")).toBe(1);
    }
  });
});
