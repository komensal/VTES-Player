/**
 * Wave 260 — priority precon Toreador/Tremere crypt cards (group 6).
 * Official text and metadata: data/vtes-raw.json. rules:lookup prints no
 * entry for any of the twelve.
 */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine, currentIntercept } from "../../src/engine/index.ts";
import { buildHandlerRegistry } from "../../src/cards/effects/cards.ts";
import { importCryptCard } from "../../src/ui/cardinfo.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const handlers = buildHandlerRegistry();
const FLAVIO = "Flávio Gonçalves (G6)";
const DODGE = `ability:${FLAVIO}:V1:grantstrike`;

const v1 = (s: GameState) => s.seats[0]!.minions[0]!;
const w = (s: GameState) => s.seats[1]!.minions[0]!;

function give(minion: MinionState, cryptName: string): MinionState {
  const entry = handlers[cryptName]?.cryptEntry?.();
  if (!entry) throw new Error(`no crypt entry for ${cryptName}`);
  minion.attached.push({
    card: { id: minion.id, name: cryptName },
    controller: minion.controller,
    owner: minion.controller,
    locked: false,
    usedThisPhase: false,
    statics: entry.statics,
    tags: entry.tags,
  });
  return minion;
}

const ids = (engine: VtesEngine): string[] => engine.decision()?.options.map((o) => o.id) ?? [];

function passive(engine: VtesEngine): void {
  const dp = engine.decision()!;
  const pick = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "end") ??
    dp.options.find((o) => o.id === "strike:hand") ?? dp.options.find((o) => o.id === "press:end") ??
    dp.options[0]!;
  runTrace(engine, [[dp.seat, pick.id]]);
}

function walk(engine: VtesEngine, stop: () => boolean, what: string): void {
  for (let i = 0; i < 150; i++) {
    if (stop()) return;
    if (!engine.decision()) break;
    passive(engine);
  }
  throw new Error(`never reached ${what}`);
}

const combat = (s: GameState) => s.frames.find((f) => f.kind === "combat") as CombatFrame | undefined;

/** Alice's V1 acts, Bob's W blocks, stop at `seat`'s strike choice. */
function toStrike(engine: VtesEngine, action: string, seat: "Alice" | "Bob"): void {
  runTrace(engine, [["Alice", action]]);
  walk(engine, () => ids(engine).includes("block:W"), "the block");
  runTrace(engine, [["Bob", "block:W"]]);
  walk(engine, () => engine.decision()!.seat === seat && ids(engine).includes("strike:hand"), "a strike");
}

function fight(tweak: (s: GameState) => void = () => {}, holder = FLAVIO) {
  const state = threeSeatGame();
  for (const m of [v1(state), w(state)]) Object.assign(m, { blood: 6, capacity: 7 });
  give(v1(state), holder);
  tweak(state);
  return { state, engine: new VtesEngine(state, testRegistry) };
}

describe("priority precon crypt metadata (Toreador and Tremere, G6)", () => {
  const cards = [
    [201538, "Bret Stryker (G6)", "Toreador", 4, null, undefined, { cel: "superior", pre: "superior" }],
    [201540, "Catalina Vega (G6)", "Toreador", 8, "prince", "Buenos Aires",
      { for: "basic", aus: "superior", cel: "superior", pre: "superior" }],
    [201547, FLAVIO, "Toreador", 7, "prince", "São Paulo",
      { aus: "basic", for: "basic", cel: "superior", pre: "superior" }],
    [201552, "Kathy Glens (G6)", "Toreador", 5, null, undefined,
      { aus: "basic", cel: "basic", tha: "basic", pre: "superior" }],
    [201558, "Massimo Falconi (G6)", "Toreador", 4, null, undefined,
      { aus: "basic", cel: "basic", pre: "basic" }],
    [201560, "Min-seo (G6)", "Toreador", 3, null, undefined, { aus: "basic", cel: "basic" }],
    [201561, "Mkhokheli (G6)", "Toreador", 6, "prince", "Cape Town",
      { aus: "basic", cel: "basic", for: "basic", pre: "superior" }],
    [201564, "Nik Sikko (G6)", "Toreador", 3, null, undefined, { cel: "basic", pre: "basic" }],
    [201571, "Tamoszius (G6)", "Toreador", 5, null, undefined,
      { aus: "basic", cel: "superior", pre: "superior" }],
    [201535, "Ayelech (G6)", "Tremere", 7, "prince", "Addis Ababa",
      { aus: "superior", dom: "superior", tha: "superior" }],
    [201542, "Chrysanthemum (G6)", "Tremere", 5, "primogen", undefined,
      { dom: "basic", aus: "superior", tha: "superior" }],
    [201551, "Inês Tristão (G6)", "Tremere", 6, "prince", "Rio de Janeiro",
      { aus: "basic", dom: "basic", pre: "basic", tha: "superior" }],
  ] as const;
  const withAbility = new Set(["Bret Stryker (G6)", "Catalina Vega (G6)", FLAVIO]);

  it("imports the printed clan, capacity, sect, title and disciplines", () => {
    for (const [id, name, clan, capacity, title, titleCity, disciplines] of cards) {
      const card = importCryptCard(id);
      expect(card).toMatchObject({
        id, name, clan, capacity, sect: "camarilla", title, disciplines,
        hasUnimplementedAbility: false,
      });
      expect(card.titleCity, name).toBe(titleCity);
    }
  });

  it("invents no ability for the vampires that print only sect and title", () => {
    for (const [, name] of cards) {
      if (withAbility.has(name)) continue;
      expect(handlers[name]?.cryptEntry?.().statics, name).toEqual({});
      // And none of them is offered anything in combat.
      const t = fight(() => {}, name);
      toStrike(t.engine, "bleed:V1", "Alice");
      expect(ids(t.engine).filter((i) => i.startsWith("ability:")), name).toEqual([]);
    }
  });
});

