/**
 * Wave 248 — priority Lasombra crypt cards.
 * Official text: data/vtes-raw.json. Rulings: rules:lookup, including
 * Yewon Ong's G00022, G00027 and G00040 group rulings.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { currentIntercept, VtesEngine } from "../../src/engine/index.ts";
import { buildHandlerRegistry } from "../../src/cards/effects/cards.ts";
import { importCryptCard } from "../../src/ui/cardinfo.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const handlers = buildHandlerRegistry();

function find(state: GameState, id: string): MinionState {
  const minion = state.seats.flatMap((seat) => seat.minions).find((m) => m.id === id);
  if (!minion) throw new Error(`no minion ${id}`);
  return minion;
}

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

function ids(engine: VtesEngine): string[] {
  return engine.decision()?.options.map((option) => option.id) ?? [];
}

function walkTo(engine: VtesEngine, prefix: string, limit = 140): boolean {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) return false;
    if (dp.options.some((option) => option.id.startsWith(prefix))) return true;
    const pick = dp.options.find((option) => option.id === "pass") ??
      dp.options.find((option) => option.id === "end") ?? dp.options[0]!;
    engine.choose(pick.id);
  }
  return false;
}

function actionId(state: GameState): string {
  const event = [...state.eventLog].reverse().find((e) => e.type === "ActionAnnounced");
  if (event?.type !== "ActionAnnounced") throw new Error("no announced action");
  return event.actionId;
}

function interceptWith(
  cryptName: string | null,
  arrange: (state: GameState) => void = () => {},
): number {
  const state = threeSeatGame();
  if (cryptName) give(find(state, "W"), cryptName);
  arrange(state);
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [["Alice", "bleed:V1"]]);
  expect(walkTo(engine, "block:W")).toBe(true);
  return currentIntercept(state, actionId(state), "W");
}

// ---------------------------------------------------------------------------
// Bare sect/title cards and flat intercept
// ---------------------------------------------------------------------------

describe("Lasombra crypt cards with no printed ability", () => {
  const cards = [
    [201708, "Aintzane Arriaga (G6)", 6, null, undefined,
      { dom: "superior", obl: "superior", pot: "superior" }],
    [201709, 'Araceli "Celia" Rivera (G6)', 3, null, undefined,
      { dom: "basic", obl: "basic" }],
    [201711, "Braden White (G6)", 4, null, undefined,
      { dom: "basic", obl: "basic", pot: "basic" }],
    [201713, "Kamaluddin (G6)", 6, "primogen", undefined,
      { for: "basic", pot: "basic", dom: "superior", obl: "superior" }],
    [201714, "María del Toro (G6)", 7, "prince", "Barcelona",
      { dom: "superior", obl: "superior", pot: "superior" }],
  ] as const;

  it("imports only the printed sect, title and disciplines, with no invented ability", () => {
    for (const [id, name, capacity, title, titleCity, disciplines] of cards) {
      const card = importCryptCard(id);
      expect(card).toMatchObject({
        id, name, capacity, clan: "Lasombra", sect: "camarilla", title,
        disciplines, hasUnimplementedAbility: false,
      });
      expect(card.titleCity).toBe(titleCity);
      // The empty crypt entry admits the vampire; bare sect/title text needs
      // no behavioural static or hook beyond the imported fields above.
      expect(handlers[name]?.cryptEntry?.().statics).toEqual({});
    }
  });
});

describe("Rinaldo Albizzi (201715)", () => {
  it("printed text: has exactly +1 intercept", () => {
    const control = interceptWith(null);
    expect(interceptWith("Rinaldo Albizzi (G6)")).toBe(control + 1);
  });
});

describe("Azucena (201710)", () => {
  it("printed text: younger Lasombra +1, older Lasombra -1, equal age and other clans unchanged", () => {
    const arrange = (clan: string, capacity: number) => (state: GameState) => {
      find(state, "W").capacity = 5;
      Object.assign(find(state, "V1"), { clan, capacity });
    };
    const control = interceptWith(null, arrange("Brujah", 5));
    expect(interceptWith("Azucena (G6)", arrange("Lasombra", 3))).toBe(control + 1);
    expect(interceptWith("Azucena (G6)", arrange("Lasombra", 9))).toBe(control - 1);
    expect(interceptWith("Azucena (G6)", arrange("Lasombra", 5))).toBe(control);
    expect(interceptWith("Azucena (G6)", arrange("Brujah", 3))).toBe(control);
  });
});

// ---------------------------------------------------------------------------
// Gnaeus Aemilius Augustinus: the prey's mandatory unlock-phase choice
// ---------------------------------------------------------------------------

function scanForAemilius(state: GameState, engine: VtesEngine) {
  const initialTurn = state.frames.find((frame) => frame.kind === "turn");
  if (initialTurn?.kind !== "turn") throw new Error("no turn frame");
  const turnNumber = initialTurn.turnNumber;
  for (let i = 0; i < 300; i++) {
    const turn = state.frames.find((frame) => frame.kind === "turn");
    if (turn?.kind === "turn" && turn.seat === "Alice" && turn.turnNumber > turnNumber && turn.phase === "minion") {
      return { completed: true, seat: null as string | null, choices: [] as string[], options: [] as string[] };
    }
    const dp = engine.decision();
    if (!dp) break;
    const options = dp.options.map((option) => option.id);
    const choices = options.filter((id) => id.includes(":unlockPhaseDamage:"));
    if (choices.length > 0) return { completed: false, seat: dp.seat as string, choices, options };
    const pick = dp.options.find((option) => option.id === "pass") ??
      dp.options.find((option) => option.id === "end") ?? dp.options[0]!;
    engine.choose(pick.id);
  }
  return { completed: false, seat: null as string | null, choices: [] as string[], options: [] as string[] };
}

function aemiliusGame(arrange: (state: GameState) => void = () => {}) {
  const state = threeSeatGame();
  give(find(state, "V1"), "Gnaeus Aemilius Augustinus (G6)");
  for (const id of ["W", "M"]) find(state, id).blood = 5;
  arrange(state);
  return { state, engine: new VtesEngine(state, testRegistry) };
}

describe("Gnaeus Aemilius Augustinus (201712)", () => {
  it("printed text: the prey must choose one of their ready minions for exactly 1 damage", () => {
    const { state, engine } = aemiliusGame((s) => {
      s.seats[1]!.minions.push(
        makeMinion("T", "Bob", { blood: 5, inTorpor: true }),
        makeMinion("L", "Bob", { blood: 5, locked: true }),
      );
    });
    const found = scanForAemilius(state, engine);
    expect(found.seat).toBe("Bob");
    expect(found.choices.some((id) => id.endsWith(":W"))).toBe(true);
    expect(found.choices.some((id) => id.endsWith(":M"))).toBe(true);
    // Locked is still ready; torpor and another seat's minions are not choices.
    expect(found.choices.some((id) => id.endsWith(":L"))).toBe(true);
    expect(found.choices.some((id) => id.endsWith(":T"))).toBe(false);
    expect(found.choices.some((id) => id.endsWith(":N"))).toBe(false);
    expect(found.options).not.toContain("pass");

    const before = find(state, "W").blood;
    engine.choose(found.choices.find((id) => id.endsWith(":W"))!);
    expect(find(state, "W").blood).toBe(before - 1);
    const damage = [...state.eventLog].reverse().find((event) =>
      event.type === "DamageInflicted" && event.minion === "W");
    expect(damage).toMatchObject({ type: "DamageInflicted", minion: "W", amount: 1 });
  });

  it("printed 'if Aemilius is ready': torpor suppresses the trigger for the whole unlock", () => {
    const { state, engine } = aemiliusGame((s) => { find(s, "V1").inTorpor = true; });
    const found = scanForAemilius(state, engine);
    expect(found.completed).toBe(true);
    expect(found.choices).toEqual([]);
  });

  it("printed 'chooses a ready minion they control': no eligible prey minion means no empty mandatory choice", () => {
    const { state, engine } = aemiliusGame((s) => {
      for (const minion of s.seats[1]!.minions) minion.inTorpor = true;
    });
    const found = scanForAemilius(state, engine);
    expect(found.completed).toBe(true);
    expect(found.choices).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Yewon Ong: discard an Oblivion card for one vote during polling
// ---------------------------------------------------------------------------

const TO_POLLING_248: Array<[string, string]> = [
  ["Alice", "play:Anarchist Uprising"],
  ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
];

function yewonPolling() {
  const state = threeSeatGame();
  give(find(state, "V1"), "Yewon Ong (G6)");
  state.seats[0]!.hand = [
    { id: "au", name: "Anarchist Uprising" },
    { id: "obl1", name: "Shadow Cloak" },
    { id: "obl2", name: "Shadow Cloak" },
    { id: "dom", name: "Conditioning" },
  ];
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, TO_POLLING_248);
  return { state, engine };
}

function yewonSales(engine: VtesEngine): string[] {
  return ids(engine).filter((id) => id.includes(":discardFor:votes:"));
}

function yewonAutoPass(auto: boolean) {
  const state = threeSeatGame();
  give(find(state, "V1"), "Yewon Ong (G6)");
  state.seats[0]!.hand = [
    { id: "au", name: "Anarchist Uprising" },
    { id: "obl1", name: "Shadow Cloak" },
  ];
  if (auto) state.seats[0]!.autoPassReferendum = {};
  const engine = new VtesEngine(state, testRegistry);
  let offered = false;
  let called = false;
  for (let i = 0; i < 80 && !state.eventLog.some((event) => event.type === "ReferendumResolved"); i++) {
    const options = ids(engine);
    offered ||= options.some((id) => id.includes(":discardFor:votes:"));
    const call = !called ? options.find((id) => id.startsWith("play:Anarchist Uprising")) : undefined;
    if (call) called = true;
    const pick = call ?? options.find((id) => id === "pass") ?? options.find((id) => id === "end");
    if (!pick) break;
    engine.choose(pick);
  }
  return {
    called, offered,
    passed: state.eventLog.some((event) => event.type === "ReferendumResolved" && event.passed),
    kept: state.seats[0]!.hand.some((card) => card.id === "obl1"),
  };
}

describe("Yewon Ong (201716)", () => {
  it("printed text: discards one Oblivion card in polling for one castable vote, not a Dominate card", () => {
    const { state, engine } = yewonPolling();
    const sales = yewonSales(engine);
    expect(sales.some((id) => id.endsWith(":obl1"))).toBe(true);
    expect(sales.some((id) => id.endsWith(":dom"))).toBe(false);
    engine.choose(sales.find((id) => id.endsWith(":obl1"))!);
    expect(state.seats[0]!.hand.some((card) => card.id === "obl1")).toBe(false);
    runTrace(engine, [
      ["Alice", "vote:V1:for"], ["Alice", "vote:caller:for"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    expect(state.eventLog.find((event) => event.type === "ReferendumResolved"))
      .toMatchObject({ passed: true, votesFor: 2, votesAgainst: 0 });
  });

  for (const ruling of ["PIB 20150105", "LSJ 19980107"]) {
    it(`${ruling}: cannot sell a vote in an automatically passing referendum, with normal polling control`, () => {
      expect(yewonAutoPass(true)).toEqual({ called: true, offered: false, passed: true, kept: true });
      expect(yewonAutoPass(false).offered).toBe(true);
    });
  }

  it("LSJ 20011022: the ability can be used in torpor without removing torpor", () => {
    const { state, engine } = yewonPolling();
    find(state, "V1").inTorpor = true;
    const sale = yewonSales(engine).find((id) => id.endsWith(":obl1"));
    expect(sale).toBeDefined();
    engine.choose(sale!);
    expect(find(state, "V1").inTorpor).toBe(true);
    expect(state.seats[0]!.hand.some((card) => card.id === "obl1")).toBe(false);
  });

  it("ANK 20220705: usable while locked, but only once per referendum", () => {
    const { state, engine } = yewonPolling();
    find(state, "V1").locked = true;
    const first = yewonSales(engine).find((id) => id.endsWith(":obl1"));
    expect(first).toBeDefined();
    engine.choose(first!);
    expect(find(state, "V1").locked).toBe(true);
    expect(state.seats[0]!.hand.some((card) => card.id === "obl2")).toBe(true);
    expect(yewonSales(engine)).toEqual([]);
  });
});
