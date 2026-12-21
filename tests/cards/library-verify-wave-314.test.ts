/**
 * Wave 314 — priority retainers and their direct/group rulings.
 * Owl Companion, Dog Pack, Raptor, Szlachta Assistant/Bodyguard,
 * Dread Mastiff, Twisted Bloodhound and Omael Kuman.
 */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine, currentIntercept, handSizeOf, playCostFor } from "../../src/engine/index.ts";
import { testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}

function combat(state: GameState): CombatFrame | undefined {
  const f = state.frames.find((x) => x.kind === "combat");
  return f?.kind === "combat" ? f : undefined;
}

function action(state: GameState) {
  const f = state.frames.find((x) => x.kind === "action");
  return f?.kind === "action" ? f : undefined;
}

const ids = (engine: VtesEngine): string[] => engine.decision()?.options.map((o) => o.id) ?? [];

function passive(engine: VtesEngine): void {
  const dp = engine.decision();
  if (!dp) throw new Error("no decision while advancing");
  const option = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "end") ?? dp.options[0];
  if (!option) throw new Error(`no option in ${dp.window}`);
  engine.choose(option.id);
}

function advance(engine: VtesEngine, done: () => boolean, limit = 140): void {
  for (let i = 0; i < limit; i++) {
    if (done()) return;
    passive(engine);
  }
  throw new Error(`advance failed in ${engine.decision()?.window ?? "none"}: ${ids(engine).join(" ")}`);
}

function walk(
  engine: VtesEngine,
  prefer: string[] = [],
  stop: (opts: string[], seat: string) => boolean = () => false,
  limit = 160,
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
    } else {
      pick = opts.find((o) => o === "strike:hand") ?? opts.find((o) => o === "press:end") ??
        opts.find((o) => o === "pass") ?? opts.find((o) => o === "end") ?? opts[0]!;
    }
    engine.choose(pick);
  }
  return false;
}

function finishAction(engine: VtesEngine, state: GameState, prefer: string[] = []): void {
  walk(engine, prefer, () => !state.frames.some((f) => f.kind === "action" || f.kind === "cardPlay"));
}

function playAndPass(engine: VtesEngine, option: string): void {
  engine.choose(option);
  advance(engine, () => !engine.state.frames.some((f) => f.kind === "cardPlay"));
}

function seedHandAndLibrary(state: GameState, seatIndex: number): void {
  const seat = state.seats[seatIndex]!;
  seat.hand = Array.from({ length: 7 }, (_, i) => ({ id: `${seat.id}h${i}`, name: "Sermon of Caine" }));
  seat.library = Array.from({ length: 30 }, (_, i) => ({ id: `${seat.id}l${i}`, name: "Sermon of Caine" }));
}

function entry(id: string, name: string, mode: "basic" | "superior" | null = "basic"): PermanentInPlay {
  const compiled = testRegistry[name]?.permanentEntry?.(mode);
  if (!compiled) throw new Error(`no compiled permanent ${name}`);
  return {
    card: { id, name },
    locked: false,
    usedThisPhase: false,
    statics: compiled.statics ?? {},
    tags: compiled.tags ?? [],
    ...(compiled.life !== undefined ? { life: compiled.life } : {}),
  };
}

function recruited(name: string, mode: "basic" | "superior") {
  const state = threeSeatGame();
  const v1 = find(state, "V1");
  v1.disciplines = { ani: "superior" };
  v1.blood = 4;
  const reqPath = testRegistry[name]?.requiresPaths?.()?.[0];
  if (reqPath) Object.assign(v1, { sect: "sabbat", path: reqPath });
  state.seats[0]!.hand.push({ id: "recruit", name });
  const engine = new VtesEngine(state, testRegistry);
  const play = ids(engine).find((id) => id.startsWith(`play:${name}:${mode}`));
  if (!play) throw new Error(`no ${mode} recruit for ${name}`);
  engine.choose(play);
  finishAction(engine, state);
  const attached = v1.attached.find((p) => p.card.name === name);
  if (!attached) throw new Error(`${name} did not enter play`);
  return { state, engine, v1, entry: attached };
}

