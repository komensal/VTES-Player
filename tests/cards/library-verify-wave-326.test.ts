/**
 * Verification wave 326 — G6 New Blood II/III crypt wave:
 * Casey Snyder (4.3), Kuyén (4.50 + ruling 9046.201574), Keegan (4.105),
 * Ragnar Nordstrom (4.106), "Coach" Tyrone Soros (4.107),
 * Sergio Bueno (4.108), Dafina Hanganu (4.160), Egidia Arrú (4.161),
 * Hel-Blá (4.162), Roger de Camden (4.163).
 *
 * Test names begin with the ruling id they close where one exists
 * (ANK 20210913, LSJ 20090116, ANK 20220218, LSJ 20011022, RBK recruit-ally,
 * LSJ 20100204, LSJ 20100302-1); "printed:" tests close the card item itself
 * and the group-ruling "not applicable" notes name the remaining ids.
 */

import { describe, expect, it } from "vitest";
import type {
  ActionFrame,
  GameState,
  MinionState,
  PermanentInPlay,
  PricedCard,
} from "../../src/engine/index.ts";
import { VtesEngine, blockTollFor, currentStealth, playCostFor } from "../../src/engine/index.ts";
import { buildHandlerRegistry } from "../../src/cards/effects/cards.ts";
import { importCryptCard } from "../../src/ui/cardinfo.ts";
import { makeAlly, makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const handlers = buildHandlerRegistry();

type Seen = { seat: string; window: string; ids: string[] };

const CRYPT_IDS: Record<string, number> = {
  "Casey Snyder (G6)": 201521,
  "Kuyén (G6)": 201574,
  "Keegan (G6)": 201659,
  "Ragnar Nordstrom (G6)": 201660,
  '"Coach" Tyrone Soros (G6)': 201661,
  "Sergio Bueno (G6)": 201662,
  "Dafina Hanganu (G6)": 201729,
  "Egidia Arrú (G6)": 201730,
  "Hel-Blá (G6)": 201731,
  "Roger de Camden (G6)": 201732,
};

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
const seatOf = (state: GameState, id: string) => state.seats.find((s) => s.id === id)!;
const optionIds = (engine: VtesEngine): string[] => engine.decision()?.options.map((o) => o.id) ?? [];
const options = (engine: VtesEngine) => engine.decision()?.options ?? [];

/** Attach the card's own crypt entry and the printed stats from the catalogue. */
function giveCrypt(m: MinionState, cryptName: string): MinionState {
  const entry = handlers[cryptName]?.cryptEntry?.();
  if (!entry) throw new Error(`no crypt entry for ${cryptName}`);
  const card = importCryptCard(CRYPT_IDS[cryptName]!);
  m.attached.push({
    card: { id: m.id, name: cryptName },
    controller: m.controller,
    owner: m.controller,
    locked: false,
    usedThisPhase: false,
    statics: entry.statics,
    tags: entry.tags,
  });
  m.clan = card.clan;
  m.capacity = card.capacity;
  m.sect = card.sect;
  m.title = card.title;
  if (card.titleCity !== undefined) m.titleCity = card.titleCity;
  else delete m.titleCity;
  m.disciplines = { ...card.disciplines };
  return m;
}

function entry(id: string, name: string, over: Partial<PermanentInPlay> = {}): PermanentInPlay {
  return { card: { id, name }, locked: false, usedThisPhase: false, statics: {}, tags: [], ...over };
}

function drive(
  engine: VtesEngine,
  state: GameState,
  script: Array<[string, string]>,
  until?: () => boolean,
): Seen[] {
  const queue = [...script];
  const seen: Seen[] = [];
  let moved = false;
  for (let i = 0; i < 600; i++) {
    if (until?.()) break;
    if (moved && queue.length === 0 && state.frames.every((f) => f.kind === "turn")) break;
    const dp = engine.decision();
    if (!dp) break;
    const ids = dp.options.map((o) => o.id);
    seen.push({ seat: dp.seat, window: dp.window, ids });
    const head = queue[0];
    let pick = head && head[0] === dp.seat ? ids.find((id) => id.startsWith(head[1])) : undefined;
    if (pick) queue.shift();
    else
      pick =
        ids.find((id) => id === "pass") ??
        ids.find((id) => id === "press:end") ??
        ids.find((id) => id === "end") ??
        ids.find((id) => id.startsWith("strike:hand")) ??
        ids[0];
    engine.choose(pick!);
    moved = true;
  }
  if (queue.length > 0) throw new Error(`never offered: ${JSON.stringify(queue)}`);
  return seen;
}

function walkTo(engine: VtesEngine, prefix: string, limit = 160): boolean {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) return false;
    if (dp.options.some((o) => o.id.startsWith(prefix))) return true;
    const pick =
      dp.options.find((o) => o.id === "pass") ??
      dp.options.find((o) => o.id === "press:end") ??
      dp.options.find((o) => o.id === "end") ??
      dp.options.find((o) => o.id.startsWith("strike:hand")) ??
      dp.options[0]!;
    engine.choose(pick.id);
  }
  return false;
}

function masterPhase(state: GameState): void {
  const tf = state.frames[0]!;
  if (tf.kind !== "turn") throw new Error("fixture: expected turn frame");
  tf.phase = "master";
  tf.masterActionsLeft = 1;
  tf.unlockDone = true;
  tf.edgeDone = true;
  tf.unlockAbilitiesDone = true;
}

function priced(over: Partial<PricedCard> = {}): PricedCard {
  return {
    name: "Fixture",
    bloodCost: 1,
    poolCost: 0,
    types: ["action"],
    requires: [],
    requiresClans: [],
    tags: [],
    ...over,
  };
}

// ---------------------------------------------------------------------------
// Crypt metadata (all ten)
// ---------------------------------------------------------------------------

describe("G6 crypt metadata (4.3, 4.50, 4.105–4.108, 4.160–4.163)", () => {
  const cards = [
    [201521, "Casey Snyder (G6)", "Gangrel", 6, "anarch", "baron", "Columbus",
      { ani: "basic", cel: "basic", for: "basic", pro: "superior" }],
    [201574, "Kuyén (G6)", "Gangrel", 6, "anarch", "baron", "Santiago",
      { ani: "superior", pro: "superior" }],
    [201659, "Keegan (G6)", "Gangrel", 8, "anarch", null, undefined,
      { aus: "basic", cel: "basic", ani: "superior", for: "superior", pro: "superior" }],
    [201660, "Ragnar Nordstrom (G6)", "Gangrel", 8, "anarch", null, undefined,
      { cel: "basic", pot: "basic", ani: "superior", for: "superior", pro: "superior" }],
    [201661, '"Coach" Tyrone Soros (G6)', "Ministry", 3, "anarch", null, undefined,
      { obf: "basic", pre: "basic" }],
    [201662, "Sergio Bueno (G6)", "Ministry", 8, "anarch", "baron", "Santo Domingo",
      { aus: "basic", pot: "basic", obf: "superior", pre: "superior", pro: "superior" }],
    [201729, "Dafina Hanganu (G6)", "Lasombra", 8, "camarilla", "prince", "Constanza",
      { for: "basic", dom: "superior", obl: "superior", pot: "superior" }],
    [201730, "Egidia Arrú (G6)", "Lasombra", 8, "camarilla", null, undefined,
      { pro: "basic", dom: "superior", obl: "superior", pot: "superior" }],
    [201731, "Hel-Blá (G6)", "Hecata", 9, "independent", null, undefined,
      { obf: "basic", aus: "superior", for: "superior", obl: "superior", pot: "superior" }],
    [201732, "Roger de Camden (G6)", "Hecata", 10, "camarilla", "prince", "Edinburgh",
      { aus: "superior", for: "superior", obf: "superior", obl: "superior", pre: "superior" }],
  ] as const;

  it("printed: imports the printed clan, capacity, sect, title/city and disciplines; all are implemented", () => {
    for (const [id, name, clan, capacity, sect, title, titleCity, disciplines] of cards) {
      const card = importCryptCard(id);
      expect(card, name).toMatchObject({
        id, name, clan, capacity, sect, title, disciplines, hasUnimplementedAbility: false,
      });
      expect(card.titleCity, name).toBe(titleCity);
    }
  });
});

