/**
 * Wave 255 — priority precon cards: Murder of Crows, Raven Spy, Underbridge
 * Stray, Warsaw Station, Creeping Sabotage, Protected District, The Warrens.
 * One test per ruling line, named by its id.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine, currentIntercept } from "../../src/engine/index.ts";
import { makeAlly, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}

function perm(id: string, name: string, over: Partial<PermanentInPlay> = {}): PermanentInPlay {
  return { card: { id, name }, locked: false, usedThisPhase: false, statics: {}, tags: [name], ...over };
}

const ids = (engine: VtesEngine): string[] => engine.decision()?.options.map((o) => o.id) ?? [];

/** Take the first preferred option anyone is offered; otherwise pass. */
function walk(
  engine: VtesEngine,
  prefer: string[],
  stop: (opts: string[], seat: string) => boolean = () => false,
  limit = 120,
): boolean {
  const left = [...prefer];
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) return false;
    const opts = dp.options.map((o) => o.id);
    if (stop(opts, dp.seat)) return true;
    const at = left.findIndex((p) => opts.some((o) => o.startsWith(p)));
    let pick: string;
    if (at >= 0) {
      const want = left.splice(at, 1)[0]!;
      pick = opts.find((o) => o.startsWith(want))!;
    } else pick = opts.find((o) => o === "strike:hand") ?? opts.find((o) => o === "pass") ??
      opts.find((o) => o === "press:end") ?? opts[0]!;
    runTrace(engine, [[dp.seat, pick]]);
  }
  return false;
}

/** Walk until the action (and any referendum) is over, collecting every option seen. */
function finish(engine: VtesEngine, state: GameState, prefer: string[] = []): Set<string> {
  const seen = new Set<string>();
  walk(engine, prefer, (opts) => {
    opts.forEach((o) => seen.add(o));
    return !state.frames.some((f) => f.kind === "action" || f.kind === "referendum" || f.kind === "cardPlay");
  });
  return seen;
}

// ---------------------------------------------------------------------------
// Murder of Crows
// ---------------------------------------------------------------------------

/** The retainer exactly as recruiting it leaves it — statics from the spec. */
function recruited(name: string, mode: "basic" | "superior"): { entry: PermanentInPlay; v1: MinionState } {
  const state = threeSeatGame();
  const v1 = find(state, "V1");
  v1.disciplines = { ani: "superior" };
  v1.blood = 3;
  state.seats[0]!.hand.push({ id: "rt9", name });
  const engine = new VtesEngine(state, testRegistry);
  walk(engine, [`play:${name}:${mode}`], () => false, 1);
  finish(engine, state);
  return { entry: v1.attached.find((p) => p.card.name === name)!, v1 };
}

const crows = (): PermanentInPlay => recruited("Murder of Crows", "basic").entry;