/** Alice bleeds Bob; M blocks and the block resolves into combat. */
function intoCombat(setup: (state: GameState) => void = () => {}) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 6 });
  Object.assign(find(state, "M"), { blood: 6 });
  setup(state);
  const engine = new VtesEngine(state, testRegistry);
  engine.choose("bleed:V1");
  advance(engine, () => engine.decision()?.seat === "Bob" && ids(engine).includes("block:M"));
  engine.choose("block:M");
  advance(engine, () => combat(state) !== undefined);
  return { state, engine };
}

function answerHandSizeDown(engine: VtesEngine, excludedCardId?: string): void {
  advance(engine, () => ids(engine).some((id) => id.includes(":handSizeDown:")));
  const option = ids(engine).find((id) => id.includes(":handSizeDown:") && (!excludedCardId || !id.endsWith(`:${excludedCardId}`)));
  if (!option) throw new Error("no suitable hand-size discard");
  engine.choose(option);
}

// ---------------------------------------------------------------------------
// Owl Companion
// ---------------------------------------------------------------------------

describe("Owl Companion (101340)", () => {
  it("G00018: recruited level fixes life and open-hand statics after Animalism is lost", () => {
    for (const [mode, life] of [["basic", 1], ["superior", 2]] as const) {
      const { v1, entry: owl } = recruited("Owl Companion", mode);
      v1.disciplines = {};
      expect(owl.life).toBe(life);
      expect(owl.statics.revealsOpposingHand).toBe(true);
      expect(v1.blood).toBe(4); // no blood cost
    }
  });

  it("G00019: an animal, neither mortal nor monster", () => {
    const owl = entry("owl", "Owl Companion");
    expect(owl.tags).toContain("animal");
    expect(owl.tags).not.toContain("mortal");
    expect(owl.tags).not.toContain("monster");
  });
});

// ---------------------------------------------------------------------------
// Dog Pack
// ---------------------------------------------------------------------------