// ---------------------------------------------------------------------------
// 4.3 Casey Snyder + 4.107 "Coach" Tyrone Soros — bare sect/title
// ---------------------------------------------------------------------------

describe("bare sect/title vampires (4.3, 4.107)", () => {
  for (const name of ["Casey Snyder (G6)", '"Coach" Tyrone Soros (G6)']) {
    it(`printed: ${name} invents no ability and offers no ability option`, () => {
      expect(handlers[name]?.cryptEntry?.().statics, name).toEqual({});
      const state = threeSeatGame();
      giveCrypt(find(state, "V1"), name);
      const engine = new VtesEngine(state, testRegistry);
      const seen = drive(engine, state, [["Alice", "bleed:V1"]]);
      const ids = seen.flatMap((s) => s.ids);
      expect(ids.some((i) => i.startsWith(`ability:${name}`)), name).toBe(false);
      expect(ids.some((i) => i.startsWith(`act:${name}`)), name).toBe(false);
      expect(ids.some((i) => i.includes(":discardFor:"))).toBe(false);
    });
  }
});

// ---------------------------------------------------------------------------
// 4.50 Kuyén (201574) + ruling 9046.201574
// ---------------------------------------------------------------------------

describe("Kuyén (4.50)", () => {
  function kuyenBoard(handCard: string): { state: GameState; engine: VtesEngine; v1: MinionState } {
    const state = threeSeatGame();
    const v1 = find(state, "V1");
    giveCrypt(v1, "Kuyén (G6)");
    v1.blood = 4;
    state.seats[0]!.minions.push(
      makeMinion("V2", "Alice", { capacity: 6, blood: 4, disciplines: { ani: "superior", pro: "superior" } }),
    );
    state.seats[0]!.hand = [{ id: "h", name: handCard }];
    return { state, engine: new VtesEngine(state, testRegistry), v1 };
  }
  const playOptions = (engine: VtesEngine, name: string) =>
    options(engine).filter(
      (o): o is Extract<typeof o, { kind: "playCard" }> => o.kind === "playCard" && o.name === name,
    );

  it("printed: an ANIMAL ALLY costs Kuyén 1 less blood; another vampire pays the printed 1", () => {
    const { engine } = kuyenBoard("Underbridge Stray");
    const opts = playOptions(engine, "Underbridge Stray");
    const kuyen = opts.find((o) => o.minion === "V1");
    const other = opts.find((o) => o.minion === "V2");
    expect(kuyen?.cost).toMatchObject({ blood: 0, pool: 0 });
    expect(other?.cost).toMatchObject({ blood: 1, pool: 0 });
  });

  it("printed: an ANIMAL RETAINER costs Kuyén 1 less blood and actually pays the discounted price", () => {
    const { state, engine, v1 } = kuyenBoard("Raven Spy");
    const opts = playOptions(engine, "Raven Spy");
    const kuyenOpts = opts.filter((o) => o.minion === "V1");
    const otherOpt = opts.find((o) => o.minion === "V2");
    expect(kuyenOpts.length).toBeGreaterThan(0);
    expect(kuyenOpts.every((o) => o.cost?.blood === 0)).toBe(true);
    expect(otherOpt?.cost?.blood).toBe(1);
    const before = v1.blood;
    const pick = kuyenOpts[0]!;
    runTrace(engine, [["Alice", pick.id]]);
    drive(engine, state, []);
    expect(v1.blood).toBe(before);
    expect(v1.attached.some((p) => p.card.name === "Raven Spy")).toBe(true);
  });

  it("printed: -1 blood OR pool, only on animal allies/retainers, only for Kuyén, clamped at zero", () => {
    const state = threeSeatGame();
    const k = giveCrypt(find(state, "V1"), "Kuyén (G6)");
    const other = find(state, "W");
    const ally = priced({ types: ["ally"], tags: ["animal"] });
    expect(playCostFor(state, ally, k, null, null)).toEqual({ blood: 0, pool: 0 });
    expect(playCostFor(state, priced({ bloodCost: 2, types: ["ally"], tags: ["animal"] }), k, null, null))
      .toEqual({ blood: 1, pool: 0 });
    expect(playCostFor(state, priced({ types: ["retainer"], tags: ["animal"], bloodCost: 0, poolCost: 2 }), k, null, null))
      .toEqual({ blood: 0, pool: 1 });
    expect(playCostFor(state, ally, other, null, null)).toEqual({ blood: 1, pool: 0 });
    expect(playCostFor(state, priced({ types: ["ally"], tags: [] }), k, null, null)).toEqual({ blood: 1, pool: 0 });
    // "(allies and retainers)": an animal-tagged card of another type is not an Animal here.
    expect(playCostFor(state, priced({ types: ["equipment"], tags: ["animal"] }), k, null, null))
      .toEqual({ blood: 1, pool: 0 });
    expect(playCostFor(state, priced({ bloodCost: 0, poolCost: 0 }), k, null, null))
      .toEqual({ blood: 0, pool: 0 });
  });

  it("ANK 20210913: an animal ally recruited through Piper is discounted for Kuyén, full price for another Anarch", () => {
    const viaPiper = (withKuyen: boolean) => {
      const state = threeSeatGame();
      masterPhase(state);
      const v1 = find(state, "V1");
      if (withKuyen) {
        giveCrypt(v1, "Kuyén (G6)");
      } else {
        Object.assign(v1, { sect: "anarch", disciplines: { ani: "superior" } });
      }
      v1.blood = 4;
      state.seats[0]!.hand = [{ id: "pi", name: "Piper" }, { id: "rec", name: "Underbridge Stray" }];
      const engine = new VtesEngine(state, testRegistry);
      const opt = playOptions(engine, "Piper").find(
        (o) => o.id.includes(":rec:") && o.id.includes(":V1:"),
      );
      expect(opt, `withKuyen=${withKuyen}`).toBeDefined();
      const before = v1.blood;
      runTrace(engine, [["Alice", opt!.id]]);
      drive(engine, state, []);
      return { state, v1, spent: before - v1.blood };
    };
    const k = viaPiper(true);
    expect(k.spent).toBe(0);
    expect(k.state.seats[0]!.minions.some((m) => m.name === "Underbridge Stray")).toBe(true);
    const plain = viaPiper(false);
    expect(plain.spent).toBe(1);
    expect(plain.state.seats[0]!.minions.some((m) => m.name === "Underbridge Stray")).toBe(true);
  });

  it("LSJ 20090116: the discount works on an animal retainer employed non-standardly through Pack Alpha", () => {
    const intoCombat = (withKuyen: boolean) => {
      const state = threeSeatGame();
      const v1 = find(state, "V1");
      if (withKuyen) {
        giveCrypt(v1, "Kuyén (G6)");
      } else {
        v1.disciplines = { ani: "superior" };
      }
      v1.blood = 4;
      state.seats[0]!.hand.push({ id: "pa", name: "Pack Alpha" }, { id: "rs", name: "Raven Spy" });
      const engine = new VtesEngine(state, testRegistry);
      runTrace(engine, [
        ["Alice", "bleed:V1"],
        ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
        ["Alice", "pass"], ["Bob", "block:M"],
        ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ]);
      return { state, engine, v1 };
    };
    const k = intoCombat(true);
    const play = optionIds(k.engine).find((id) => id.startsWith("play:Pack Alpha:basic:V1:rs:"));
    expect(play).toBeDefined();
    const before = k.v1.blood;
    runTrace(k.engine, [
      ["Alice", play!],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    expect(k.v1.attached.some((p) => p.card.name === "Raven Spy")).toBe(true);
    expect(k.v1.blood).toBe(before);

    const plain = intoCombat(false);
    const playPlain = optionIds(plain.engine).find((id) => id.startsWith("play:Pack Alpha:basic:V1:rs:"));
    expect(playPlain).toBeDefined();
    const beforePlain = plain.v1.blood;
    runTrace(plain.engine, [
      ["Alice", playPlain!],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    expect(plain.v1.attached.some((p) => p.card.name === "Raven Spy")).toBe(true);
    expect(plain.v1.blood).toBe(beforePlain - 1);
  });
});

// ---------------------------------------------------------------------------
// 4.105 Keegan (201659) + group ruling G00077 [ANK 20220218]
// ---------------------------------------------------------------------------

describe("Keegan (4.105)", () => {
  function keeganBoard(): { state: GameState; engine: VtesEngine; keegan: MinionState } {
    const state = threeSeatGame();
    const keegan = giveCrypt(find(state, "V1"), "Keegan (G6)");
    keegan.blood = 5;
    state.seats[1]!.permanents.push(entry("loc1", "Art Museum", { tags: ["location"] }));
    state.seats[0]!.hand.push({ id: "rw1", name: "Rewilding" });
    return { state, engine: new VtesEngine(state, testRegistry), keegan };
  }

  function resolveRewilding(engine: VtesEngine, state: GameState, cardId = "rw1", targetId = "loc1"): Seen[] {
    return drive(engine, state, [["Alice", `play:Rewilding:basic:V1:${targetId}:${cardId}`]], () =>
      engine.decision()?.options.some((o) => o.id.startsWith("choice:Keegan")) ?? false,
    );
  }

  it("printed: unlocks after performing a successful action requiring a Gangrel", () => {
    const { state, engine, keegan } = keeganBoard();
    expect(keegan.locked).toBe(false);
    resolveRewilding(engine, state);
    expect(state.eventLog.some((e) => e.type === "ActionResolved" && e.success)).toBe(true);
    const offer = engine.decision()?.options.find((o) => o.id.startsWith("choice:Keegan"));
    expect(offer).toBeDefined();
    expect(keegan.locked).toBe(true);
    runTrace(engine, [["Alice", offer!.id]]);
    expect(keegan.locked).toBe(false);
  });

  it("printed: a plain bleed (no Gangrel requirement) does not unlock Keegan", () => {
    const state = threeSeatGame();
    const keegan = giveCrypt(find(state, "V1"), "Keegan (G6)");
    keegan.blood = 5;
    const engine = new VtesEngine(state, testRegistry);
    const seen = drive(engine, state, [["Alice", "bleed:V1"]], () =>
      engine.decision() === null || engine.decision()?.options.some((o) => o.id.startsWith("choice:Keegan")) === true,
    );
    expect(seen.flatMap((s) => s.ids).some((i) => i.startsWith("choice:Keegan"))).toBe(false);
  });

  it("printed: another vampire's Gangrel action does not unlock Keegan", () => {
    const state = threeSeatGame();
    giveCrypt(find(state, "V1"), "Keegan (G6)");
    const v2 = makeMinion("V2", "Alice", { capacity: 5, blood: 4, clan: "Gangrel", disciplines: { ani: "superior", pro: "superior" } });
    state.seats[0]!.minions.push(v2);
    state.seats[1]!.permanents.push(entry("loc1", "Art Museum", { tags: ["location"] }));
    state.seats[0]!.hand.push({ id: "rw1", name: "Rewilding" });
    const engine = new VtesEngine(state, testRegistry);
    const seen = drive(engine, state, [["Alice", "play:Rewilding:basic:V2:loc1:rw1"]], () =>
      engine.decision()?.options.some((o) => o.id.startsWith("choice:Keegan")) === true,
    );
    expect(seen.flatMap((s) => s.ids).some((i) => i.startsWith("choice:Keegan"))).toBe(false);
    expect(state.eventLog.some((e) => e.type === "ActionResolved" && e.success)).toBe(true);
  });

  it("printed: once each turn — declining keeps it for a later Gangrel action, using it spends it", () => {
    const state = threeSeatGame();
    const keegan = giveCrypt(find(state, "V1"), "Keegan (G6)");
    keegan.blood = 6;
    state.seats[0]!.uncontrolled.push({
      card: makeMinion("U", "Alice", { clan: "Gangrel", capacity: 5, blood: 0 }),
      counters: 0,
    });
    state.seats[1]!.permanents.push(entry("loc1", "Art Museum", { tags: ["location"] }));
    state.seats[0]!.hand.push(
      { id: "rw1", name: "Rewilding" },
      { id: "th1", name: "Thing" },
      { id: "gp1", name: "Gift of Proteus" },
    );
    const engine = new VtesEngine(state, testRegistry);

    // First qualifying action (Rewilding): decline the unlock.
    engine.choose(options(engine).find((o) => o.id.startsWith("play:Rewilding"))!.id);
    expect(walkTo(engine, "choice:Keegan", 100)).toBe(true);
    expect(options(engine).some((o) => o.id === "pass")).toBe(true);
    engine.choose("pass");
    expect(keegan.locked).toBe(true);

    // External unlock so he can act again; p.20 forbids repeating the same
    // named action card, so the next action uses Thing.
    keegan.locked = false;
    const thing = options(engine).find((o) => o.id.startsWith("play:Thing") && o.id.includes(":U"));
    expect(thing).toBeDefined();
    engine.choose(thing!.id);
    expect(walkTo(engine, "choice:Keegan", 100)).toBe(true);
    const take = options(engine).find((o) => o.id.startsWith("choice:Keegan"))!;
    engine.choose(take.id);
    expect(keegan.locked).toBe(false);

    // Third qualifying action this turn (Gift of Proteus): spent, no offer.
    const gp = options(engine).find((o) => o.id.startsWith("play:Gift of Proteus"));
    expect(gp).toBeDefined();
    const beforeResolved = state.eventLog.filter((e) => e.type === "ActionResolved").length;
    engine.choose(gp!.id);
    let spentOffer = false;
    for (let i = 0; i < 140; i++) {
      const dp = engine.decision();
      if (!dp) break;
      if (dp.options.some((o) => o.id.startsWith("choice:Keegan"))) spentOffer = true;
      if (
        state.eventLog.filter((e) => e.type === "ActionResolved").length > beforeResolved &&
        dp.window === "turn.minion"
      ) break;
      const pick =
        dp.options.find((o) => o.id === "pass") ??
        dp.options.find((o) => o.id === "end") ??
        dp.options[0]!;
      engine.choose(pick.id);
    }
    expect(state.eventLog.filter((e) => e.type === "ActionResolved").length).toBeGreaterThan(beforeResolved);
    expect(spentOffer).toBe(false);
  });

  it("printed: a BLOCKED Gangrel action (unsuccessful) does not unlock Keegan", () => {
    const { state, engine, keegan } = keeganBoard();
    find(state, "W").attached.push(entry("bike", "Sport Bike", { statics: { intercept: 1 }, tags: ["equipment"] }));
    runTrace(engine, [["Alice", "play:Rewilding:basic:V1:loc1:rw1"]]);
    expect(walkTo(engine, "block:W", 60)).toBe(true);
    engine.choose("block:W");
    for (let i = 0; i < 120; i++) {
      const dp = engine.decision();
      if (!dp) break;
      if (state.eventLog.some((e) => e.type === "ActionResolved")) break;
      const pick =
        dp.options.find((o) => o.id === "pass") ??
        dp.options.find((o) => o.id === "strike:hand") ??
        dp.options.find((o) => o.id === "press:end") ??
        dp.options[0]!;
      engine.choose(pick.id);
    }
    expect(state.eventLog.some((e) => e.type === "ActionResolved" && !e.success)).toBe(true);
    const seen = options(engine);
    expect(seen.some((o) => o.id.startsWith("choice:Keegan"))).toBe(false);
    expect(keegan.locked).toBe(true);
  });

  it("ANK 20220218: an unblocked Gangrel action that fizzles still lets Keegan unlock", () => {
    const { state, engine, keegan } = keeganBoard();
    runTrace(engine, [["Alice", "play:Rewilding:basic:V1:loc1:rw1"]]);
    // The target location is gone before resolution: the action fizzles.
    state.seats[1]!.permanents = [];
    const found = walkTo(engine, "choice:Keegan", 80);
    expect(found).toBe(true);
    expect(state.eventLog.some((e) => e.type === "ActionResolved" && e.success)).toBe(true);
    const take = engine.decision()!.options.find((o) => o.id.startsWith("choice:Keegan"))!;
    engine.choose(take.id);
    expect(keegan.locked).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// 4.106 Ragnar Nordstrom (201660)
// ---------------------------------------------------------------------------

describe("Ragnar Nordstrom (4.106)", () => {
  it("printed: Protean cards cost Ragnar 1 less blood; only blood, only Ragnar", () => {
    const state = threeSeatGame();
    const r = giveCrypt(find(state, "V1"), "Ragnar Nordstrom (G6)");
    const other = find(state, "W");
    expect(playCostFor(state, priced({ bloodCost: 2, requires: ["pro"] }), r, null, null))
      .toEqual({ blood: 1, pool: 0 });
    expect(playCostFor(state, priced({ bloodCost: 2, poolCost: 2, requires: ["pro"] }), r, null, null))
      .toEqual({ blood: 1, pool: 2 });
    expect(playCostFor(state, priced({ bloodCost: 0, poolCost: 2, requires: ["pro"] }), r, null, null))
      .toEqual({ blood: 0, pool: 2 });
    expect(playCostFor(state, priced({ bloodCost: 2, requires: ["dom"] }), r, null, null))
      .toEqual({ blood: 2, pool: 0 });
    expect(playCostFor(state, priced({ bloodCost: 2, requires: ["pro"] }), other, null, null))
      .toEqual({ blood: 2, pool: 0 });
  });

  it("printed: an actual Protean card (Earth Control) is discounted at payment, control pays 1", () => {
    const playEarthControl = (ragnar: boolean) => {
      const state = threeSeatGame();
      const v1 = find(state, "V1");
      if (ragnar) giveCrypt(v1, "Ragnar Nordstrom (G6)");
      else v1.disciplines = { pro: "superior" };
      v1.blood = 3;
      state.seats[0]!.hand.push({ id: "ec", name: "Earth Control" });
      const engine = new VtesEngine(state, testRegistry);
      drive(engine, state, [
        ["Alice", "bleed:V1"],
        ["Bob", "block:M"],
        ["Alice", "play:Earth Control:basic"],
      ]);
      return v1.blood;
    };
    expect(playEarthControl(true)).toBe(3);
    expect(playEarthControl(false)).toBe(2);
  });

  function duelDamage(setUp: (s: GameState) => void): number {
    const state = threeSeatGame();
    const v1 = find(state, "V1");
    giveCrypt(v1, "Ragnar Nordstrom (G6)");
    Object.assign(v1, { blood: 6, disciplines: { ...v1.disciplines, cel: "basic", tha: "basic" } });
    const w = find(state, "W");
    Object.assign(w, { blood: 8, capacity: 8 });
    setUp(state);
    state.seats[0]!.hand.push({ id: "rush9", name: "Hunter's Mark" });
    const engine = new VtesEngine(state, testRegistry);
    if (!walkTo(engine, "play:Hunter's Mark")) throw new Error("no rush");
    const rush = optionIds(engine).find(
      (o) => o.startsWith("play:Hunter's Mark") && o.includes(":W:"),
    );
    if (!rush) throw new Error("no rush at W");
    runTrace(engine, [["Alice", rush]]);
    for (let i = 0; i < 60; i++) {
      const dp = engine.decision();
      if (!dp) break;
      if (state.eventLog.some((e) => e.type === "CombatEnded")) break;
      const pick =
        dp.options.find((o) => o.id === "strike:hand") ??
        dp.options.find((o) => o.id === "press:end") ??
        dp.options.find((o) => o.id === "pass") ??
        dp.options[0]!;
      engine.choose(pick.id);
    }
    const hit = state.eventLog.find(
      (e) => e.type === "DamageInflicted" && e.minion === "W" && e.source === "V1",
    );
    return hit && hit.type === "DamageInflicted" ? hit.amount : 0;
  }

  it("printed: +1 strength in combat with an ALLY or YOUNGER vampire, not with an equal/older vampire", () => {
    const vsAlly = duelDamage((s) => {
      const w = find(s, "W");
      w.kind = "ally";
      w.blood = 8;
      w.capacity = 10;
    });
    const vsYounger = duelDamage((s) => {
      find(s, "W").capacity = 4;
    });
    const vsEqual = duelDamage((s) => {
      find(s, "W").capacity = 8;
    });
    const vsOlder = duelDamage((s) => {
      find(s, "W").capacity = 10;
    });
    expect(vsYounger).toBe(vsEqual + 1);
    expect(vsAlly).toBe(vsEqual + 1);
    expect(vsOlder).toBe(vsEqual);
  });
});

// ---------------------------------------------------------------------------
// 4.108 Sergio Bueno (201662) + group ruling G00107 [LSJ 20011022]
// ---------------------------------------------------------------------------

describe("Sergio Bueno (4.108)", () => {
  function sergioBoard(): { state: GameState; engine: VtesEngine; sergio: MinionState } {
    const state = threeSeatGame();
    const sergio = giveCrypt(find(state, "V1"), "Sergio Bueno (G6)");
    sergio.blood = 4;
    return { state, engine: new VtesEngine(state, testRegistry), sergio };
  }
  /** Announce a built-in bleed and walk to the blocker's block decision. */
  function toBlockDecision(engine: VtesEngine, bleedId = "bleed:V1") {
    engine.choose(bleedId);
    for (let i = 0; i < 60; i++) {
      const dp = engine.decision();
      if (!dp) throw new Error("no decision at block step");
      if (dp.seat === "Bob" && dp.options.some((o) => o.id.startsWith("block:"))) return dp;
      const pick = dp.options.find((o) => o.id === "pass") ?? dp.options[0]!;
      engine.choose(pick.id);
    }
    throw new Error("never reached Bob's block decision");
  }

  it("printed: a blocker with your corruption counters pays 1 blood to attempt to block Sergio; control pays 0", () => {
    const { state, engine } = sergioBoard();
    find(state, "W").corruption = { Alice: 1 };
    find(state, "M").corruption = { Bob: 1 };
    const dp = toBlockDecision(engine);
    expect(dp.options.find((o) => o.id === "block:W")).toMatchObject({ toll: 1 });
    expect(dp.options.find((o) => o.id === "block:M")).toMatchObject({ toll: 0 });
    // No corruption at all: no toll.
    const clean = sergioBoard();
    expect(toBlockDecision(clean.engine).options.find((o) => o.id === "block:W")).toMatchObject({ toll: 0 });
    // A different acting vampire is unaffected even by Alice's counters.
    const other = sergioBoard();
    other.state.seats[0]!.minions.push(
      makeMinion("V2", "Alice", { capacity: 6, blood: 4, disciplines: { ani: "superior", pro: "superior" } }),
    );
    giveCrypt(find(other.state, "V2"), "Kuyén (G6)");
    find(other.state, "V1").locked = true;
    find(other.state, "W").corruption = { Alice: 1 };
    const otherEngine = new VtesEngine(other.state, testRegistry);
    expect(toBlockDecision(otherEngine, "bleed:V2").options.find((o) => o.id === "block:W"))
      .toMatchObject({ toll: 0 });
  });

  it("printed: declaring the block burns exactly 1 blood from the corrupted vampire", () => {
    const { state, engine } = sergioBoard();
    find(state, "W").corruption = { Alice: 1 };
    find(state, "W").blood = 3;
    toBlockDecision(engine);
    engine.choose("block:W");
    expect(state.eventLog.some((e) => e.type === "BloodBurned" && e.minion === "W" && e.amount === 1)).toBe(true);
    expect(find(state, "W").blood).toBe(2);
  });

  it("printed: an ally with your corruption pays 1 LIFE (blood-or-life) and an uncorrupted ally pays nothing", () => {
    const declare = (corrupt: boolean) => {
      const { state, engine } = sergioBoard();
      state.seats[1]!.minions.push(
        makeAlly("ally1", "Bob", 2, { corruption: corrupt ? { Alice: 1 } : {} }),
      );
      const dp = toBlockDecision(engine);
      const opt = dp.options.find((o) => o.id === "block:ally1");
      expect(opt).toMatchObject({ toll: corrupt ? 1 : 0 });
      return { state, engine, opt: opt! };
    };
    const paid = declare(true);
    paid.engine.choose(paid.opt.id);
    expect(find(paid.state, "ally1").blood).toBe(1);
    const free = declare(false);
    free.engine.choose(free.opt.id);
    expect(find(free.state, "ally1").blood).toBe(2);
  });

  it("printed: a corrupted minion with 0 blood cannot attempt to block at all", () => {
    const { state, engine } = sergioBoard();
    find(state, "W").corruption = { Alice: 1 };
    find(state, "W").blood = 0;
    const dp = toBlockDecision(engine);
    expect(dp.options.some((o) => o.id === "block:W")).toBe(false);
    expect(dp.options.some((o) => o.id === "block:M")).toBe(true);
  });

  it("LSJ 20011022: Sergio's passive block toll remains active while he is in torpor", () => {
    const { state, sergio } = sergioBoard();
    const blocker = find(state, "W");
    blocker.corruption = { Alice: 1 };
    const af = { blockCosts: [] } as unknown as ActionFrame;
    expect(blockTollFor(af, blocker, sergio)).toBe(1);
    sergio.inTorpor = true;
    expect(blockTollFor(af, blocker, sergio)).toBe(1);
    delete blocker.corruption;
    expect(blockTollFor(af, blocker, sergio)).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// 4.160 Dafina Hanganu (201729)
// ---------------------------------------------------------------------------

describe("Dafina Hanganu (4.160)", () => {
  function dafinaBoard(): { state: GameState; engine: VtesEngine; dafina: MinionState } {
    const state = threeSeatGame();
    const dafina = giveCrypt(find(state, "V1"), "Dafina Hanganu (G6)");
    dafina.blood = 4;
    state.seats[1]!.minions.push(makeAlly("Bally", "Bob", 2));
    return { state, engine: new VtesEngine(state, testRegistry), dafina };
  }

  it("printed: enters combat with a ready minion (ally included) as a directed action; own self and torpid are not offered", () => {
    const { state, engine } = dafinaBoard();
    const actIds = optionIds(engine).filter((id) => id.startsWith("act:Dafina Hanganu"));
    expect(actIds.some((id) => id.endsWith(":W"))).toBe(true);
    expect(actIds.some((id) => id.endsWith(":M"))).toBe(true);
    expect(actIds.some((id) => id.endsWith(":N"))).toBe(true);
    expect(actIds.some((id) => id.endsWith(":Bally"))).toBe(true);
    expect(actIds.some((id) => id.endsWith(":V1"))).toBe(false);
    const torpid = dafinaBoard();
    find(torpid.state, "W").inTorpor = true;
    expect(optionIds(torpid.engine).filter((id) => id.startsWith("act:Dafina Hanganu")).some((id) => id.endsWith(":W"))).toBe(false);
    void state;
  });

  it("printed: targeting Bob's minion is directed at Bob (only Bob may block) and starts the combat", () => {
    const { state, engine } = dafinaBoard();
    const rush = optionIds(engine).find((id) => id.startsWith("act:Dafina Hanganu") && id.endsWith(":W"))!;
    expect(rush).toBeDefined();
    engine.choose(rush);
    let sawBob = false;
    let sawCarol = false;
    let sawBlock = false;
    for (let i = 0; i < 60; i++) {
      const dp = engine.decision();
      if (!dp) break;
      if (dp.seat === "Bob" && dp.options.some((o) => o.id.startsWith("block:"))) { sawBob = true; sawBlock = true; }
      if (dp.seat === "Carol" && dp.options.some((o) => o.id.startsWith("block:"))) sawCarol = true;
      if (state.frames.some((f) => f.kind === "combat")) break;
      const pick =
        dp.options.find((o) => o.id === "block:W") ??
        dp.options.find((o) => o.id === "pass") ??
        dp.options.find((o) => o.id === "end") ??
        dp.options[0]!;
      engine.choose(pick.id);
    }
    expect(sawBob).toBe(true);
    expect(sawBlock).toBe(true);
    expect(sawCarol).toBe(false);
    expect(state.eventLog.some((e) => e.type === "BlockDeclared")).toBe(true);
    expect(state.eventLog.some((e) => e.type === "CombatBegan")).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// 4.161 Egidia Arrú (201730)
// ---------------------------------------------------------------------------

describe("Egidia Arrú (4.161)", () => {
  function egidiaDuelDamage(egidia: boolean): number {
    const state = threeSeatGame();
    const v1 = find(state, "V1");
    if (egidia) giveCrypt(v1, "Egidia Arrú (G6)");
    Object.assign(v1, { blood: 6, disciplines: { ...v1.disciplines, cel: "basic", tha: "basic" } });
    const w = find(state, "W");
    Object.assign(w, { blood: 8, capacity: 8 });
    state.seats[0]!.hand.push({ id: "rush9", name: "Hunter's Mark" });
    const engine = new VtesEngine(state, testRegistry);
    if (!walkTo(engine, "play:Hunter's Mark")) throw new Error("no rush");
    const rush = optionIds(engine).find((o) => o.startsWith("play:Hunter's Mark") && o.includes(":W:"))!;
    runTrace(engine, [["Alice", rush]]);
    for (let i = 0; i < 60; i++) {
      const dp = engine.decision();
      if (!dp) break;
      if (state.eventLog.some((e) => e.type === "CombatEnded")) break;
      const pick =
        dp.options.find((o) => o.id === "strike:hand") ??
        dp.options.find((o) => o.id === "press:end") ??
        dp.options.find((o) => o.id === "pass") ??
        dp.options[0]!;
      engine.choose(pick.id);
    }
    const hit = state.eventLog.find(
      (e) => e.type === "DamageInflicted" && e.minion === "W" && e.source === "V1",
    );
    return hit && hit.type === "DamageInflicted" ? hit.amount : 0;
  }

  it("printed: +1 strength reaches hand-strike damage", () => {
    expect(egidiaDuelDamage(true)).toBe(egidiaDuelDamage(false) + 1);
  });

  it("printed: when a minion in combat with Egidia leaves the ready region, their controller burns 1 pool; a survivor burns none", () => {
    for (const survives of [false, true]) {
      const state = threeSeatGame();
      giveCrypt(seatOf(state, "Bob").minions[0]!, "Egidia Arrú (G6)");
      find(state, "V1").blood = survives ? 4 : 1;
      state.seats[1]!.hand = [];
      const engine = new VtesEngine(state, testRegistry);
      runTrace(engine, [["Alice", "bleed:V1"]]);
      expect(walkTo(engine, "block:W")).toBe(true);
      runTrace(engine, [["Bob", "block:W"]]);
      for (let i = 0; i < 80 && state.frames.some((f) => f.kind === "action" || f.kind === "combat"); i++) {
        const dp = engine.decision();
        if (!dp) break;
        const pick =
          dp.options.find((o) => o.id === "pass") ??
          dp.options.find((o) => o.id === "strike:hand") ??
          dp.options.find((o) => o.id === "press:end") ??
          dp.options[0]!;
        engine.choose(pick.id);
      }
      expect(find(state, "V1").inTorpor).toBe(!survives);
      const drained = state.eventLog.some((e) => e.type === "PoolBurned" && e.seat === "Alice" && e.amount === 1);
      expect(drained, `survives=${survives}`).toBe(!survives);
      expect(seatOf(state, "Bob").pool).toBe(10);
    }
  });

  it("printed: an opposing ALLY burned in combat with Egidia drains its controller 1 pool; Egidia leaving drains nobody", () => {
    const allyBurn = threeSeatGame();
    giveCrypt(find(allyBurn, "V1"), "Egidia Arrú (G6)");
    const a = makeAlly("ally1", "Bob", 1);
    allyBurn.seats[1]!.minions.push(a);
    const engine = new VtesEngine(allyBurn, testRegistry);
    expect(walkTo(engine, "bleed:V1")).toBe(true);
    runTrace(engine, [["Alice", "bleed:V1"]]);
    expect(walkTo(engine, "block:ally1")).toBe(true);
    runTrace(engine, [["Bob", "block:ally1"]]);
    for (let i = 0; i < 80 && allyBurn.frames.some((f) => f.kind === "action" || f.kind === "combat"); i++) {
      const dp = engine.decision();
      if (!dp) break;
      const pick =
        dp.options.find((o) => o.id === "pass") ??
        dp.options.find((o) => o.id === "strike:hand") ??
        dp.options.find((o) => o.id === "press:end") ??
        dp.options[0]!;
      engine.choose(pick.id);
    }
    expect(seatOf(allyBurn, "Bob").pool).toBe(9);
    expect(allyBurn.seats[1]!.minions.some((m) => m.id === "ally1")).toBe(false);

    const egidiaLeaves = threeSeatGame();
    const eg = giveCrypt(find(egidiaLeaves, "V1"), "Egidia Arrú (G6)");
    eg.blood = 1;
    find(egidiaLeaves, "W").blood = 5;
    find(egidiaLeaves, "W").strength = 3;
    const engine2 = new VtesEngine(egidiaLeaves, testRegistry);
    runTrace(engine2, [["Alice", "bleed:V1"]]);
    expect(walkTo(engine2, "block:W")).toBe(true);
    runTrace(engine2, [["Bob", "block:W"]]);
    for (let i = 0; i < 80 && egidiaLeaves.frames.some((f) => f.kind === "action" || f.kind === "combat"); i++) {
      const dp = engine2.decision();
      if (!dp) break;
      const pick =
        dp.options.find((o) => o.id === "pass") ??
        dp.options.find((o) => o.id === "strike:hand") ??
        dp.options.find((o) => o.id === "press:end") ??
        dp.options[0]!;
      engine2.choose(pick.id);
    }
    expect(eg.inTorpor).toBe(true);
    expect(egidiaLeaves.eventLog.some((e) => e.type === "PoolBurned" && e.seat === "Alice")).toBe(false);
    expect(egidiaLeaves.eventLog.some((e) => e.type === "PoolBurned" && e.seat === "Bob")).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// 4.162 Hel-Blá (201731) + group ruling G00110
// ---------------------------------------------------------------------------

describe("Hel-Blá (4.162)", () => {
  function helBoard(ash: Array<{ id: string; name: string }> = [], bobAsh: Array<{ id: string; name: string }> = []) {
    const state = threeSeatGame();
    const hel = giveCrypt(find(state, "V1"), "Hel-Blá (G6)");
    hel.blood = 4;
    state.seats[0]!.ashHeap = ash;
    state.seats[1]!.ashHeap = bobAsh;
    const engine = new VtesEngine(state, testRegistry);
    return { state, engine, hel };
  }
  function findReviveOption(engine: VtesEngine, allyId: string): string | undefined {
    return optionIds(engine).find((id) => id.startsWith("act:Hel-Blá (G6)") && id.includes(`ally:${allyId}`));
  }

  it("printed: offers Hecata-qualified or Oblivion-qualified allies from YOUR ash heap only, never unqualified ones", () => {
    const { state, engine } = helBoard(
      [
        { id: "scream", name: "Screamer" }, // Hecata clan only
        { id: "spec", name: "Spectral Servitor" }, // Oblivion discipline only
        { id: "bone", name: "Bone Shambler" }, // both
        { id: "frk", name: "Freakish Conglomeration" }, // Oblivion + Thaumaturgy
        { id: "vag", name: "Vagabond Mystic" }, // neither
        { id: "shroud", name: "Shroud of Decay" }, // non-ally
      ],
      [{ id: "bobBone", name: "Bone Shambler" }],
    );
    void state;
    expect(walkTo(engine, "act:Hel-Blá (G6)")).toBe(true);
    const ids = optionIds(engine);
    expect(ids.some((id) => id.includes("ally:scream"))).toBe(true);
    expect(ids.some((id) => id.includes("ally:spec"))).toBe(true);
    expect(ids.some((id) => id.includes("ally:bone"))).toBe(true);
    expect(ids.some((id) => id.includes("ally:frk"))).toBe(true);
    expect(ids.some((id) => id.includes("ally:vag"))).toBe(false);
    expect(ids.some((id) => id.includes("ally:shroud"))).toBe(false);
    expect(ids.some((id) => id.includes("ally:bobBone"))).toBe(false);
  });

  it("printed: +1 stealth undirected action, costs 1 blood at resolution, returns the ally LOCKED at its starting life", () => {
    const { state, engine, hel } = helBoard([{ id: "frk", name: "Freakish Conglomeration" }]);
    expect(walkTo(engine, "act:Hel-Blá (G6)")).toBe(true);
    const opt = findReviveOption(engine, "frk");
    expect(opt).toBeDefined();
    engine.choose(opt!);
    const af = state.frames.find((f) => f.kind === "action");
    if (af?.kind === "action") expect(currentStealth(state, af.actionId)).toBe(1);
    expect(hel.blood).toBe(4);
    drive(engine, state, [], () => state.eventLog.some((e) => e.type === "ActionResolved"));
    const revived = find(state, "frk");
    expect(revived.kind).toBe("ally");
    expect(revived.locked).toBe(true);
    expect(revived.blood).toBe(3);
    expect(revived.capacity).toBe(3);
    expect(revived.cannotActThisTurn).toBe(false);
    expect(hel.blood).toBe(3);
    expect(state.seats[0]!.ashHeap?.some((c) => c.id === "frk") ?? false).toBe(false);
  });

  it("Rotting Behemoth with nothing else in the ash heap burns itself on entry, and the lock does not crash (gen-13 self-play)", () => {
    const { state, engine } = helBoard([{ id: "rb", name: "Rotting Behemoth" }]);
    expect(walkTo(engine, "act:Hel-Blá (G6)")).toBe(true);
    const opt = findReviveOption(engine, "rb");
    expect(opt).toBeDefined();
    engine.choose(opt!);
    expect(() => drive(engine, state, [], () => state.eventLog.some((e) => e.type === "ActionResolved"))).not.toThrow();
    expect(state.seats.flatMap((x) => x.minions).some((m) => m.id === "rb")).toBe(false);
    expect(state.seats[0]!.ashHeap?.some((c) => c.id === "rb") ?? false).toBe(true);
  });

  it("printed: with 0 blood the action is not offered; when blocked it spends nothing and leaves the ally in the ash heap", () => {
    const poor = helBoard([{ id: "bone", name: "Bone Shambler" }]);
    poor.hel.blood = 0;
    expect(optionIds(poor.engine).some((id) => id.startsWith("act:Hel-Blá (G6)"))).toBe(false);

    const blocked = helBoard([{ id: "bone", name: "Bone Shambler" }]);
    find(blocked.state, "W").strength = 0; // the block itself, not combat damage, is what we measure
    find(blocked.state, "W").attached.push(entry("bike", "Sport Bike", { statics: { intercept: 1 }, tags: ["equipment"] }));
    expect(walkTo(blocked.engine, "act:Hel-Blá (G6)")).toBe(true);
    const opt = findReviveOption(blocked.engine, "bone")!;
    blocked.engine.choose(opt);
    expect(walkTo(blocked.engine, "block:W")).toBe(true);
    blocked.engine.choose("block:W");
    drive(blocked.engine, blocked.state, [], () =>
      blocked.state.eventLog.some((e) => e.type === "ActionResolved"),
    );
    expect(blocked.state.eventLog.some((e) => e.type === "ActionResolved" && !e.success)).toBe(true);
    expect(blocked.hel.blood).toBe(4);
    expect(blocked.state.seats[0]!.minions.some((m) => m.id === "bone")).toBe(false);
    expect(blocked.state.seats[0]!.ashHeap?.some((c) => c.id === "bone")).toBe(true);
  });

  it("RBK recruit-ally: a revived ally that requires a Discipline comes back at the INFERIOR version", () => {
    // Freakish Conglomeration: basic life 3, superior life 4.
    const { state, engine } = helBoard([{ id: "frk", name: "Freakish Conglomeration" }]);
    expect(walkTo(engine, "act:Hel-Blá (G6)")).toBe(true);
    engine.choose(findReviveOption(engine, "frk")!);
    drive(engine, state, [], () => state.eventLog.some((e) => e.type === "ActionResolved"));
    expect(find(state, "frk").blood).toBe(3);
  });
  // RBK equip: not applicable — Hel-Blá moves an ally only, never an equipment card.
  // RBK employ-retainer: not applicable — Hel-Blá moves an ally only, never a retainer.

  it("LSJ 20100204: requirements do not apply — an ally requiring Thaumaturgy Hel-Blá lacks still returns", () => {
    const hel = giveCrypt(find(threeSeatGame(), "V1"), "Hel-Blá (G6)");
    expect(hel.disciplines["tha"]).toBeUndefined();
    const { state, engine } = helBoard([{ id: "frk", name: "Freakish Conglomeration" }]);
    expect((handlers["Freakish Conglomeration"]?.requiresDisciplines?.(null) ?? [])).toContain("tha");
    expect(walkTo(engine, "act:Hel-Blá (G6)")).toBe(true);
    engine.choose(findReviveOption(engine, "frk")!);
    drive(engine, state, [], () => state.eventLog.some((e) => e.type === "ActionResolved"));
    expect(state.eventLog.some((e) => e.type === "ActionResolved" && e.success)).toBe(true);
    expect(state.seats[0]!.minions.some((m) => m.id === "frk")).toBe(true);
  });
  // LSJ 20040518-2: not applicable separately — same G00110 "requirements do not apply" rule asserted by LSJ 20100204 above.
  // (The X-cost sentence of that group ruling is not applicable: Hel-Blá pays a fixed 1 blood and moves an existing ally.)

  it("LSJ 20100302-1: a revived ally can act this turn (not marked recruited, only locked by the card's own text)", () => {
    const { state, engine } = helBoard([{ id: "scream", name: "Screamer" }]);
    expect(walkTo(engine, "act:Hel-Blá (G6)")).toBe(true);
    engine.choose(findReviveOption(engine, "scream")!);
    drive(engine, state, [], () => state.eventLog.some((e) => e.type === "ActionResolved"));
    const revived = find(state, "scream");
    expect(revived.locked).toBe(true);
    expect(revived.cannotActThisTurn).toBe(false);
    // A normally recruited ally carries the p.22 flag; only the moved ally is exempt.
    expect(makeAlly("normal", "Alice", 1, { cannotActThisTurn: true }).cannotActThisTurn).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// 4.163 Roger de Camden (201732)
// ---------------------------------------------------------------------------

describe("Roger de Camden (4.163)", () => {
  function rogerBoard(): { state: GameState; engine: VtesEngine; roger: MinionState } {
    const state = threeSeatGame();
    const roger = giveCrypt(find(state, "V1"), "Roger de Camden (G6)");
    roger.blood = 4;
    return { state, engine: new VtesEngine(state, testRegistry), roger };
  }

  it("printed: cards requiring Hecata AND/OR Oblivion cost Roger 1 less blood, once, blood only, for Roger only", () => {
    const state = threeSeatGame();
    const r = giveCrypt(find(state, "V1"), "Roger de Camden (G6)");
    const other = find(state, "W");
    expect(playCostFor(state, priced({ bloodCost: 2, requires: ["obl"] }), r, null, null)).toEqual({ blood: 1, pool: 0 });
    expect(playCostFor(state, priced({ bloodCost: 2, requiresClans: ["Hecata"] }), r, null, null)).toEqual({ blood: 1, pool: 0 });
    expect(playCostFor(state, priced({ bloodCost: 2, requires: ["obl"], requiresClans: ["Hecata"] }), r, null, null))
      .toEqual({ blood: 1, pool: 0 });
    expect(playCostFor(state, priced({ bloodCost: 2, requires: ["dom"] }), r, null, null)).toEqual({ blood: 2, pool: 0 });
    expect(playCostFor(state, priced({ bloodCost: 2, requires: ["obl"] }), other, null, null)).toEqual({ blood: 2, pool: 0 });
    expect(playCostFor(state, priced({ bloodCost: 0, poolCost: 2, requires: ["obl"] }), r, null, null))
      .toEqual({ blood: 0, pool: 2 });
  });

  it("printed: real Hecata-only and Oblivion cards are discounted for Roger and cost another vampire full price", () => {
    const state = threeSeatGame();
    const roger = giveCrypt(find(state, "V1"), "Roger de Camden (G6)");
    roger.blood = 4;
    state.seats[0]!.minions.push(
      makeMinion("V2", "Alice", { capacity: 8, blood: 4, clan: "Hecata", disciplines: { obl: "superior" } }),
    );
    state.seats[0]!.hand = [
      { id: "bone", name: "Bone Shambler" },
      { id: "agg", name: "Aggressive Corpse" },
      { id: "spec", name: "Spectral Servitor" },
    ];
    const engine = new VtesEngine(state, testRegistry);
    const opts = options(engine).filter(
      (o): o is Extract<typeof o, { kind: "playCard" }> => o.kind === "playCard",
    );
    const boneRoger = opts.find((o) => o.name === "Bone Shambler" && o.minion === "V1");
    const boneOther = opts.find((o) => o.name === "Bone Shambler" && o.minion === "V2");
    const aggRoger = opts.find((o) => o.name === "Aggressive Corpse" && o.minion === "V1");
    const aggOther = opts.find((o) => o.name === "Aggressive Corpse" && o.minion === "V2");
    const specRoger = opts.find((o) => o.name === "Spectral Servitor" && o.minion === "V1");
    const specOther = opts.find((o) => o.name === "Spectral Servitor" && o.minion === "V2");
    expect(boneRoger?.cost).toMatchObject({ blood: 0, pool: 0 });
    expect(boneOther?.cost).toMatchObject({ blood: 1, pool: 0 });
    expect(aggRoger?.cost).toMatchObject({ blood: 1, pool: 0 });
    expect(aggOther?.cost).toMatchObject({ blood: 2, pool: 0 });
    expect(specRoger?.cost).toMatchObject({ blood: 0, pool: 0 });
    expect(specOther?.cost).toMatchObject({ blood: 1, pool: 0 });
    // Payment follows the enumeration price: the discounted Blood Shambler
    // is actually free for Roger.
    const resolvedBefore = state.eventLog.filter((e) => e.type === "ActionResolved").length;
    engine.choose(boneRoger!.id);
    for (let i = 0; i < 120; i++) {
      const dp = engine.decision();
      if (!dp) break;
      if (
        state.eventLog.filter((e) => e.type === "ActionResolved").length > resolvedBefore &&
        !state.frames.some((f) => f.kind === "action" || f.kind === "combat")
      ) break;
      const pick =
        dp.options.find((o) => o.id === "pass") ??
        dp.options.find((o) => o.id === "end") ??
        dp.options[0]!;
      engine.choose(pick.id);
    }
    expect(roger.blood).toBe(4);
    expect(seatOf(state, "Alice").minions.some((m) => m.name === "Bone Shambler" && m.controller === "Alice")).toBe(true);
  });

  function rogerCombat(setUp: (state: GameState) => void = () => {}): { state: GameState; engine: VtesEngine; roger: MinionState } {
    const state = threeSeatGame();
    const roger = giveCrypt(find(state, "V1"), "Roger de Camden (G6)");
    roger.blood = 4;
    state.seats[0]!.minions.push(
      makeMinion("V2", "Alice", { capacity: 6, blood: 4, disciplines: { dom: "basic" } }),
    );
    state.seats[0]!.hand.push(
      { id: "shroud", name: "Shroud of Decay" },
      { id: "shroud2", name: "Shadow Cloak" },
      { id: "cond", name: "Conditioning" },
      { id: "agg", name: "Aggressive Corpse" },
    );
    setUp(state);
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V2"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:W"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    return { state, engine, roger };
  }

  it("printed: once each turn, if Roger is ready during a combat involving a minion you control, he discards an Oblivion card to give that minion exactly 1 maneuver", () => {
    const { state, engine, roger } = rogerCombat();
    expect(engine.decision()?.window).toBe("combat.beforeRange");
    const offers = options(engine).filter((o) => o.id.startsWith("ability:Roger de Camden (G6)"));
    const shroudOffer = offers.find((o) => o.id.includes(":discardFor:maneuverToCombatant:V2:") && o.id.endsWith(":shroud"));
    expect(shroudOffer).toBeDefined();
    expect(offers.some((o) => o.id.endsWith(":shroud2"))).toBe(true);
    // Only an Oblivion-requiring card pays: Conditioning is dom; Aggressive Corpse is Hecata-only.
    expect(offers.some((o) => o.id.endsWith(":cond"))).toBe(false);
    expect(offers.some((o) => o.id.endsWith(":agg"))).toBe(false);
    // Recipient is the minion you control in the combat, not the opponent.
    expect(offers.every((o) => o.id.includes(":V2:"))).toBe(true);
    expect(offers.some((o) => o.id.includes(":W:"))).toBe(false);
    engine.choose(shroudOffer!.id);
    expect(seatOf(state, "Alice").hand.some((c) => c.id === "shroud")).toBe(false);
    expect(seatOf(state, "Alice").hand.some((c) => c.id === "cond")).toBe(true);
    expect(seatOf(state, "Alice").hand.some((c) => c.id === "agg")).toBe(true);
    const cf = state.frames.find((f) => f.kind === "combat");
    expect(cf?.kind).toBe("combat");
    if (cf?.kind === "combat") {
      const side = cf.acting === "V2" ? "acting" : "opposing";
      expect(cf.maneuverCredits[side]).toBe(1);
    }
    // Once each turn: a second offer is gone until the next turn begins.
    expect(options(engine).some((o) => o.id.startsWith("ability:Roger de Camden (G6)"))).toBe(false);
    engine.emit({ type: "TurnBegan", seat: "Alice", turnNumber: 2 });
    expect(options(engine).some((o) => o.id.startsWith("ability:Roger de Camden (G6)"))).toBe(true);
    expect(roger.inTorpor).toBe(false);
  });

  it("printed: the maneuver ability needs a READY Roger and a combat involving a minion you control", () => {
    const torpid = rogerCombat((s) => { find(s, "V1").inTorpor = true; });
    expect(options(torpid.engine).some((o) => o.id.startsWith("ability:Roger de Camden (G6)"))).toBe(false);

    const locked = rogerCombat((s) => { find(s, "V1").locked = true; });
    expect(options(locked.engine).some((o) => o.id.startsWith("ability:Roger de Camden (G6)"))).toBe(true);

    // A combat between Bob's and Carol's minions involves no minion Alice controls.
    const other = threeSeatGame();
    const roger = giveCrypt(find(other, "V1"), "Roger de Camden (G6)");
    roger.blood = 4;
    other.seats[0]!.hand.push({ id: "shroud", name: "Shroud of Decay" });
    const tf = other.frames[0]!;
    if (tf.kind === "turn") { tf.seat = "Bob"; tf.phase = "minion"; tf.unlockDone = true; }
    const engine = new VtesEngine(other, testRegistry);
    let sawCombat = false;
    let sawOffer = false;
    for (let i = 0; i < 120; i++) {
      const dp = engine.decision();
      if (!dp) break;
      if (dp.options.some((o) => o.id.startsWith("ability:Roger de Camden (G6)"))) sawOffer = true;
      if (other.frames.some((f) => f.kind === "combat")) {
        sawCombat = true;
        if (dp.window === "combat.beforeRange") break;
      }
      const pick =
        i === 0 && dp.options.some((o) => o.id === "bleed:W") ? dp.options.find((o) => o.id === "bleed:W")! :
        dp.options.find((o) => o.id === "block:N") ??
        dp.options.find((o) => o.id === "pass") ??
        dp.options.find((o) => o.id === "end") ??
        dp.options[0]!;
      engine.choose(pick.id);
    }
    expect(sawCombat).toBe(true);
    expect(sawOffer).toBe(false);
  });
});
