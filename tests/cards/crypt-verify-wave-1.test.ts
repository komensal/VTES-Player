/**
 * Vampires whose printed ability had an empty implementation: statics,
 * play costs, blocking restrictions, rushes and combat grants.
 * openspec change weryfikacja-zasad-i-kart; text from data/vtes-raw.json.
 */
import { describe, expect, it } from "vitest";
import type { ActionFrame, GameState, MinionState, PlayCostCardType } from "../../src/engine/index.ts";
import {
  VtesEngine,
  currentBleed,
  currentIntercept,
  currentStealth,
  handSizeOf,
  huntAmountFor,
  mayAttemptBlock,
  playCostFor,
} from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const actorOf = (s: GameState) => s.seats[0]!.minions[0]!;
const bobOf = (s: GameState) => s.seats[1]!.minions[0]!;

function give(m: MinionState, name: string): MinionState {
  const entry = testRegistry[name]?.cryptEntry?.();
  if (!entry) throw new Error(`no crypt entry for ${name}`);
  m.attached.push({
    card: { id: m.id, name },
    controller: m.controller,
    owner: m.controller,
    locked: false,
    usedThisPhase: false,
    statics: entry.statics,
    tags: entry.tags,
  });
  return m;
}

/** Alice's V1 announces a built-in action; returns the live frame. */
function announce(state: GameState, kind: "bleed" | "hunt" = "bleed") {
  if (kind === "hunt") actorOf(state).blood = 0;
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [["Alice", `${kind}:${actorOf(state).id}`]]);
  const af = state.frames.find((f) => f.kind === "action") as ActionFrame;
  return { engine, af };
}

function optionIds(state: GameState): string[] {
  return new VtesEngine(state, testRegistry).decision()!.options.map((o) => o.id);
}

function price(
  name: string,
  card: { blood?: number; pool?: number; types: PlayCostCardType[]; requires?: string[]; tags?: string[]; outsideAction?: boolean },
) {
  const state = threeSeatGame();
  const m = give(actorOf(state), name);
  const other = makeMinion("V9", "Alice", {});
  state.seats[0]!.minions.push(other);
  const priced = {
    name: "Test Card",
    bloodCost: card.blood ?? 0,
    poolCost: card.pool ?? 0,
    types: card.types,
    requires: card.requires ?? [],
    tags: card.tags ?? [],
    ...(card.outsideAction ? { outsideAction: true } : {}),
  };
  return {
    own: playCostFor(state, priced, m, null, null, null, "Alice"),
    other: playCostFor(state, priced, other, null, null, null, "Alice"),
    printed: { blood: priced.bloodCost, pool: priced.poolCost },
  };
}