describe("Murder of Crows (101254) — rulings", () => {
  /** Alice's V1 bleeds, Bob's M (with the crows) blocks; one round. */
  function fight(over: (s: GameState) => void = () => {}, prefer: string[] = [], withCrows = true): GameState {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 4 });
    Object.assign(find(state, "M"), { blood: 4 });
    if (withCrows) find(state, "M").attached.push(crows());
    over(state);
    const engine = new VtesEngine(state, testRegistry);
    walk(engine, ["bleed:V1", "block:M", ...prefer], () => false, 8);
    finish(engine, state, prefer);
    return state;
  }

  it("deals 1 damage on top of the strike; without the crows only the strike", () => {
    expect(find(fight(), "V1").blood).toBe(2);
    expect(find(fight(() => {}, [], false), "V1").blood).toBe(3);
  });

  it("1R: it reaches at long range, where the hand strike cannot", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 4 });
    find(state, "M").attached.push(crows());
    const engine = new VtesEngine(state, testRegistry);
    walk(engine, ["bleed:V1", "block:M"], (o) => o.includes("strike:hand"), 30);
    const cf = state.frames.find((f) => f.kind === "combat");
    if (cf?.kind !== "combat") throw new Error("no combat");
    cf.range = "long";
    finish(engine, state);
    expect(find(state, "V1").blood).toBe(3);
  });

  it("G00016: the retainer is the source, so immunity to retainers works against it", () => {
    const state = fight((s) =>
      find(s, "V1").attached.push(perm("im", "Immunity", { statics: { immuneDamageFrom: ["retainer"] } })));
    expect(find(state, "V1").blood).toBe(3); // only M's hand strike
  });

  it("G00017: damage is inflicted even against a dodge", () => {
    const dodge = (s: GameState) => {
      find(s, "V1").disciplines = { cel: "basic" };
      s.seats[0]!.hand.push({ id: "ss1", name: "Side Strike" });
    };
    expect(find(fight(dodge, ["play:Side Strike:basic"]), "V1").blood).toBe(3); // dodged M, not the crows
    expect(find(fight(dodge, ["play:Side Strike:basic"], false), "V1").blood).toBe(4);
  });

  it("G00017: a strike that ends combat stops the damage", () => {
    const state = fight((s) => {
      find(s, "V1").disciplines = { pre: "basic" };
      s.seats[0]!.hand.push({ id: "mj1", name: "Majesty" });
    }, ["play:Majesty:basic"]);
    expect(find(state, "V1").blood).toBe(3); // only Majesty's own 1 blood
    expect(state.eventLog.some((e) => e.type === "CombatEnded")).toBe(true);
  });

  it("G00029: additional strikes of the employer add no retainer damage", () => {
    const withBlur = (s: GameState) => {
      find(s, "V1").disciplines = { cel: "basic" };
      find(s, "V1").attached.push(crows());
      s.seats[0]!.hand.push({ id: "bl1", name: "Blur" });
    };
    const state = fight(withBlur, ["play:Blur:basic"], false);
    expect(find(state, "M").blood).toBe(4 - 2 - 1); // two hand strikes, the crows once
  });

  it("G00018 and G00019: the level used decides the version; an animal, not mortal or monster", () => {
    for (const [mode, life] of [["basic", 1], ["superior", 2]] as const) {
      const state = threeSeatGame();
      const v1 = find(state, "V1");
      v1.disciplines = { ani: "superior" };
      v1.blood = 3;
      state.seats[0]!.hand.push({ id: "mc9", name: "Murder of Crows" });
      const engine = new VtesEngine(state, testRegistry);
      walk(engine, [`play:Murder of Crows:${mode}`], () => false, 1);
      finish(engine, state);
      v1.disciplines = {}; // losing Animalism afterwards changes nothing
      const rt = v1.attached.find((p) => p.card.name === "Murder of Crows")!;
      expect(rt.life).toBe(life);
      expect(rt.tags).toContain("animal");
      expect(rt.tags).not.toContain("mortal");
      expect(rt.tags).not.toContain("monster");
      expect(v1.blood).toBe(2); // cost: 1 blood
    }
  });
});

// ---------------------------------------------------------------------------
// Raven Spy
// ---------------------------------------------------------------------------