describe("Catalina Vega (201540)", () => {
  function bleed(holder: string | null): number {
    const state = threeSeatGame();
    if (holder) give(v1(state), holder);
    const before = state.seats[1]!.pool;
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "bleed:V1"]]);
    walk(engine, () => state.eventLog.some((e) => e.type === "ActionResolved"), "resolution");
    return before - state.seats[1]!.pool;
  }

  it("printed text: +1 bleed", () => {
    expect(bleed(null)).toBe(1);
    expect(bleed("Catalina Vega (G6)")).toBe(2);
  });
});

describe("Bret Stryker (201538)", () => {
  function intercept(holder: string | null, title: MinionState["title"]): number {
    const state = threeSeatGame();
    if (holder) give(w(state), holder);
    v1(state).title = title;
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "bleed:V1"]]);
    walk(engine, () => ids(engine).includes("block:W"), "the block");
    const action = state.eventLog.find((e) => e.type === "ActionAnnounced");
    if (action?.type !== "ActionAnnounced") throw new Error("no action");
    return currentIntercept(state, action.actionId, "W");
  }

  it("printed text: -1 intercept against a titled vampire, none against an untitled one", () => {
    expect(intercept("Bret Stryker (G6)", "prince")).toBe(intercept(null, "prince") - 1);
    expect(intercept("Bret Stryker (G6)", "primogen")).toBe(intercept(null, "primogen") - 1);
    expect(intercept("Bret Stryker (G6)", null)).toBe(intercept(null, null));
  });
});

describe("Flávio Gonçalves (201547): once each combat, Flávio can strike: dodge", () => {
  it("is offered to Flávio alone, and the dodge stops the opposing hand strike", () => {
    const t = fight();
    toStrike(t.engine, "bleed:V1", "Alice");
    expect(ids(t.engine)).toContain(DODGE);
    expect(ids(t.engine)).not.toContain("strike:dodge");
    runTrace(t.engine, [["Alice", DODGE], ["Alice", "strike:dodge"]]);
    walk(t.engine, () => !combat(t.state), "the end of combat");
    expect(v1(t.state).blood).toBe(6);

    // Control: without the dodge the same hand strike costs him a blood.
    const plain = fight();
    toStrike(plain.engine, "bleed:V1", "Alice");
    walk(plain.engine, () => !combat(plain.state), "the end of combat");
    expect(v1(plain.state).blood).toBe(5);

    const foe = fight();
    toStrike(foe.engine, "bleed:V1", "Alice");
    runTrace(foe.engine, [["Alice", "strike:hand"]]);
    walk(foe.engine, () => foe.engine.decision()!.seat === "Bob" && ids(foe.engine).includes("strike:hand"), "Bob");
    expect(ids(foe.engine).filter((i) => i.startsWith("ability:"))).toEqual([]);
  });

  it("is spent for the rest of that combat and back in the next one", () => {
    const t = fight();
    toStrike(t.engine, "bleed:V1", "Alice");
    runTrace(t.engine, [["Alice", DODGE]]);
    expect(ids(t.engine)).not.toContain(DODGE);
    runTrace(t.engine, [["Alice", "strike:dodge"]]);
    combat(t.state)!.presses.acting = 1;
    walk(t.engine, () => ids(t.engine).includes("press:continue") && t.engine.decision()!.seat === "Alice", "press");
    runTrace(t.engine, [["Alice", "press:continue"]]);
    walk(t.engine, () => combat(t.state)?.round === 2 && t.engine.decision()!.seat === "Alice" &&
      ids(t.engine).includes("strike:hand"), "round 2");
    expect(ids(t.engine)).not.toContain(DODGE);
    expect(ids(t.engine)).not.toContain("strike:dodge");

    // Carol, Alice's predator, bleeds her: a second combat, V1 now blocking.
    walk(t.engine, () => t.engine.decision()!.seat === "Carol" &&
      ids(t.engine).some((i) => i.startsWith("bleed:")), "Carol's turn");
    v1(t.state).locked = false;
    runTrace(t.engine, [["Carol", ids(t.engine).find((i) => i.startsWith("bleed:"))!]]);
    walk(t.engine, () => ids(t.engine).includes("block:V1"), "Alice's block");
    runTrace(t.engine, [["Alice", "block:V1"]]);
    walk(t.engine, () => t.engine.decision()!.seat === "Alice" && ids(t.engine).includes("strike:hand"), "strike");
    expect(combat(t.state)!.opposing).toBe("V1");
    expect(ids(t.engine)).toContain(DODGE);
  });

  it("is not offered while a dodge is barred, so the use is not thrown away", () => {
    // Gabi: the opposing minion cannot dodge during the first round.
    const t = fight((s) => { give(w(s), "Gabi (G6)"); });
    toStrike(t.engine, "bleed:V1", "Alice");
    expect(ids(t.engine)).not.toContain(DODGE);
    combat(t.state)!.presses.acting = 1;
    walk(t.engine, () => ids(t.engine).includes("press:continue") && t.engine.decision()!.seat === "Alice", "press");
    runTrace(t.engine, [["Alice", "press:continue"]]);
    walk(t.engine, () => combat(t.state)?.round === 2 && t.engine.decision()!.seat === "Alice" &&
      ids(t.engine).includes("strike:hand"), "round 2");
    expect(ids(t.engine)).toContain(DODGE);
  });
});