describe("play cost abilities apply to the vampire alone, to matching cards", () => {
  it.each([
    ["Rex, The Necronomist (G2)", { types: ["combat"], blood: 1 }, { blood: 2 }, { types: ["reaction"], blood: 1 }],
    ["Jane Sims (G4)", { types: ["reaction"], blood: 1 }, { blood: 2 }, { types: ["combat"], blood: 1 }],
    ["Anne-Marie Bourgeois, Inconnu Recruiter (G5)", { types: ["equipment"], pool: 2 }, { pool: 1 }, { types: ["retainer"], pool: 2 }],
    ["Black Cat (G1)", { types: ["equipment"], pool: 1 }, { pool: 0 }, { types: ["ally"], pool: 1 }],
    ["Martino della Passaglia (G6)", { types: ["equipment"], blood: 2 }, { blood: 1 }, { types: ["equipment"], blood: 2, outsideAction: true }],
    ["Ludmijla Rakoczy (G5)", { types: ["combat"], blood: 1, requires: ["ani"] }, { blood: 0 }, { types: ["combat"], blood: 1, requires: ["pot"] }],
    ["Meshenka (G2)", { types: ["combat"], blood: 1, requires: ["vic"] }, { blood: 0 }, { types: ["combat"], blood: 1, requires: ["pot"] }],
    ["Badr, Shadow of Granada (G5)", { types: ["reaction"], blood: 1, requires: ["obt"] }, { blood: 0 }, { types: ["reaction"], blood: 1 }],
    ["Omme Enberbenight (G4)", { types: ["reaction"], blood: 1, requires: ["myt"] }, { blood: 0 }, { types: ["reaction"], blood: 1 }],
    ["Horrock (G3)", { types: ["combat"], blood: 2, requires: ["pro"] }, { blood: 1 }, { types: ["combat"], blood: 2 }],
    ["Mitru the Hunter (G4)", { types: ["combat"], blood: 1, requires: ["cel"] }, { blood: 0 }, { types: ["combat"], blood: 1 }],
    ["Ági (G6)", { types: ["action"], blood: 1, requires: ["san"] }, { blood: 0 }, { types: ["action"], blood: 1 }],
    ["Una (G3)", { types: ["combat"], blood: 1, requires: ["for"] }, { blood: 0 }, { types: ["action"], blood: 1, requires: ["for"] }],
    ["Rosemarie (G4)", { types: ["combat"], blood: 0 }, { blood: 1 }, { types: ["combat"], blood: 0, requires: ["for"] }],
    ["Jenna Cross (G4)", { types: ["action"], blood: 1 }, { blood: 2 }, { types: ["action"], blood: 0 }],
    ["Erebus (G3)", { types: ["ally"], pool: 3, tags: ["wraith"] }, { pool: 2 }, { types: ["ally"], pool: 3, tags: ["ghoul"] }],
    ["Regina Giovanni, The Right Hand of Augustus (G2)", { types: ["retainer"], blood: 2 }, { blood: 1 }, { types: ["equipment"], blood: 2 }],
    ["Erichtho (G3)", { types: ["ally"], pool: 3, tags: ["mage"] }, { pool: 2 }, { types: ["ally"], pool: 3 }],
    ["Marie Faucigny (G3)", { types: ["equipment"], pool: 2 }, { pool: 1 }, { types: ["equipment"], pool: 2, tags: ["weapon"] }],
  ] as const)("%s", (name, matching, expected, unrelated) => {
    const hit = price(name, matching as never);
    expect(hit.own).toEqual({ blood: 0, pool: 0, ...expected });
    expect(hit.other, "another vampire pays the printed cost").toEqual(hit.printed);
    const miss = price(name, unrelated as never);
    expect(miss.own, "unrelated card").toEqual(miss.printed);
  });
});

describe("who may block, and with how much intercept", () => {
  function interceptAgainst(actorName: string, blocker: Partial<MinionState>) {
    const state = threeSeatGame();
    Object.assign(give(actorOf(state), actorName), { capacity: 6 });
    const m = bobOf(state);
    Object.assign(m, blocker);
    const { af } = announce(state);
    return currentIntercept(state, af.actionId, m.id);
  }
  it.each([
    ["Aimery Methuin (G5)", -1, { sect: "camarilla", capacity: 3 }, { sect: "camarilla", capacity: 8 }],
    ["Lucita (G2)", -1, { sect: "sabbat", capacity: 3 }, { sect: "camarilla", capacity: 3 }],
    ["Dirk (G4)", 1, { title: "prince" }, { title: null }],
    ["Rutor (G5)", -1, { clan: "Tzimisce" }, { clan: "Brujah" }],
    ["Leon (G2)", -1, { clan: "Gangrel antitribu" }, { clan: "Gangrel" }],
    ["Nik (G1)", 1, { clan: "Brujah" }, { clan: "Ventrue" }],
    ["Miranda Sanova (G1)", -1, { clan: "Brujah" }, { clan: "Ventrue" }],
    ["Gavrylo (G5)", -1, { capacity: 3 }, { capacity: 9 }],
  ] as const)("%s", (name, delta, matching, other) => {
    expect(interceptAgainst(name, matching as never)).toBe(delta);
    expect(interceptAgainst(name, other as never)).toBe(0);
  });

  function mayBlockWhenActing(actorName: string, blocker: Partial<MinionState>) {
    const state = threeSeatGame();
    Object.assign(give(actorOf(state), actorName), { capacity: 6 });
    Object.assign(bobOf(state), blocker);
    const { af } = announce(state);
    return mayAttemptBlock(state, af, bobOf(state));
  }
  it.each([
    ["Aisling Sturbridge (G2)", { clan: "Tremere", capacity: 3 }, { clan: "Tremere", capacity: 9 }],
    ["Elizabeth Dimitros (G3)", { name: "Hesha Ruhadze (G2)" }, { name: "Someone Else (G2)" }],
  ] as const)("%s cannot be blocked by the named blockers", (name, barred, free) => {
    expect(mayBlockWhenActing(name, barred as never)).toBe(false);
    expect(mayBlockWhenActing(name, free as never)).toBe(true);
  });

  function mayBlockAs(blockerName: string, actor: Partial<MinionState>) {
    const state = threeSeatGame();
    Object.assign(actorOf(state), actor);
    Object.assign(give(bobOf(state), blockerName), { capacity: 5 });
    const { af } = announce(state);
    return mayAttemptBlock(state, af, bobOf(state));
  }
  it.each([
    ["Navar McClaren (G1)", { capacity: 8 }, { capacity: 3 }],
    ["Ryszard (G4)", { title: "baron" }, { title: null }],
    ["Volker, The Puppet Prince (G2)", { title: "primogen" }, { title: "prince" }],
    ["Caroline Bishops (G4)", { sect: "sabbat" }, { sect: "camarilla" }],
  ] as const)("%s cannot block the named actors", (name, barred, free) => {
    expect(mayBlockAs(name, barred as never)).toBe(false);
    expect(mayBlockAs(name, free as never)).toBe(true);
  });

  it("Dr. Julius Sutphen (G3) charges only younger vampires to attempt a block", () => {
    const attempt = (capacity: number) => {
      const state = threeSeatGame();
      Object.assign(give(actorOf(state), "Dr. Julius Sutphen (G3)"), { capacity: 6 });
      Object.assign(bobOf(state), { capacity, blood: 0 });
      const { af } = announce(state);
      return mayAttemptBlock(state, af, bobOf(state));
    };
    expect(attempt(3)).toBe(false);
    expect(attempt(9)).toBe(true);
  });
});