describe("Raven Spy (101550)", () => {
  const recruit = (mode: "basic" | "superior") => recruited("Raven Spy", mode);

  it("G00018: the level used decides the version and it does not change", () => {
    for (const [mode, life] of [["basic", 1], ["superior", 2]] as const) {
      const { v1 } = recruit(mode);
      v1.disciplines = {};
      expect(v1.attached.find((p) => p.card.name === "Raven Spy")!.life).toBe(life);
      expect(v1.blood).toBe(2);
    }
  });

  it("G00019: an animal, neither mortal nor monster", () => {
    const rt = recruit("basic").v1.attached.find((p) => p.card.name === "Raven Spy")!;
    expect(rt.tags).toContain("animal");
    expect(rt.tags).not.toContain("mortal");
    expect(rt.tags).not.toContain("monster");
  });

  it("gives the employer, and only the employer, +1 intercept", () => {
    const state = threeSeatGame();
    find(state, "M").attached.push(recruit("basic").entry);
    const engine = new VtesEngine(state, testRegistry);
    walk(engine, ["bleed:V1", "block:M"], () => false, 8);
    const af = state.frames.find((f) => f.kind === "action");
    if (af?.kind !== "action") throw new Error("no action");
    expect(currentIntercept(state, af.actionId, "M")).toBe(1);
    expect(currentIntercept(state, af.actionId, "W")).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Underbridge Stray
// ---------------------------------------------------------------------------

describe("Underbridge Stray (102065)", () => {
  function stray(state: GameState, seat: string, life = 1): MinionState {
    const stats = testRegistry["Underbridge Stray"]!.allyEntry!(null)!;
    const m = makeAlly("US", seat, life, { name: "Underbridge Stray", strength: 0, bleedAmount: 0 });
    m.attached.push(perm("US", "Underbridge Stray", { statics: stats.statics ?? {}, tags: stats.tags ?? [] }));
    state.seats.find((s) => s.id === seat)!.minions.push(m);
    return m;
  }

  it("ANK 20180517: burns 1 life for a press the turn it is recruited", () => {
    const state = threeSeatGame();
    const v1 = find(state, "V1");
    v1.disciplines = { ani: "basic" };
    v1.blood = 4;
    state.seats[0]!.minions.push(makeAlly("A2", "Alice", 3, { name: "Second" }));
    state.seats[0]!.hand.push({ id: "us1", name: "Underbridge Stray" });
    const engine = new VtesEngine(state, testRegistry);
    walk(engine, ["play:Underbridge Stray:basic"], () => false, 1);
    finish(engine, state);
    const us = state.seats[0]!.minions.find((m) => m.name === "Underbridge Stray")!;
    expect(us.blood).toBe(1);
    // Same turn: another minion of Alice's gets into combat.
    walk(engine, ["bleed:A2", "block:M"], () => false, 10);
    const id = `ability:Underbridge Stray:us1:press:A2`;
    expect(walk(engine, [], (o) => o.includes(id))).toBe(true);
    // "a minion you control" — never the opposing one.
    expect(ids(engine).some((o) => o.endsWith(":press:M"))).toBe(false);
    runTrace(engine, [["Alice", id]]);
    expect(state.seats[0]!.minions.some((m) => m.name === "Underbridge Stray")).toBe(false); // 0 life
  });

  it("burns itself on an action against a card you control, for a locked minion only", () => {
    const state = threeSeatGame();
    const tf = state.frames[0]!;
    if (tf.kind === "turn") tf.seat = "Bob";
    state.seats[0]!.permanents.push(perm("cs1", "Creeping Sabotage"));
    state.seats[0]!.minions.push(makeAlly("A2", "Alice", 2, { name: "Second" }));
    stray(state, "Alice");
    find(state, "V1").locked = true;
    const engine = new VtesEngine(state, testRegistry);
    walk(engine, ["act:Creeping Sabotage:cs1:burn:W"], () => false, 1);
    const id = "ability:Underbridge Stray:US:burnunlock:V1";
    expect(walk(engine, [], (o) => o.includes(id))).toBe(true);
    expect(ids(engine).some((o) => o.endsWith(":burnunlock:A2"))).toBe(false); // already unlocked
    runTrace(engine, [["Alice", id]]);
    expect(find(state, "V1").locked).toBe(false);
    expect(state.seats[0]!.minions.some((m) => m.id === "US")).toBe(false);
  });

  it("G00019: an animal, neither mortal nor monster", () => {
    const tags = testRegistry["Underbridge Stray"]!.allyEntry!(null)!.tags ?? [];
    expect(tags).toContain("animal");
    expect(tags).not.toContain("mortal");
    expect(tags).not.toContain("monster");
  });
});

// ---------------------------------------------------------------------------
// Warsaw Station
// ---------------------------------------------------------------------------

const station = (locked = false): PermanentInPlay => perm("ws", "Warsaw Station", { locked, tags: ["location"] });
const UNLOCK = "ability:Warsaw Station:ws:unlockOnSuccess";
const RESCUE = "ability:Warsaw Station:ws:rescue:";

describe("Warsaw Station (102149)", () => {
  it("any Nosferatu's undirected action — another Methuselah's too, never another clan's", () => {
    for (const clan of ["Nosferatu", "Brujah"]) {
      const state = threeSeatGame();
      Object.assign(find(state, "V1"), { blood: 2, clan });
      state.seats[1]!.permanents.push(station());
      const engine = new VtesEngine(state, testRegistry);
      walk(engine, ["hunt:V1"], () => false, 1);
      const offered = walk(engine, [], (o, seat) => seat === "Bob" && o.includes(UNLOCK), 8);
      expect(offered).toBe(clan === "Nosferatu");
      if (offered) {
        runTrace(engine, [["Bob", UNLOCK]]);
        finish(engine, state);
        expect(find(state, "V1").locked).toBe(false);
      }
    }
  });

  it("needs a ready Nosferatu to be played", () => {
    for (const clan of ["Nosferatu", "Brujah"]) {
      const state = threeSeatGame();
      find(state, "V1").clan = clan;
      const tf = state.frames[0]!;
      if (tf.kind === "turn") Object.assign(tf, { phase: "master", masterActionsLeft: 1 });
      state.seats[0]!.hand.push({ id: "ws1", name: "Warsaw Station" });
      const engine = new VtesEngine(state, testRegistry);
      expect(ids(engine).some((o) => o.startsWith("play:Warsaw Station"))).toBe(clan === "Nosferatu");
    }
  });

  it("rescues any Methuselah's Nosferatu in torpor, even while locked; not another clan's", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "W"), { clan: "Nosferatu", inTorpor: true, locked: true });
    Object.assign(find(state, "M"), { clan: "Brujah", inTorpor: true });
    state.seats[0]!.permanents.push(station(true));
    const engine = new VtesEngine(state, testRegistry);
    expect(ids(engine)).toContain(`${RESCUE}W`);
    expect(ids(engine)).not.toContain(`${RESCUE}M`);
    runTrace(engine, [["Alice", `${RESCUE}W`]]);
    expect(find(state, "W").inTorpor).toBe(false);
    expect(find(state, "W").locked).toBe(true); // lock state unchanged
    expect(state.seats[0]!.permanents).toHaveLength(0);
  });

  it("ANK 20220218: rescuing the announced diablerie target leaves the action successful with no diablerie", () => {
    const run = (rescue: boolean): GameState => {
      const state = threeSeatGame();
      Object.assign(find(state, "W"), { clan: "Nosferatu", inTorpor: true });
      state.seats[1]!.permanents.push(station());
      const engine = new VtesEngine(state, testRegistry);
      walk(engine, ["diablerize:V1"], () => false, 1);
      finish(engine, state, rescue ? [`${RESCUE}W`] : []);
      return state;
    };
    const saved = run(true);
    expect(find(saved, "W").inTorpor).toBe(false);
    expect(saved.eventLog.some((e) => e.type === "ActionResolved" && e.success)).toBe(true);
    // Positive control: without the rescue W is diablerised.
    expect(run(false).seats[1]!.minions.some((m) => m.id === "W")).toBe(false);
  });

  it("LSJ 20090325-2: a vampire put into torpor during the action is brought back, but the action cannot continue", () => {
    const run = (actorBlood: number): { state: GameState; seen: Set<string> } => {
      const state = threeSeatGame();
      Object.assign(find(state, "V1"), { clan: "Nosferatu", blood: actorBlood });
      find(state, "V1").attached.push(perm("amb", "Ambulance"));
      Object.assign(find(state, "W"), { strength: 2 });
      state.seats[0]!.permanents.push(station());
      const engine = new VtesEngine(state, testRegistry);
      walk(engine, ["bleed:V1", "block:W"], () => false, 8);
      return { state, seen: finish(engine, state, [`${RESCUE}V1`]) };
    };
    const fallen = run(1);
    expect(fallen.state.eventLog.some((e) => e.type === "WentToTorpor" && e.minion === "V1")).toBe(true);
    expect(find(fallen.state, "V1").inTorpor).toBe(false);
    expect([...fallen.seen].some((o) => o.startsWith("ability:Ambulance"))).toBe(false);
    // Positive control: a blocked vampire who stays ready may continue.
    expect([...run(5).seen].some((o) => o.startsWith("ability:Ambulance"))).toBe(true);
  });

  /** Alice's Nosferatu calls Anarchist Uprising with the Station locked for it. */
  function referendum(): { state: GameState; engine: VtesEngine } {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { clan: "Nosferatu" });
    state.seats[0]!.hand.push({ id: "au1", name: "Anarchist Uprising" });
    state.seats[0]!.permanents.push(station());
    const engine = new VtesEngine(state, testRegistry);
    walk(engine, ["play:Anarchist Uprising", UNLOCK], () => false, 6);
    walk(engine, [UNLOCK], () => state.frames.some((f) => f.kind === "referendum"));
    return { state, engine };
  }

  it("LSJ 20090216: the unlock waits until the referendum is concluded", () => {
    const { state, engine } = referendum();
    expect(state.eventLog.some((e) => e.type === "ActionResolved" && e.success)).toBe(true);
    expect(find(state, "V1").locked).toBe(true);
    finish(engine, state);
    expect(find(state, "V1").locked).toBe(false);
    const at = (type: string) => state.eventLog.findIndex((e) => e.type === type);
    expect(at("MinionUnlocked")).toBeGreaterThan(at("ReferendumResolved"));
  });

  it("ANK 20180922: a vampire no longer Nosferatu at that point does not unlock", () => {
    const { state, engine } = referendum();
    find(state, "V1").clan = "Brujah";
    finish(engine, state);
    expect(find(state, "V1").locked).toBe(true);
  });

  it("ANK 20250120: the unlock applies even if the Station has left play", () => {
    const { state, engine } = referendum();
    state.seats[0]!.permanents.splice(0);
    finish(engine, state);
    expect(find(state, "V1").locked).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Creeping Sabotage
// ---------------------------------------------------------------------------

describe("Creeping Sabotage (102213) — X blood", () => {
  function table(own: number, others: number, blood: number): { state: GameState; engine: VtesEngine } {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { clan: "Nosferatu", blood });
    for (let i = 0; i < own; i++) state.seats[0]!.permanents.push(perm(`a${i}`, "Creeping Sabotage"));
    for (let i = 0; i < others; i++) state.seats[1]!.permanents.push(perm(`b${i}`, "Creeping Sabotage"));
    state.seats[0]!.hand.push({ id: "cs9", name: "Creeping Sabotage" });
    return { state, engine: new VtesEngine(state, testRegistry) };
  }
  const offered = (engine: VtesEngine) => ids(engine).some((o) => o.startsWith("play:Creeping Sabotage"));

  it("the first costs nothing; each copy you already control adds 1", () => {
    for (const own of [0, 1, 2]) {
      const { state, engine } = table(own, 3, 3);
      walk(engine, ["play:Creeping Sabotage"], () => false, 1);
      finish(engine, state);
      expect(find(state, "V1").blood).toBe(3 - own);
      expect(state.seats[0]!.permanents).toHaveLength(own + 1);
    }
  });

  it("cannot be played without the X blood; other Methuselahs' copies do not count", () => {
    expect(offered(table(2, 0, 1).engine)).toBe(false);
    expect(offered(table(1, 2, 1).engine)).toBe(true);
  });

  it("a blocked action pays nothing and puts nothing in play", () => {
    const { state, engine } = table(1, 0, 3);
    find(state, "M").attached.push(perm("rs", "Raven Spy", { statics: { intercept: 1 }, life: 1 }));
    walk(engine, ["play:Creeping Sabotage", "block:M"], () => false, 10);
    finish(engine, state);
    expect(state.seats[0]!.permanents).toHaveLength(1);
    expect(state.eventLog.some((e) => e.type === "BlockSucceeded" || e.type === "BlockDeclared")).toBe(true);
    // Only combat could have cost blood: M's hand strike deals 1.
    expect(find(state, "V1").blood).toBe(2);
  });

  it("needs a Nosferatu", () => {
    const { state } = table(0, 0, 3);
    find(state, "V1").clan = "Brujah";
    expect(offered(new VtesEngine(state, testRegistry))).toBe(false);
  });

  it("each copy burns 1 pool off the prey in the unlock phase", () => {
    const { state } = table(2, 0, 3);
    const tf = state.frames[0]!;
    if (tf.kind === "turn") Object.assign(tf, { phase: "unlock", unlockDone: false });
    new VtesEngine(state, testRegistry).decision();
    expect(state.seats[1]!.pool).toBe(8);
  });

  it("two copies at 1 pool burn the last pool, never below 0 (self-play gen-11)", () => {
    const { state } = table(2, 0, 3);
    state.seats[1]!.pool = 1;
    const tf = state.frames[0]!;
    if (tf.kind === "turn") Object.assign(tf, { phase: "unlock", unlockDone: false });
    new VtesEngine(state, testRegistry).decision();
    expect(state.seats[1]!.pool).toBe(0);
    expect(state.seats.every((s) => s.pool >= 0)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// The Warrens
// ---------------------------------------------------------------------------

describe("The Warrens (102216)", () => {
  function block(clan: string, title: string | null, action = "bleed:V1") {
    const state = threeSeatGame();
    const tf = state.frames[0]!;
    if (tf.kind !== "turn") throw new Error("turn");
    Object.assign(find(state, "M"), { clan, title, blood: 2 });
    Object.assign(find(state, "V1"), { blood: 3, disciplines: { obf: "basic" } });
    state.seats[0]!.hand.push({ id: "lic1", name: "Lost in Crowds" });
    state.seats[1]!.hand.push({ id: "tw1", name: "The Warrens" });
    const engine = new VtesEngine(state, testRegistry);
    const seen = new Set<string>();
    walk(engine, [action, "block:M", "play:Lost in Crowds:basic"], (o) => {
      o.forEach((x) => seen.add(x));
      return o.some((x) => x.startsWith("play:The Warrens"));
    }, 30);
    return { state, engine, offered: [...seen].some((x) => x.startsWith("play:The Warrens")) };
  }

  it("+2 intercept untitled, +3 titled, for 1 blood", () => {
    for (const [title, total] of [[null, 2], ["prince", 3]] as const) {
      const { state, engine } = block("Nosferatu", title);
      runTrace(engine, [["Bob", "play:The Warrens:basic:M"]]);
      walk(engine, [], () => find(state, "M").blood === 1 && state.frames.every((f) => f.kind !== "cardPlay"), 6);
      const af = state.frames.find((f) => f.kind === "action");
      if (af?.kind !== "action") throw new Error("no action");
      expect(currentIntercept(state, af.actionId, "M")).toBe(total);
      expect(find(state, "M").blood).toBe(1);
    }
  });

  it("needs a Nosferatu, and an action directed at you", () => {
    expect(block("Nosferatu", null).offered).toBe(true);
    expect(block("Brujah", null).offered).toBe(false);
    expect(block("Nosferatu", null, "hunt:V1").offered).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Protected District and the other "gains votes against" card
// ---------------------------------------------------------------------------

describe("Protected District (102214) — windows", () => {
  function table(): GameState {
    const state = threeSeatGame();
    find(state, "W").title = "primogen";
    state.seats[1]!.hand.push({ id: "pd1", name: "Protected District" });
    return state;
  }
  const seenBy = (state: GameState, prefer: string[]): string[] => {
    const engine = new VtesEngine(state, testRegistry);
    const seen = new Set<string>();
    walk(engine, prefer, (o) => {
      o.forEach((x) => x.startsWith("play:Protected District") && seen.add(x));
      return false;
    }, 40);
    return [...seen];
  };

  it("reduces only a bleed against you, and gives no votes outside a referendum", () => {
    const mine = seenBy(table(), ["bleed:V1"]);
    expect(mine.some((o) => o.includes(":reduce:"))).toBe(true);
    expect(mine.some((o) => o.includes(":votes"))).toBe(false);
    // Alice bleeds Bob: Carol's primogen is not the one being bled. (A bleed
    // reducer is offered to the bled seat only, whatever its `usable` says.)
    const state = table();
    find(state, "N").title = "primogen";
    state.seats[2]!.hand.push({ id: "pd2", name: "Protected District" });
    expect(seenBy(state, ["bleed:V1"]).some((o) => o.includes(":reduce:N:"))).toBe(false);
  });
});

describe("Loyalist (101130) — G00159", () => {
  it("LSJ 20031119: its votes against are cast at once; LSJ 20031115: not offered after voting for", () => {
    const run = (voteFirst: boolean) => {
      const state = threeSeatGame();
      Object.assign(find(state, "W"), { title: "primogen", sect: "sabbat", clan: "Ventrue antitribu" });
      state.seats[0]!.hand.push({ id: "au1", name: "Anarchist Uprising" });
      state.seats[1]!.hand.push({ id: "lo1", name: "Loyalist" });
      const engine = new VtesEngine(state, testRegistry);
      const prefer = voteFirst ? ["play:Anarchist Uprising", "vote:W:for"] : ["play:Anarchist Uprising"];
      const offered = walk(engine, prefer, (o) =>
        o.some((x) => x.startsWith("play:Loyalist")) && (!voteFirst || state.frames.some((f) =>
          f.kind === "referendum" && f.votes.length > 0)), 60);
      return { state, engine, offered };
    };
    const { state, engine, offered } = run(false);
    expect(offered).toBe(true);
    walk(engine, ["play:Loyalist"], () => state.eventLog.some((e) => e.type === "VotesChanged"), 20);
    const rf = state.frames.find((f) => f.kind === "referendum");
    if (rf?.kind !== "referendum") throw new Error("no referendum");
    expect(rf.votes.filter((v) => v.minion === "W")).toMatchObject([{ inFavor: false, count: 4 }]);
    expect(run(true).offered).toBe(false);
  });
});
