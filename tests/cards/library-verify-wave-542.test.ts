/**
 * Verification wave 542 — TWDA tier-0 combat cards: Stunt Cycle (101888),
 * Typhonic Beast (102054), Thrown Gate (101982), Preternatural Evasion
 * (101482), Torrent (101995), Skin of Rock (101791), Zip Gun (102208),
 * Superior Mettle (101905, not ticked: see hard-cases.md), and Ennoia's
 * Theater rulings (tested in wave-461).
 */
import { describe, expect, it } from "vitest";
import type { CombatFrame, DecisionPoint, GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { testRegistry, threeSeatGame } from "../engine/fixtures.ts";

interface Opts {
  hand?: string[];
  v1?: Partial<MinionState>;
  m?: Partial<MinionState>;
  v1Gear?: string[];
  mGear?: string[];
  /** Option-id prefix of Alice's action (default: V1 bleeds). */
  action?: string;
  /** False: nobody blocks, the walk stops right after the announcement. */
  block?: boolean;
}

function gear(name: string, id: string): PermanentInPlay {
  const h = testRegistry[name]!;
  return { card: { id, name }, locked: false, usedThisPhase: false, statics: h.permanentStatics ?? {}, tags: ["equipment", "weapon"] };
}

/** Alice's V1 bleeds, Bob's M blocks. */
function fight(o: Opts = {}) {
  const state: GameState = threeSeatGame();
  const v1 = state.seats[0]!.minions[0]!;
  const m = state.seats[1]!.minions.find((x) => x.id === "M")!;
  Object.assign(v1, { blood: 6, capacity: 8, strength: 1, disciplines: {}, ...o.v1 });
  Object.assign(m, { blood: 6, capacity: 8, strength: 1, disciplines: {}, ...o.m });
  (o.hand ?? []).forEach((name, i) => state.seats[0]!.hand.push({ id: `h${i}`, name }));
  (o.v1Gear ?? []).forEach((name, i) => v1.attached.push(gear(name, `vg${i}`)));
  (o.mGear ?? []).forEach((name, i) => m.attached.push(gear(name, `mg${i}`)));
  // Card actions carry +1 stealth; let M see through it.
  if (o.action) m.attached.push({ card: { id: "eye", name: "Test Intercept" }, locked: false, usedThisPhase: false, statics: { intercept: 3 }, tags: [] });
  const engine = new VtesEngine(state, testRegistry);
  const first = engine.decision()!.options.find((x) => x.id.startsWith(o.action ?? "bleed:V1"))!;
  engine.choose(first.id);
  if (o.block !== false) {
    for (let i = 0; i < 20 && !state.frames.some((f) => f.kind === "combat"); i++) {
      const dp = engine.decision()!;
      const pick = dp.options.find((x) => x.id === "block:M") ?? dp.options.find((x) => x.id === "pass")!;
      engine.choose(pick.id);
    }
  }
  const cf = () => state.frames.find((f) => f.kind === "combat") as CombatFrame | undefined;
  const ids = (): string[] => engine.decision()?.options.map((x) => x.id) ?? [];
  /** Pass along (hand strikes, no presses) until `stop` holds. */
  const walk = (stop: (dp: DecisionPoint) => boolean, limit = 60): boolean => {
    for (let i = 0; i < limit; i++) {
      const dp = engine.decision();
      if (!dp) return false;
      if (stop(dp)) return true;
      const pick = ["pass", "press:end", "strike:hand"].find((p) => dp.options.some((x) => x.id === p));
      engine.choose(pick ?? dp.options[0]!.id);
    }
    return false;
  };
  const at = (window: string, seat = "Alice"): boolean => walk((dp) => dp.window === window && dp.seat === seat);
  const play = (prefix: string): void => {
    const id = ids().find((x) => x.startsWith(prefix));
    if (!id) throw new Error(`not offered: ${prefix} (${ids().join(", ")})`);
    engine.choose(id);
  };
  const offered = (prefix: string): boolean => ids().some((x) => x.startsWith(prefix));
  return { state, engine, v1, m, cf, ids, walk, at, play, offered };
}

/** To the end of the given round's damage, or the combat's end. */
const roundDone = (g: ReturnType<typeof fight>): void => {
  g.walk((dp) => !g.cf() || g.cf()!.step === "press" || dp.window === "combat.endOfRound");
};

// ---------------------------------------------------------------------------

/** V1 with pot at long range, M with a 2R gun; V1 is at its strike choice. */
function stunt(level: "basic" | "superior", m: Partial<MinionState> = {}, gun = ".44 Magnum") {
  const g = fight({ hand: ["Stunt Cycle"], v1: { disciplines: { pot: level } }, m, mGear: [gun] });
  g.cf()!.range = "long";
  expect(g.at("combat.chooseStrike")).toBe(true);
  return g;
}

const gunStrike = (g: ReturnType<typeof fight>, gun = ".44 Magnum"): void => {
  expect(g.walk((dp) => dp.seat === "Bob" && dp.options.some((o) => o.id.startsWith(`ability:${gun}`)))).toBe(true);
  g.play(`ability:${gun}`);
};

describe("Stunt Cycle (101888)", () => {
  it("basic: 3R damage and prevents exactly 1 of the opposing strike", () => {
    const g = stunt("basic");
    g.play("play:Stunt Cycle:basic");
    gunStrike(g);
    roundDone(g);
    expect(g.m.blood).toBe(3);
    expect(g.v1.blood).toBe(5);
  });

  it("superior: 4R damage and prevents 2", () => {
    const g = stunt("superior");
    g.play("play:Stunt Cycle:superior");
    gunStrike(g);
    roundDone(g);
    expect(g.m.blood).toBe(2);
    expect(g.v1.blood).toBe(6);
  });

  it("is not offered at close range", () => {
    const g = fight({ hand: ["Stunt Cycle"], v1: { disciplines: { pot: "superior" } } });
    expect(g.at("combat.chooseStrike")).toBe(true);
    expect(g.offered("play:Stunt Cycle")).toBe(false);
  });

  it("ANK 20200318 LSJ 20001114 RTR 20041202: prevents all of fewer points, and nothing carries over", () => {
    // A 1R Zip Gun against 2 points of prevention: the spare point is lost.
    const g = stunt("superior", {}, "Zip Gun");
    g.cf()!.presses.acting = 1;
    g.play("play:Stunt Cycle:superior");
    gunStrike(g, "Zip Gun");
    expect(g.walk((dp) => dp.options.some((o) => o.id === "press:continue"))).toBe(true);
    expect(g.v1.blood).toBe(6);
    g.play("press:continue");
    expect(g.walk(() => g.cf()?.round === 2)).toBe(true);
    g.cf()!.range = "long";
    gunStrike(g, "Zip Gun");
    roundDone(g);
    expect(g.v1.blood).toBe(5);
  });

  it("an opposing minion with Celerity may burn 1 blood to prevent the whole strike", () => {
    const g = stunt("superior", { disciplines: { cel: "basic" } });
    g.play("play:Stunt Cycle:superior");
    gunStrike(g);
    expect(g.walk((dp) => dp.seat === "Bob" && dp.options.some((o) => o.id === "prevent:celerity"))).toBe(true);
    g.play("prevent:celerity");
    roundDone(g);
    expect(g.m.blood).toBe(5);
  });

  it("ANK 20210226: declining costs nothing; taking it burns exactly 1", () => {
    const g = stunt("basic", { disciplines: { cel: "basic" } });
    g.play("play:Stunt Cycle:basic");
    gunStrike(g);
    expect(g.walk((dp) => dp.options.some((o) => o.id === "prevent:celerity"))).toBe(true);
    roundDone(g);
    // walk() passes: the full 3 lands.
    expect(g.m.blood).toBe(3);
  });

  it("without Celerity, or without blood to burn, there is no such option", () => {
    for (const m of [{}, { disciplines: { cel: "basic" as const }, blood: 0 }]) {
      const g = stunt("basic", m);
      g.play("play:Stunt Cycle:basic");
      gunStrike(g);
      let seen = false;
      g.walk((dp) => (seen ||= dp.options.some((o) => o.id === "prevent:celerity")) || g.cf()?.step === "press");
      expect(seen).toBe(false);
    }
  });
});

// ---------------------------------------------------------------------------

/** V1 has played Superior Mettle against M's strike and pressed into round 2. */
function mettle(level: "basic" | "superior", blood = 6) {
  const g = fight({ hand: ["Superior Mettle"], v1: { disciplines: { for: level }, blood } });
  g.cf()!.presses.acting = 1;
  expect(g.walk((dp) => dp.seat === "Alice" && dp.options.some((o) => o.id.startsWith("play:Superior Mettle")))).toBe(true);
  g.play(`play:Superior Mettle:${level}`);
  expect(g.walk((dp) => dp.options.some((o) => o.id === "press:continue"))).toBe(true);
  const after1 = g.v1.blood;
  g.play("press:continue");
  expect(g.walk(() => g.cf()?.round === 2)).toBe(true);
  return { g, after1 };
}

describe("Superior Mettle (101905)", () => {
  it("is immediate damage prevention: never before range, only in damage resolution with damage pending [LSJ 20001114]", () => {
    for (const level of ["basic", "superior"] as const) {
      const g = fight({ hand: ["Superior Mettle"], v1: { disciplines: { for: level } } });
      const seen: string[] = [];
      expect(g.walk((dp) => {
        if (dp.window === "combat.damageResolution" && dp.seat === "Alice") return true;
        if (dp.seat === "Alice" && dp.options.some((o) => o.id.startsWith("play:Superior Mettle"))) seen.push(dp.window);
        return false;
      })).toBe(true);
      expect(seen).toEqual([]);
      expect(g.offered(`play:Superior Mettle:${level}`)).toBe(true);
      expect(g.cf()!.pendingDamage.length).toBeGreaterThan(0);
    }
  });

  it("prevents all damage from the strike it answers (card cost 1)", () => {
    const { after1 } = mettle("basic");
    expect(after1).toBe(5);
  });

  it("superior: in a later round the burn is offered, and taken prevents the initial strike", () => {
    const { g, after1 } = mettle("superior");
    expect(g.walk((dp) => dp.seat === "Alice" && dp.options.some((o) => o.id === "prevent:shield"))).toBe(true);
    g.play("prevent:shield");
    roundDone(g);
    expect(g.v1.blood).toBe(after1 - 1);
  });

  it("superior: the burn is a 'may' — passing takes the damage and burns nothing extra", () => {
    const { g, after1 } = mettle("superior");
    g.m.strength = 2;
    roundDone(g);
    expect(g.v1.blood).toBe(after1 - 2);
  });

  it("basic leaves no standing offer, and neither does superior with no blood", () => {
    for (const [level, blood] of [["basic", 6], ["superior", 1]] as const) {
      const { g } = mettle(level, blood);
      let seen = false;
      g.walk((dp) => (seen ||= dp.options.some((o) => o.id === "prevent:shield")) || g.cf()?.step === "press");
      expect(seen).toBe(false);
    }
  });
});

// ---------------------------------------------------------------------------

/** Play out whatever is left of the action, passing. */
const finish = (g: ReturnType<typeof fight>): void => {
  g.walk((dp) => !g.state.frames.some((f) => f.kind === "action" || f.kind === "combat") || dp.window === "turn.minion", 120);
};
const pool = (g: ReturnType<typeof fight>): number => g.state.seats[1]!.pool;
/** Play the action out and report whether it left "blocked" to go on again. */
const goesOn = (g: ReturnType<typeof fight>): boolean => {
  let again = false;
  g.walk((dp) => {
    const f = g.state.frames.find((x) => x.kind === "action");
    again ||= !g.cf() && f?.kind === "action" && f.step === "A";
    return !f || dp.window === "turn.minion";
  }, 120);
  return again;
};

/** V1 (cel) reaches its strike choice against M. */
function torrent(o: Opts = {}, extra: string[] = []) {
  const g = fight({ ...o, hand: ["Torrent", ...extra, ...(o.hand ?? [])], v1: { disciplines: { cel: "superior" }, ...o.v1 } });
  return g;
}

describe("Torrent (101995)", () => {
  it("costs 2 blood, so a vampire with 1 cannot play it", () => {
    const rich = torrent({ v1: { blood: 2 } });
    expect(rich.at("combat.chooseStrike")).toBe(true);
    expect(rich.offered("play:Torrent:superior")).toBe(true);
    rich.play("play:Torrent:superior");
    expect(rich.walk(() => !rich.cf())).toBe(true);
    expect(rich.v1.blood).toBe(0);
    const poor = torrent({ v1: { blood: 1 } });
    expect(poor.at("combat.chooseStrike")).toBe(true);
    expect(poor.offered("play:Torrent")).toBe(false);
  });

  it("basic is one additional strike, limited", () => {
    const g = torrent({ v1: { disciplines: { cel: "basic" } } }, ["Torrent"]);
    expect(g.walk(() => g.offered("play:Torrent:basic"))).toBe(true);
    expect(g.offered("play:Torrent:superior")).toBe(false);
    g.play("play:Torrent:basic");
    g.walk(() => g.cf()?.additionalStrikes.acting === 1);
    expect(g.cf()!.additionalStrikes.acting).toBe(1);
    let again = false;
    g.walk((dp) => (again ||= dp.options.some((o) => o.id.startsWith("play:Torrent:basic"))) || g.cf()?.step === "press");
    expect(again).toBe(false);
  });

  it("superior: a blocked actor's action continues as if unblocked, a blocker's use does not", () => {
    const g = torrent();
    const before = pool(g);
    expect(g.at("combat.chooseStrike")).toBe(true);
    g.play("play:Torrent:superior");
    expect(goesOn(g)).toBe(true);
    expect(pool(g)).toBe(before - 1);

    const b = fight({ m: { disciplines: { cel: "superior" } } });
    b.state.seats[1]!.hand.push({ id: "bt", name: "Torrent" });
    expect(b.at("combat.chooseStrike", "Bob")).toBe(true);
    b.play("play:Torrent:superior");
    expect(goesOn(b)).toBe(false);
    expect(pool(b)).toBe(before);
  });

  it("RTR 19970630: nothing continues after combat from a successful action", () => {
    const g = torrent({ action: "play:Bum's Rush", block: false, hand: ["Bum's Rush"] });
    expect(g.walk((dp) => !!g.cf() && dp.window === "combat.chooseStrike" && dp.seat === "Alice", 120)).toBe(true);
    g.play("play:Torrent:superior");
    expect(goesOn(g)).toBe(false);
  });

  it("RTR 20020501 LSJ 19980109: a new combat after it (Psyche!) loses the continuation", () => {
    const g = torrent({}, ["Psyche!"]);
    const before = pool(g);
    expect(g.at("combat.chooseStrike")).toBe(true);
    g.play("play:Torrent:superior");
    expect(g.walk(() => g.offered("play:Psyche!:superior"))).toBe(true);
    g.play("play:Psyche!:superior");
    finish(g);
    expect(pool(g)).toBe(before);
  });

  it("RTR 19941109 ANK 20190116: modifiers stay in effect when the action continues", () => {
    const g = fight({ hand: ["Torrent", "Conditioning"], v1: { disciplines: { cel: "superior", dom: "superior" } }, block: false });
    const before = pool(g);
    expect(g.walk(() => g.offered("play:Conditioning:basic"))).toBe(true);
    g.play("play:Conditioning:basic");
    expect(g.walk(() => g.offered("block:M"))).toBe(true);
    g.play("block:M");
    expect(g.at("combat.chooseStrike")).toBe(true);
    g.play("play:Torrent:superior");
    finish(g);
    expect(pool(g)).toBe(before - 3);
  });

  it("ANK 20190116: a Methuselah who declined to block gets no new chance", () => {
    const g = torrent({ action: "play:.44 Magnum", block: false, hand: [".44 Magnum"] });
    expect(g.walk((dp) => dp.seat === "Bob" && dp.options.some((o) => o.id === "block:M"), 120)).toBe(true);
    g.play("block:M");
    expect(g.at("combat.chooseStrike")).toBe(true);
    const af = g.state.frames.find((f) => f.kind === "action");
    if (af?.kind !== "action") throw new Error("no action");
    af.declinedBlocks = ["Carol"];
    g.play("play:Torrent:superior");
    let carol = false;
    g.walk((dp) => {
      carol ||= dp.seat === "Carol" && dp.options.some((o) => o.id.startsWith("block:"));
      return !g.state.frames.some((f) => f.kind === "action");
    }, 120);
    expect(carol).toBe(false);
  });

  it("LSJ 20070808-1: the blocked action card leaves the ash heap; one that is not there cannot continue", () => {
    for (const [card, goes] of [[".44 Magnum", true], ["Swarm", false]] as const) {
      const g = torrent({ action: `play:${card}`, block: false, hand: [card], v1: { sect: "laibon", disciplines: { cel: "superior" } } });
      expect(g.walk((dp) => dp.seat === "Bob" && dp.options.some((o) => o.id === "block:M"), 120)).toBe(true);
      g.play("block:M");
      expect(g.at("combat.chooseStrike")).toBe(true);
      g.play("play:Torrent:superior");
      expect(goesOn(g)).toBe(goes);
      expect((g.state.seats[0]!.ashHeap ?? []).some((c) => c.name === ".44 Magnum")).toBe(false);
    }
  });
});

// ---------------------------------------------------------------------------

const evade = (level: "basic" | "superior", blood = 4) => {
  const g = fight({ hand: ["Preternatural Evasion"], v1: { disciplines: { cel: level } }, m: { strength: 2 } });
  g.v1.blood = blood; // after the walk: an empty vampire may only hunt
  expect(g.at("combat.chooseStrike")).toBe(true);
  return g;
};

describe("Preternatural Evasion (101482)", () => {
  it("[cel] is a dodge: no damage, combat goes on", () => {
    const g = evade("basic");
    expect(g.offered("play:Preternatural Evasion:superior")).toBe(false);
    g.play("play:Preternatural Evasion:basic");
    roundDone(g);
    expect(g.v1.blood).toBe(4);
    expect(g.cf()).toBeDefined();
  });

  // ANK 20210226 (cost reducers): not applicable — the burn is an effect
  // emitted at the strike, never a card cost a reducer can see.
  it("ANK 20200703-2: [CEL] burns 1 blood when the card is played, and ends combat", () => {
    const g = evade("superior");
    g.play("play:Preternatural Evasion:superior");
    g.walk((dp) => dp.window !== "card.asPlayed");
    expect(g.v1.blood).toBe(3);
    g.walk(() => !g.cf());
    expect(g.v1.blood).toBe(3);
  });

  it("ANK 20210226: [CEL] cannot be played without the blood to burn", () => {
    expect(evade("superior", 0).offered("play:Preternatural Evasion:superior")).toBe(false);
    expect(evade("superior", 1).offered("play:Preternatural Evasion:superior")).toBe(true);
  });
});

// ---------------------------------------------------------------------------

/** M hits V1 for `strength`; V1 answers in damage resolution. */
function rock(level: "basic" | "superior", strength: number) {
  const g = fight({ hand: ["Skin of Rock"], v1: { disciplines: { for: level } }, m: { strength } });
  g.cf()!.presses.acting = 1;
  return g;
}

describe("Skin of Rock (101791)", () => {
  it("RTR 20041202: prevents 1 at [for], 2 at [FOR], or all there is if fewer", () => {
    for (const [level, dmg, left] of [["basic", 3, 4], ["superior", 3, 5], ["superior", 1, 6]] as const) {
      const g = rock(level, dmg);
      expect(g.walk(() => g.offered(`play:Skin of Rock:${level}`))).toBe(true);
      g.play(`play:Skin of Rock:${level}`);
      roundDone(g);
      expect(g.v1.blood).toBe(left);
    }
  });

  it("LSJ 20001114: not playable with no damage to prevent", () => {
    const g = rock("superior", 1);
    expect(g.at("combat.chooseStrike")).toBe(true);
    expect(g.offered("play:Skin of Rock")).toBe(false);
  });

  it("ANK 20200318 LSJ 20001114: unused points do not carry to the next round", () => {
    const g = rock("superior", 1);
    expect(g.walk(() => g.offered("play:Skin of Rock:superior"))).toBe(true);
    g.play("play:Skin of Rock:superior");
    expect(g.walk(() => g.offered("press:continue"))).toBe(true);
    g.play("press:continue");
    expect(g.walk(() => g.cf()?.round === 2)).toBe(true);
    roundDone(g);
    expect(g.v1.blood).toBe(5);
  });
});

// ---------------------------------------------------------------------------

function beast(disciplines: MinionState["disciplines"], blood = 4) {
  const g = fight({ hand: ["Typhonic Beast"], v1: { disciplines, blood }, m: { strength: 2 } });
  g.cf()!.presses.acting = 0;
  return g;
}

describe("Typhonic Beast (102054)", () => {
  it("is played only before range, costs 1, and [ser] is +1 strength for the whole combat", () => {
    const g = beast({ ser: "basic" });
    expect(g.walk(() => g.offered("play:Typhonic Beast"))).toBe(true);
    expect(g.engine.decision()!.window).toBe("combat.beforeRange");
    g.play("play:Typhonic Beast:basic");
    g.cf()!.presses.acting = 1;
    expect(g.at("combat.chooseStrike")).toBe(true);
    expect(g.offered("play:Typhonic Beast")).toBe(false);
    expect(g.walk(() => g.offered("press:continue"))).toBe(true);
    expect(g.m.blood).toBe(4);
    expect(g.v1.blood).toBe(1); // 4 - 1 cost - 2 from M's strike, no prevention
    g.play("press:continue");
    expect(g.walk(() => g.cf()?.round === 2)).toBe(true);
    roundDone(g);
    expect(g.m.blood).toBe(2); // +1 strength still on in round 2
  });

  it("[pot][ser] prevents 1 damage each round", () => {
    const g = beast({ pot: "basic", ser: "basic" }, 6);
    expect(g.walk(() => g.offered("play:Typhonic Beast:basic:V1:potser"))).toBe(true);
    expect(g.offered("play:Typhonic Beast:superior")).toBe(false);
    g.play("play:Typhonic Beast:basic:V1:potser");
    g.cf()!.presses.acting = 1;
    const prevent = (): void => {
      expect(g.walk(() => g.offered("prevent:credit"))).toBe(true);
      g.play("prevent:credit");
      expect(g.offered("prevent:credit")).toBe(false); // one each round
    };
    prevent();
    expect(g.walk(() => g.offered("press:continue"))).toBe(true);
    g.play("press:continue");
    prevent();
  });

  it("[POT][SER] adds 1 optional press for this round only", () => {
    const g = beast({ pot: "superior", ser: "superior" });
    expect(g.walk(() => g.offered("play:Typhonic Beast:superior"))).toBe(true);
    g.play("play:Typhonic Beast:superior");
    expect(g.walk(() => g.offered("press:continue"))).toBe(true);
    g.play("press:continue");
    expect(g.walk(() => g.cf()?.round === 2)).toBe(true);
    let again = false;
    g.walk(() => (again ||= g.offered("press:continue")) || !g.cf());
    expect(again).toBe(false);
  });
});

// ---------------------------------------------------------------------------

function gate(level: "basic" | "superior", hand = ["Thrown Gate"]) {
  return fight({ hand, v1: { disciplines: { pot: level } } });
}

describe("Thrown Gate (101982)", () => {
  it("is 1R at [pot] and 2R at [POT], each with one optional maneuver", () => {
    for (const [level, damage] of [["basic", 1], ["superior", 2]] as const) {
      const g = gate(level);
      expect(g.walk(() => g.offered(`play:Thrown Gate:${level}`))).toBe(true);
      expect(g.engine.decision()!.window).toBe("combat.range");
      g.play(`play:Thrown Gate:${level}`);
      expect(g.walk(() => g.cf()?.maneuverCredits.acting === 1)).toBe(true);
      // The maneuver to long range: M's hand strike cannot reach, the gate can.
      expect(g.walk((dp) => dp.seat === "Alice" && dp.options.some((o) => o.id.startsWith("maneuver:")))).toBe(true);
      g.play("maneuver:");
      roundDone(g);
      expect(g.m.blood).toBe(6 - damage);
      expect(g.v1.blood).toBe(6);
    }
  });

  it("LSJ 20021028: no maneuver from a strike that cannot be used (hand strikes only)", () => {
    const g = gate("superior");
    expect(g.at("combat.range")).toBe(true);
    expect(g.offered("play:Thrown Gate")).toBe(true);
    g.cf()!.handStrikesOnly = true;
    expect(g.offered("play:Thrown Gate")).toBe(false);
  });
});

// ---------------------------------------------------------------------------

/** V1 puts Zip Gun on itself before range. */
function zip() {
  const g = fight({ hand: ["Zip Gun"] });
  expect(g.walk(() => g.offered("play:Zip Gun"))).toBe(true);
  g.play("play:Zip Gun");
  expect(g.walk(() => g.v1.attached.length > 0)).toBe(true);
  return g;
}

describe("Zip Gun (102208)", () => {
  it("1R with one maneuver a combat, 1 damage to the bearer once, and it stays", () => {
    const g = zip();
    g.cf()!.presses.acting = 1;
    g.walk((dp) => dp.seat === "Alice" && dp.options.some((o) => o.id === "ability:Zip Gun:h0:strike"));
    g.play("ability:Zip Gun:h0:strike");
    expect(g.walk(() => g.offered("press:continue"))).toBe(true);
    expect(g.m.blood).toBe(5);
    expect(g.v1.blood).toBe(4); // 1 from M's hand, 1 from the gun
    g.play("press:continue");
    expect(g.walk((dp) => dp.seat === "Alice" && dp.options.some((o) => o.id === "ability:Zip Gun:h0:strike"))).toBe(true);
    g.play("ability:Zip Gun:h0:strike");
    roundDone(g);
    expect(g.v1.blood).toBe(3); // only M's strike this time
    g.walk(() => !g.cf());
    expect(g.v1.attached.map((p) => p.card.name)).toContain("Zip Gun");
  });

  it("LSJ 20100310: no damage to the bearer who does not strike with it", () => {
    const g = zip();
    roundDone(g);
    expect(g.v1.blood).toBe(5);
    expect(g.m.blood).toBe(5);
  });

  it("LSJ 19970801: the damage to the bearer is environmental (no source)", () => {
    const g = zip();
    expect(g.walk((dp) => dp.seat === "Alice" && dp.options.some((o) => o.id === "ability:Zip Gun:h0:strike"))).toBe(true);
    g.play("ability:Zip Gun:h0:strike");
    expect(g.walk(() => (g.cf()?.pendingDamage.length ?? 0) > 0)).toBe(true);
    const own = g.cf()!.pendingDamage.filter((d) => d.minion === "V1" && d.amount === 1 && d.source === null);
    expect(own.length).toBe(1);
  });

  it("LSJ 20021028: the maneuver is not usable when the gun's strike is not", () => {
    const g = zip();
    expect(g.walk((dp) => dp.window === "combat.range" && dp.seat === "Alice")).toBe(true);
    expect(g.offered("ability:Zip Gun:h0:maneuver")).toBe(true);
    g.cf()!.handStrikesOnly = true;
    expect(g.offered("ability:Zip Gun:h0:maneuver")).toBe(false);
  });
});