describe("conditional traits", () => {
  it("Andrea Giovanni gets stealth only on actions requiring Necromancy", () => {
    const state = threeSeatGame();
    give(actorOf(state), "Andrea Giovanni (G2)");
    const { af } = announce(state);
    expect(currentStealth(state, af.actionId)).toBe(0);
    const ev = state.eventLog.find((e) => e.type === "ActionAnnounced")!;
    Object.assign(ev, { cardName: "x", cardDisciplines: ["nec"] });
    expect(currentStealth(state, af.actionId)).toBe(1);
  });
  it("Kalila gets stealth only on actions directed at a location", () => {
    const state = threeSeatGame();
    give(actorOf(state), "Kalila (G5)");
    state.seats[1]!.permanents.push({ card: { id: "loc", name: "L" }, locked: false, usedThisPhase: false, statics: {}, tags: ["location"] });
    const { af } = announce(state);
    expect(currentStealth(state, af.actionId)).toBe(0);
    const ev = state.eventLog.find((e) => e.type === "ActionAnnounced")!;
    Object.assign(ev, { targetPermanent: "loc" });
    expect(currentStealth(state, af.actionId)).toBe(1);
  });
  it("Jeremy Wix gets +1 bleed on his own bleed action, not on a bleed card", () => {
    const state = threeSeatGame();
    give(actorOf(state), 'Jeremy "Wix" Wyzchovsky (G4)');
    const base = 1; // the printed default bleed
    const { af } = announce(state);
    expect(currentBleed(state, af)).toBe(base + 1);
    Object.assign(state.eventLog.find((e) => e.type === "ActionAnnounced")!, { cardName: "Govern the Unaligned" });
    expect(currentBleed(state, af)).toBe(base);
  });
  it("Igo the Hungry loses the usual hunting stealth", () => {
    const state = threeSeatGame();
    give(actorOf(state), "Igo the Hungry (G1)");
    expect(currentStealth(state, announce(state, "hunt").af.actionId)).toBe(0);
    const plain = threeSeatGame();
    expect(currentStealth(plain, announce(plain, "hunt").af.actionId)).toBe(1);
  });
  it("Christanius gives +1 hand size only while ready", () => {
    const state = threeSeatGame();
    const base = handSizeOf(state, "Alice");
    const m = give(actorOf(state), "Christanius Lionel, The Mad Chronicler (G2)");
    expect(handSizeOf(state, "Alice")).toBe(base + 1);
    m.inTorpor = true;
    expect(handSizeOf(state, "Alice")).toBe(base);
  });
  it.each(["Amadeo (G2)", "Ariadne (G5)"])("%s has +1 hunt", (name) => {
    const state = threeSeatGame();
    const m = actorOf(state);
    Object.assign(m, { blood: 0, capacity: 8 });
    const base = huntAmountFor(state, m);
    give(m, name);
    expect(huntAmountFor(state, m)).toBe(base + 1);
  });
});