describe("Dog Pack (100568)", () => {
  it("G00019: an animal, neither mortal nor monster", () => {
    const dog = entry("dog", "Dog Pack");
    expect(dog.life).toBe(1);
    expect(dog.tags).toContain("animal");
    expect(dog.tags).not.toContain("mortal");
    expect(dog.tags).not.toContain("monster");
  });

  it("printed: only a Gangrel can employ it, for 2 pool", () => {
    for (const clan of ["Ventrue", "Gangrel"]) {
      const state = threeSeatGame();
      find(state, "V1").clan = clan;
      state.seats[0]!.hand.push({ id: "dog", name: "Dog Pack" });
      const engine = new VtesEngine(state, testRegistry);
      const play = ids(engine).find((id) => id.startsWith("play:Dog Pack:basic"));
      expect(play !== undefined).toBe(clan === "Gangrel");
      if (play) {
        engine.choose(play);
        finishAction(engine, state);
        expect(state.seats[0]!.pool).toBe(8);
        expect(find(state, "V1").attached.some((p) => p.card.id === "dog")).toBe(true);
      }
    }
  });

  it("ANK 20190412: arriving after declaration makes the opponent's combat-ends strike have no effect", () => {
    const run = (withDog: boolean) => {
      const { state, engine } = intoCombat((s) => {
        find(s, "V1").disciplines = { pre: "superior" };
        find(s, "M").clan = "Gangrel";
        s.seats[0]!.hand.push({ id: "majesty", name: "Majesty" });
      });
      advance(engine, () => ids(engine).some((id) => id.startsWith("play:Majesty:superior")));
      engine.choose(ids(engine).find((id) => id.startsWith("play:Majesty:superior"))!);
      advance(engine, () => engine.decision()?.seat === "Bob" && engine.decision()?.window === "combat.chooseStrike");
      if (withDog) {
        const dog = entry("dog", "Dog Pack");
        engine.putPermanentInPlay({
          card: dog.card,
          seat: "Bob",
          attachTo: "M",
          statics: dog.statics,
          tags: dog.tags,
        });
      }
      advance(engine, () => engine.decision()?.seat === "Bob" && ids(engine).includes("strike:hand"));
      engine.choose("strike:hand");
      advance(engine, () => state.eventLog.some((e) => e.type === "CombatEnded") || engine.decision()?.window === "combat.press");
      return state;
    };

    const control = run(false);
    expect(control.eventLog.some((e) => e.type === "CombatEnded")).toBe(true);
    expect(find(control, "V1").locked).toBe(false); // Majesty's normal unlock

    const dog = run(true);
    expect(dog.eventLog.some((e) => e.type === "CombatEnded")).toBe(false);
    expect(find(dog, "V1").locked).toBe(true); // no Majesty effect
    // M's ordinary strike still resolves; only the declared combat-ends strike is suppressed.
    expect(find(dog, "V1").blood).toBeLessThan(find(control, "V1").blood);
    expect(dog.eventLog.some((e) => e.type === "DamageInflicted" && e.minion === "V1")).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Raptor
// ---------------------------------------------------------------------------

describe("Raptor (101545)", () => {
  it("printed: both levels give only the employer +1 intercept", () => {
    for (const mode of ["basic", "superior"] as const) {
      const state = threeSeatGame();
      find(state, "M").attached.push(entry("rap", "Raptor", mode));
      const engine = new VtesEngine(state, testRegistry);
      engine.choose("bleed:V1");
      advance(engine, () => engine.decision()?.seat === "Bob" && ids(engine).includes("block:M"));
      engine.choose("block:M");
      advance(engine, () => state.frames.some((f) => f.kind === "blockAttempt"));
      const af = action(state)!;
      expect(currentIntercept(state, af.actionId, "M")).toBe(1);
      expect(currentIntercept(state, af.actionId, "W")).toBe(0);
    }
  });

  it("G00018: recruited level fixes the superior hand penalty after Animalism is lost", () => {
    for (const mode of ["basic", "superior"] as const) {
      const { v1, entry: raptor } = recruited("Raptor", mode);
      v1.disciplines = {};
      expect(raptor.life).toBe(1);
      expect(raptor.statics.intercept).toBe(1);
      expect(raptor.statics.opposingHandSizePenalty).toBe(mode === "superior" ? 1 : undefined);
      expect(v1.blood).toBe(2); // 4 − the printed 2-blood cost
    }
  });

  it("G00019: an animal, neither mortal nor monster", () => {
    const raptor = entry("rap", "Raptor");
    expect(raptor.tags).toContain("animal");
    expect(raptor.tags).not.toContain("mortal");
    expect(raptor.tags).not.toContain("monster");
  });

  it("printed negative: basic Raptor does not make a full hand discard in combat", () => {
    const { state, engine } = intoCombat((s) => {
      seedHandAndLibrary(s, 0);
      find(s, "M").attached.push(entry("rap", "Raptor", "basic"));
    });
    advance(engine, () => engine.decision()?.window === "combat.beforeRange");
    expect(ids(engine).some((id) => id.includes(":handSizeDown:"))).toBe(false);
    expect(state.seats[0]!.hand).toHaveLength(7);
    expect(handSizeOf(state, "Alice")).toBe(7);
  });

  it("LSJ 20030530: a Psyche! follow-up redraws the opponent and makes them discard again", () => {
    const { state, engine } = intoCombat((s) => {
      seedHandAndLibrary(s, 0);
      seedHandAndLibrary(s, 1);
      s.seats[0]!.hand[0] = { id: "psy", name: "Psyche!" };
      find(s, "V1").disciplines = { cel: "superior" };
      find(s, "M").attached.push(entry("rap", "Raptor", "superior"));
    });
    const first = combat(state)!;
    answerHandSizeDown(engine, "psy");
    expect(state.seats[0]!.hand).toHaveLength(6);
    expect(handSizeOf(state, "Alice")).toBe(6);

    advance(engine, () => ids(engine).some((id) => id.startsWith("play:Psyche!:superior")));
    engine.choose(ids(engine).find((id) => id.startsWith("play:Psyche!:superior"))!);
    advance(engine, () => combat(state) !== undefined && combat(state) !== first && ids(engine).some((id) => id.includes(":handSizeDown:")));

    // Before answering, the old combat's expiry has drawn Alice back to seven;
    // the new combat is a fresh −1 and therefore asks for a fresh discard.
    expect(combat(state)).not.toBe(first);
    expect(state.seats[0]!.hand).toHaveLength(7);
    expect(handSizeOf(state, "Alice")).toBe(6);
    expect(state.eventLog.filter((e) => e.type === "CombatBegan")).toHaveLength(2);
    answerHandSizeDown(engine);
    expect(state.seats[0]!.hand).toHaveLength(6);
  });
});

// ---------------------------------------------------------------------------
// Dread Mastiff
// ---------------------------------------------------------------------------

function dreadFight(
  over: (state: GameState) => void = () => {},
  prefer: string[] = [],
  withMastiff = true,
): GameState {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 4 });
  Object.assign(find(state, "M"), { blood: 4 });
  if (withMastiff) find(state, "M").attached.push(entry("dm", "Dread Mastiff"));
  over(state);
  const engine = new VtesEngine(state, testRegistry);
  walk(engine, ["bleed:V1", "block:M"], () => false, 8);
  walk(engine, prefer, () => state.eventLog.some((e) => e.type === "CombatEnded"));
  return state;
}

describe("Dread Mastiff (102317)", () => {
  it("printed: 1 close-range environmental damage, no long-range damage, and only superior has a press", () => {
    expect(find(dreadFight(), "V1").blood).toBe(2); // hand strike + mastiff
    const basic = entry("dm", "Dread Mastiff");
    const superior = entry("dm", "Dread Mastiff", "superior");
    expect(basic.life).toBe(2);
    expect(basic.statics.combatRoundDamage).toEqual({ amount: 1, ranged: false });
    expect(basic.statics.pressPerCombat).toBeUndefined();
    expect(superior.life).toBe(2);
    expect(superior.statics.pressPerCombat).toBe(1);
    expect(superior.tags).toContain("animal");

    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { blood: 4 });
    find(state, "M").attached.push(entry("dm", "Dread Mastiff"));
    const engine = new VtesEngine(state, testRegistry);
    walk(engine, ["bleed:V1", "block:M"], (opts) => opts.includes("strike:hand"), 40);
    combat(state)!.range = "long";
    walk(engine, [], () => state.eventLog.some((e) => e.type === "CombatEnded"));
    expect(find(state, "V1").blood).toBe(4);
  });

  it("G00016: the retainer is the source, so retainer immunity prevents only its damage", () => {
    const state = dreadFight((s) => find(s, "V1").attached.push({
      card: { id: "im", name: "Immunity" }, locked: false, usedThisPhase: false,
      statics: { immuneDamageFrom: ["retainer"] }, tags: [],
    }));
    expect(find(state, "V1").blood).toBe(3); // M's hand strike still lands
  });

  it("G00017: damage lands through dodge, but a combat-ends strike prevents it", () => {
    const dodge = (s: GameState) => {
      find(s, "V1").disciplines = { cel: "basic" };
      s.seats[0]!.hand.push({ id: "ss", name: "Side Strike" });
    };
    expect(find(dreadFight(dodge, ["play:Side Strike:basic"]), "V1").blood).toBe(3);
    expect(find(dreadFight(dodge, ["play:Side Strike:basic"], false), "V1").blood).toBe(4);

    const majesty = (s: GameState) => {
      find(s, "V1").disciplines = { pre: "basic" };
      s.seats[0]!.hand.push({ id: "mj", name: "Majesty" });
    };
    const ended = dreadFight(majesty, ["play:Majesty:basic"]);
    expect(find(ended, "V1").blood).toBe(3); // only Majesty's own cost
    expect(ended.eventLog.some((e) => e.type === "CombatEnded")).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Szlachta Assistant
// ---------------------------------------------------------------------------

function playCost(engine: VtesEngine, name: string): { blood: number; pool: number } {
  const option = engine.decision()?.options.find((o) => o.kind === "playCard" && o.name === name);
  if (option?.kind !== "playCard") throw new Error(`no play option for ${name}`);
  return { blood: option.cost?.blood ?? 0, pool: option.cost?.pool ?? 0 };
}

describe("Szlachta Assistant (102360)", () => {
  it("printed: burns for exactly −2 blood or pool, only for a Tzimisce-required ghoul ally", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { clan: "Tzimisce", blood: 5 });
    find(state, "V1").attached.push(entry("sa", "Szlachta Assistant"));
    state.seats[0]!.pool = 8;
    state.seats[0]!.hand.push(
      { id: "wg", name: "War Ghoul" },
      { id: "rg", name: "Rafastio Ghoul" },
      { id: "sb", name: "Szlachta Bodyguard" },
    );
    const engine = new VtesEngine(state, testRegistry);
    const discount = engine.decision()?.options.find((o) => o.id === "ability:Szlachta Assistant:sa:discount");
    expect(discount?.label).toContain("2 cost reduction");
    const before = {
      war: playCost(engine, "War Ghoul"),
      rafastio: playCost(engine, "Rafastio Ghoul"),
      bodyguard: playCost(engine, "Szlachta Bodyguard"),
    };
    engine.choose("ability:Szlachta Assistant:sa:discount");
    expect(find(state, "V1").attached.some((p) => p.card.id === "sa")).toBe(false);
    expect(playCost(engine, "War Ghoul").pool).toBe(before.war.pool - 2);
    expect(playCost(engine, "Rafastio Ghoul")).toEqual(before.rafastio); // no Tzimisce requirement
    expect(playCost(engine, "Szlachta Bodyguard")).toEqual(before.bodyguard); // not an ally

    const bloodPriced = {
      name: "Blood-priced test ghoul", bloodCost: 2, poolCost: 0,
      types: ["ally" as const], requires: [], requiresClans: ["Tzimisce"], tags: ["ghoul"],
    };
    expect(playCostFor(state, bloodPriced, find(state, "V1"), null, null).blood).toBe(0);
    expect(playCostFor(state, { ...bloodPriced, tags: [] }, find(state, "V1"), null, null).blood).toBe(2);
  });

  it("printed: both Szlachta retainers are 2-life ghouls requiring Tzimisce; only Bodyguard costs 1 blood", () => {
    for (const [name, expectedBlood] of [["Szlachta Assistant", 2], ["Szlachta Bodyguard", 1]] as const) {
      for (const clan of ["Ventrue", "Tzimisce"]) {
        const state = threeSeatGame();
        Object.assign(find(state, "V1"), { clan, blood: 2 });
        state.seats[0]!.hand.push({ id: "sz", name });
        const engine = new VtesEngine(state, testRegistry);
        const play = ids(engine).find((id) => id.startsWith(`play:${name}:basic`));
        expect(play !== undefined).toBe(clan === "Tzimisce");
        if (play) {
          engine.choose(play);
          finishAction(engine, state);
          const retainer = find(state, "V1").attached.find((p) => p.card.id === "sz")!;
          expect(retainer.life).toBe(2);
          expect(retainer.tags).toContain("ghoul");
          expect(find(state, "V1").blood).toBe(expectedBlood);
        }
      }
    }
  });

  it("printed: the discounted recruit resolves and spends the one-shot modifier", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1"), { clan: "Tzimisce", blood: 5 });
    find(state, "V1").attached.push(entry("sa", "Szlachta Assistant"));
    find(state, "V1").attached.push(entry("fuel", "Raven Spy"));
    state.seats[0]!.pool = 3;
    state.seats[0]!.hand.push({ id: "wg", name: "War Ghoul" });
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("ability:Szlachta Assistant:sa:discount");
    const play = engine.decision()?.options.find((o) => o.kind === "playCard" && o.name === "War Ghoul" && o.params["burn"] === "fuel");
    if (play?.kind !== "playCard") throw new Error("no discounted War Ghoul recruit with fuel");
    expect(play.cost?.pool).toBe(1);
    engine.choose(play.id);
    finishAction(engine, state);
    expect(state.seats[0]!.pool).toBe(2);
    expect(state.seats[0]!.minions.some((m) => m.name === "War Ghoul")).toBe(true);
    expect(find(state, "V1").attached.some((p) => p.card.id === "fuel")).toBe(false);
    expect(state.seats[0]!.playCostMods ?? []).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// Szlachta Bodyguard
// ---------------------------------------------------------------------------

const BODYGUARD_FAIL = "ability:Szlachta Bodyguard:sb:failaction";

function bodyguardRush(
  extra: Array<{ id: string; name: string }> = [],
  disciplines: Record<string, "basic" | "superior"> = { cel: "basic", tha: "basic" },
  target = "M",
) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { disciplines, blood: 6 });
  find(state, "M").clan = "Tzimisce";
  find(state, "M").attached.push(entry("sb", "Szlachta Bodyguard"));
  state.seats[0]!.hand.push({ id: "hm", name: "Hunter's Mark" }, ...extra);
  const engine = new VtesEngine(state, testRegistry);
  const play = ids(engine).find((id) => id.startsWith("play:Hunter's Mark:basic") && id.includes(`:${target}:`));
  if (!play) throw new Error("no rush at M");
  playAndPass(engine, play);
  return { state, engine };
}

function failedBodyguardRush(extra: Array<{ id: string; name: string }> = [], disciplines: Record<string, "basic" | "superior"> = { cel: "basic", tha: "basic" }) {
  const game = bodyguardRush(extra, disciplines);
  expect(walk(game.engine, [], (opts) => opts.includes(BODYGUARD_FAIL), 20)).toBe(true);
  game.engine.choose(BODYGUARD_FAIL);
  advance(game.engine, () => game.state.eventLog.some((e) => e.type === "ActionResolved"));
  return game;
}

describe("Szlachta Bodyguard (102361)", () => {
  it("G00156: fail-action is offered before a block, never during the attempt or after it succeeds", () => {
    const { state, engine } = bodyguardRush();
    let blockDeclared = false;
    for (let i = 0; i < 20 && !blockDeclared; i++) {
      const dp = engine.decision()!;
      if (dp.options.some((o) => o.id === BODYGUARD_FAIL)) {
        const block = dp.options.find((o) => o.id === "block:M");
        if (block) {
          engine.choose(block.id);
          blockDeclared = true;
          break;
        }
      }
      passive(engine);
    }
    expect(blockDeclared).toBe(true); // positive control: it was legal before the attempt
    let impulses = 0;
    for (let i = 0; i < 8 && state.frames.some((f) => f.kind === "blockAttempt"); i++) {
      impulses++;
      expect(ids(engine)).not.toContain(BODYGUARD_FAIL);
      passive(engine);
    }
    expect(impulses).toBeGreaterThan(0);
    advance(engine, () => combat(state) !== undefined);
    expect(ids(engine)).not.toContain(BODYGUARD_FAIL);
  });

  it("printed: fail-action needs a minion YOU control; another seat's minion is not a target", () => {
    const { state, engine } = bodyguardRush([], { cel: "basic", tha: "basic" }, "N");
    let seen = false;
    walk(engine, [], (opts) => {
      seen ||= opts.includes(BODYGUARD_FAIL);
      return combat(state) !== undefined;
    }, 40);
    expect(seen).toBe(false);
    expect(combat(state)).toBeDefined(); // positive control: the rush itself proceeded
  });

  it("printed: an already locked Bodyguard cannot pay the lock-to-prevent price", () => {
    const run = (locked: boolean) => {
      const { state, engine } = intoCombat((s) => {
        find(s, "M").clan = "Tzimisce";
        const bodyguard = entry("sb", "Szlachta Bodyguard");
        bodyguard.locked = locked;
        find(s, "M").attached.push(bodyguard);
      });
      let offered = false;
      walk(engine, [], (opts) => {
        offered ||= opts.includes("ability:Szlachta Bodyguard:sb:prevent");
        return engine.decision()?.window === "combat.press" || state.eventLog.some((e) => e.type === "CombatEnded");
      }, 80);
      return offered;
    };
    expect(run(false)).toBe(true);
    expect(run(true)).toBe(false);
  });

  it("G00157: after-resolution modifiers still work after the Bodyguard fails an action", () => {
    const { state, engine } = failedBodyguardRush([{ id: "z", name: "Zephyr" }], { cel: "superior", tha: "basic" });
    playAndPass(engine, ids(engine).find((id) => id.startsWith("play:Zephyr:superior"))!);
    expect(find(state, "V1").locked).toBe(false);
  });

  it("G00157: the failed action still consumes its NRA opportunity", () => {
    const { state, engine } = failedBodyguardRush([{ id: "hm2", name: "Hunter's Mark" }]);
    advance(engine, () => action(state) === undefined);
    find(state, "V1").locked = false; // isolate NRA from announcement locking
    expect(ids(engine).some((id) => id.startsWith("play:Hunter's Mark"))).toBe(false);
    expect(ids(engine)).toContain("bleed:V1");
  });

  it("G00157: failure is not a block, so superior Freak Drive is not offered and no combat follows", () => {
    const { state, engine } = failedBodyguardRush([{ id: "fd", name: "Freak Drive" }], {
      cel: "basic", tha: "basic", for: "superior",
    });
    expect(state.eventLog.some((e) => e.type === "BlockSucceeded")).toBe(false);
    expect(ids(engine).some((id) => id.startsWith("play:Freak Drive:superior"))).toBe(false);
    expect(combat(state)).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// Twisted Bloodhound
// ---------------------------------------------------------------------------

describe("Twisted Bloodhound (102344)", () => {
  it("printed: a 3-life ghoul retainer costing 1 pool, recruited on the employer", () => {
    const { state, v1, entry: hound } = recruited("Twisted Bloodhound", "basic");
    expect(hound.life).toBe(3);
    expect(hound.tags).toContain("ghoul");
    expect(state.seats[0]!.pool).toBe(9);
    expect(v1.attached).toContain(hound);
  });
});

// ---------------------------------------------------------------------------
// Omael Kuman
// ---------------------------------------------------------------------------

describe("Omael Kuman (101320)", () => {
  it("G00044: a ghoul, not a mortal", () => {
    const omael = entry("ok", "Omael Kuman");
    expect(omael.life).toBe(1);
    expect(omael.tags).toContain("ghoul");
    expect(omael.tags).not.toContain("mortal");
  });

  it("printed: a unique 1-pool retainer requiring Banu Haqim", () => {
    for (const clan of ["Ventrue", "Banu Haqim"]) {
      const state = threeSeatGame();
      find(state, "V1").clan = clan;
      state.seats[0]!.hand.push({ id: "ok", name: "Omael Kuman" });
      const engine = new VtesEngine(state, testRegistry);
      const play = ids(engine).find((id) => id.startsWith("play:Omael Kuman:basic"));
      expect(play !== undefined).toBe(clan === "Banu Haqim");
      if (play) {
        engine.choose(play);
        finishAction(engine, state);
        expect(state.seats[0]!.pool).toBe(9);
        expect(testRegistry["Omael Kuman"]!.isUnique).toBe(true);
      }
    }
  });

  it("G00127: the first set range cannot be reset, while the pre-range window remains open", () => {
    const { state, engine } = intoCombat((s) => find(s, "M").attached.push(entry("ok", "Omael Kuman")));
    const bloodBefore = find(state, "M").blood;
    const id = "ability:Omael Kuman:ok:range:long";
    expect(walk(engine, [], (opts) => opts.includes(id), 20)).toBe(true);
    engine.choose(id);
    expect(combat(state)!.range).toBe("long");
    expect(combat(state)!.skipRangeNextRound).toBe(true);
    expect(combat(state)!.step).toBe("beforeRange");
    expect(find(state, "M").blood).toBe(bloodBefore - 1);

    engine.setCombatRange("close"); // a later pre-range setter cannot reset it
    expect(combat(state)!.range).toBe("long");
    expect(engine.decision()?.window).toBe("combat.beforeRange");
  });

  it("PIB 20120214: an earlier range-setting effect has priority over Omael", () => {
    const { state, engine } = intoCombat((s) => find(s, "M").attached.push(entry("ok", "Omael Kuman")));
    combat(state)!.range = "long";
    combat(state)!.skipRangeNextRound = true;
    let seen = false;
    walk(engine, [], (opts, _seat) => {
      seen ||= opts.some((id) => id.startsWith("ability:Omael Kuman:ok:range:"));
      return opts.includes("strike:hand");
    }, 30);
    expect(seen).toBe(false);
    expect(combat(state)!.range).toBe("long");
  });

  it("printed: only round one and only with the 1-blood price; the positive control is above", () => {
    const noBlood = intoCombat((s) => {
      find(s, "M").blood = 0;
      find(s, "M").attached.push(entry("ok", "Omael Kuman"));
    });
    let seenWithoutBlood = false;
    walk(noBlood.engine, [], (opts) => {
      seenWithoutBlood ||= opts.some((id) => id.startsWith("ability:Omael Kuman:ok:range:"));
      return noBlood.engine.decision()?.window === "combat.range";
    }, 30);
    expect(seenWithoutBlood).toBe(false);

    const roundTwo = intoCombat((s) => find(s, "M").attached.push(entry("ok", "Omael Kuman")));
    combat(roundTwo.state)!.round = 2;
    let seenInRoundTwo = false;
    walk(roundTwo.engine, [], (opts) => {
      seenInRoundTwo ||= opts.some((id) => id.startsWith("ability:Omael Kuman:ok:range:"));
      return roundTwo.engine.decision()?.window === "combat.range";
    }, 30);
    expect(seenInRoundTwo).toBe(false);
  });
});