describe("granted rushes reach only the printed targets", () => {
  function targets(name: string, setup: (s: GameState) => void) {
    const state = threeSeatGame();
    Object.assign(give(actorOf(state), name), { capacity: 6 });
    setup(state);
    return optionIds(state)
      .filter((o) => o.startsWith(`act:${name}:`))
      .map((o) => o.split(":").at(-1)!);
  }
  const third = (s: GameState) => s.seats[2]!.minions[0]!;
  it("Anka rushes a Lasombra only", () => {
    expect(targets("Anka, Priestess of Thorns (G2)", (s) => { bobOf(s).clan = "Lasombra"; third(s).clan = "Brujah"; }))
      .toEqual([bobId()]);
  });
  it("Fergus rushes a locked Sabbat vampire only", () => {
    expect(targets("Fergus Alexander (G5)", (s) => {
      Object.assign(bobOf(s), { sect: "sabbat", locked: true });
      Object.assign(third(s), { sect: "sabbat", locked: false });
    })).toEqual([bobId()]);
  });
  it("Redbone rushes a younger Camarilla vampire only", () => {
    expect(targets("Redbone McCray (G4)", (s) => {
      Object.assign(bobOf(s), { sect: "camarilla", capacity: 3 });
      Object.assign(third(s), { sect: "camarilla", capacity: 9 });
    })).toEqual([bobId()]);
  });
  it("Glycon rushes locked minions only", () => {
    expect(targets("Glycon (G3)", (s) => { bobOf(s).locked = true; })).toEqual([bobId()]);
  });
  it.each(["Dorka (G6)", "Gustaphe Brunnelle (G4)", "Ellen Fence, the Tracker (G2)"])(
    "%s rushes only predator or prey minions",
    (name) => {
      const hits = targets(name, (s) => {
        s.seats[0]!.minions.push(makeMinion("own", "Alice", { locked: true }));
        s.seats[1]!.minions.forEach((m) => (m.locked = true));
        s.seats.push({ ...structuredClone(s.seats[2]!), id: "Dave", minions: [makeMinion("far", "Dave", { locked: true })] });
        s.seats[2]!.minions.forEach((m) => (m.locked = true));
      });
      expect(hits).toContain(bobId()); // prey
      expect(hits).toContain("far"); // predator: Dave sits last
      expect(hits).not.toContain("own");
      expect(hits).not.toContain(third(threeSeatGame()).id); // Carol is neither
    },
  );
});
function bobId(): string {
  return bobOf(threeSeatGame()).id;
}

describe("diablerie, blood hunts and political actions", () => {
  function diablerie(diablerist: string | null, victim: string | null) {
    const state = threeSeatGame();
    const a = actorOf(state);
    const v = bobOf(state);
    Object.assign(v, { inTorpor: true, capacity: 9 });
    Object.assign(a, { capacity: 3 });
    if (diablerist) give(a, diablerist);
    if (victim) give(v, victim);
    const engine = new VtesEngine(state, testRegistry);
    const option = engine.decision()!.options.find((o) => o.id === `diablerize:${a.id}:${v.id}`);
    if (!option) return "not offered" as const;
    runTrace(engine, [["Alice", option.id]]);
    for (let i = 0; i < 40; i++) {
      if (state.frames.some((f) => f.kind === "referendum")) return "hunt" as const;
      if (state.eventLog.some((e) => e.type === "MinionBurned")) {
        engine.decision();
        return state.frames.some((f) => f.kind === "referendum") ? ("hunt" as const) : ("no hunt" as const);
      }
      const dp = engine.decision()!;
      runTrace(engine, [[dp.seat, (dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
    }
    throw new Error("diablerie never resolved");
  }
  it("an ordinary diablerie is followed by a blood hunt (control)", () => {
    expect(diablerie(null, null)).toBe("hunt");
  });
  it.each(["Samat Ramal-Ra, Archon (G2)", "Ariadne (G5)"])("no blood hunt on %s", (name) => {
    expect(diablerie(name, null)).toBe("no hunt");
  });
  it("no blood hunt when March Halcyon is the victim", () => {
    expect(diablerie(null, "March Halcyon (G2)")).toBe("no hunt");
  });
  it("Pedrag cannot commit diablerie", () => {
    expect(diablerie("Pedrag Hasek (G5)", null)).toBe("not offered");
  });
});

describe("combat grants", () => {
  /** V1 rushes Bob's W; both hand strike. Records every option V1's side saw. */
  function duel(name: string | null) {
    const state = threeSeatGame();
    const v1 = actorOf(state);
    Object.assign(v1, { disciplines: { cel: "basic", tha: "basic" }, blood: 4, capacity: 6 });
    if (name) give(v1, name);
    const w = bobOf(state);
    Object.assign(w, { blood: 8, capacity: 8 });
    state.seats[0]!.hand.push({ id: "rush9", name: "Hunter's Mark" });
    const engine = new VtesEngine(state, testRegistry);
    const seen: string[] = [];
    let rushed = false;
    for (let i = 0; i < 120; i++) {
      const dp = engine.decision();
      if (!dp || state.eventLog.some((e) => e.type === "CombatEnded")) break;
      if (rushed) seen.push(...dp.options.map((o) => o.id));
      const rush = !rushed && dp.options.find((o) => o.id.startsWith("play:Hunter's Mark") && o.id.includes(`:${w.id}:`));
      if (rush) rushed = true;
      const pick = rush ||
        dp.options.find((o) => o.id === "strike:hand") ||
        dp.options.find((o) => o.id === "pass") ||
        dp.options.find((o) => o.id === "end") ||
        dp.options[0]!;
      runTrace(engine, [[dp.seat, pick.id]]);
    }
    expect(rushed).toBe(true);
    return { state, seen, w };
  }
  it("a plain hand strike only costs the opponent blood (control)", () => {
    expect(duel(null).w.inTorpor).toBeFalsy();
  });
  it.each(["Nizzam al-Latif (G5)", "Basilia (G1)", "Thetmes, Caliph of Alamut (G2)"])(
    "%s's hand strikes are aggravated",
    (name) => expect(duel(name).w.inTorpor).toBe(true),
  );
  it.each([
    "Melek (G2)", "Eugene (G4)", "Bronwen (G2)", "Marcia Felicia Licinia (G5)", "Marie Faucigny (G3)",
    "Janey Pickman (G4)", "Jean Lisle (G6)", "Mary the Black (G2)", "Lady Vadislava (G5)",
  ])("%s is offered its combat ability", (name) => {
    const own = (ids: string[]) => ids.filter((id) => id.startsWith(`ability:${name}:`));
    expect(own(duel(name).seen).length).toBeGreaterThan(0);
    expect(own(duel(null).seen)).toEqual([]);
  });
});

describe("referendum and political restrictions", () => {
  it("Gillian Krader cannot perform political actions", () => {
    const offered = (name: string | null) => {
      const state = threeSeatGame();
      const m = actorOf(state);
      if (name) give(m, name);
      state.seats[0]!.hand = [{ id: "kr", name: "Kine Resources Contested" }];
      return optionIds(state).some((o) => o.startsWith("play:Kine Resources Contested:") && o.includes(`:${m.id}:`));
    };
    expect(offered(null)).toBe(true);
    expect(offered("Gillian Krader (G2)")).toBe(false);
  });
  it("Imanna gets +1 vote only in referendums she calls", () => {
    const votes = (caller: boolean) => {
      const state = threeSeatGame();
      const m = actorOf(state);
      Object.assign(m, { title: "prince" });
      give(m, "Imanna (G6)");
      const other = makeMinion("V8", "Alice", { title: "prince" });
      state.seats[0]!.minions.push(other);
      state.seats[0]!.hand = [{ id: "kr", name: "Kine Resources Contested" }];
      const engine = new VtesEngine(state, testRegistry);
      const callerId = caller ? m.id : other.id;
      for (let i = 0; i < 60; i++) {
        const dp = engine.decision()!;
        const vote = dp.options.find((o) => o.id === `vote:${m.id}:for`);
        if (vote) return vote.label;
        const pick =
          dp.options.find((o) => o.id.startsWith("play:Kine Resources Contested:") && o.id.includes(`:${callerId}:`)) ??
          dp.options.find((o) => o.id.startsWith("terms:")) ??
          dp.options.find((o) => o.id === "pass") ??
          dp.options[0]!;
        runTrace(engine, [[dp.seat, pick.id]]);
      }
      throw new Error("no vote offered");
    };
    expect(votes(true)).toContain("3");
    expect(votes(false)).toContain("2");
  });
});
