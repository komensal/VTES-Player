/**
 * Wave 325 — priority T2 Masters batch: Gangrel Revel (100807), Dabbler
 * (100485), Mob Connections (101229), Monster (101242), Kumpania (101068),
 * Ravnos Cache (101552), Ravnos Carnival (101553), Black Market Cache
 * (102351), with their ruling items.
 *
 * Evidence: data/vtes-raw.json (official card text and clan icons),
 * rules:lookup (direct AND group rulings, cited in test names / comments
 * below), and the V5 rulebook (p. 8-10 requirements and targets, p. 14
 * search, p. 16 "during X do Y", p. 26 intercept only when needed, p. 27
 * cost paid on success, p. 34 torpor).
 */
import { describe, expect, it } from "vitest";
import type {
  ActionFrame,
  DecisionPoint,
  GameState,
  MinionId,
  MinionState,
  PermanentInPlay,
} from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeAlly, makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}

function seatOf(state: GameState, id: string) {
  const s = state.seats.find((x) => x.id === id);
  if (!s) throw new Error(`no seat ${id}`);
  return s;
}

function ids(engine: VtesEngine): string[] {
  return engine.decision()?.options.map((o) => o.id) ?? [];
}

function turnFrame(state: GameState) {
  const tf = state.frames[0];
  if (!tf || tf.kind !== "turn") throw new Error("no turn frame");
  return tf;
}

function masterPhase(state: GameState, seat = "Alice"): void {
  const tf = turnFrame(state);
  tf.seat = seat as typeof tf.seat;
  tf.phase = "master";
  tf.masterActionsLeft = 1;
}

function minionPhase(state: GameState, seat = "Alice"): void {
  const tf = turnFrame(state);
  tf.seat = seat as typeof tf.seat;
  tf.phase = "minion";
  tf.unlockDone = true;
}

function archetype(name: string, id: string): PermanentInPlay {
  return {
    card: { id, name },
    locked: false,
    usedThisPhase: false,
    statics: {},
    tags: ["archetype", name],
  };
}

function loc(id: string, name: string): PermanentInPlay {
  return { card: { id, name }, locked: false, usedThisPhase: false, statics: {}, tags: ["location"] };
}

function defaultChoice(engine: VtesEngine, dp: DecisionPoint): void {
  const pick =
    dp.options.find((o) => o.id === "pass") ??
    dp.options.find((o) => o.id === "strike:hand") ??
    dp.options.find((o) => o.id === "press:end") ??
    dp.options.find((o) => o.id === "end") ??
    dp.options.find((o) => o.id === "endMinionPhase") ??
    dp.options[0]!;
  engine.choose(pick.id);
}

/** Drive decisions (choosing the default option) until `seat` is offered an
 *  option equal to or starting with `prefix`, or until `stop` says so. */
function driveTo(
  engine: VtesEngine,
  seat: string,
  prefix: string,
  limit = 260,
): { dp: DecisionPoint; id: string } {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) throw new Error("game ended");
    if (dp.seat === seat) {
      const opt = dp.options.find((o) => o.id === prefix) ?? dp.options.find((o) => o.id.startsWith(prefix));
      if (opt) return { dp, id: opt.id };
    }
    defaultChoice(engine, dp);
  }
  throw new Error(`never reached ${seat} option ${prefix}`);
}

/** Drive until the predicate holds; a predicate that wants an option picks
 *  by returning its id (or prefix) from `pick`, otherwise it may inspect. */
function driveWhile(
  engine: VtesEngine,
  pick: (dp: DecisionPoint) => string | null,
  done: (dp: DecisionPoint, seen: string[]) => boolean,
  limit = 300,
): string[] {
  const seen: string[] = [];
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) throw new Error("game ended");
    for (const o of dp.options) seen.push(o.id);
    if (done(dp, seen)) return seen;
    const wanted = pick(dp);
    if (wanted !== null) {
      const opt = dp.options.find((o) => o.id === wanted) ?? dp.options.find((o) => o.id.startsWith(wanted));
      if (!opt) throw new Error(`no option ${wanted} in ${dp.seat} ${dp.window}: ${dp.options.map((o) => o.id).join(", ")}`);
      engine.choose(opt.id);
    } else {
      defaultChoice(engine, dp);
    }
  }
  throw new Error("driveWhile limit reached");
}

function playOption(
  engine: VtesEngine,
  name: string,
  match: (o: Extract<DecisionPoint["options"][number], { kind: "playCard" }>) => boolean = () => true,
) {
  const dp = engine.decision();
  if (!dp) throw new Error("no decision");
  const opt = dp.options.find(
    (o) => o.kind === "playCard" && o.name === name && match(o),
  );
  return opt && opt.kind === "playCard" ? opt : undefined;
}

function playMaster(engine: VtesEngine, name: string, match?: (o: any) => boolean): void {
  const dp = engine.decision();
  if (!dp) throw new Error("no decision");
  const opt = dp.options.find(
    (o) => o.kind === "playCard" && o.name === name && (match ? match(o) : true),
  );
  if (!opt) throw new Error(`no play option ${name} in ${dp.window}: ${dp.options.map((o) => o.id).join(", ")}`);
  engine.choose(opt.id);
  // The as-played window opens once the card is played; pass it through.
  for (let i = 0; i < 12; i++) {
    const d = engine.decision();
    if (!d || d.window !== "card.asPlayed") return;
    engine.choose("pass");
  }
}

function permanent(state: GameState, id: string): PermanentInPlay | undefined {
  return state.seats
    .flatMap((s) => [...s.permanents, ...s.minions.flatMap((m) => m.attached)])
    .find((p) => p.card.id === id);
}

// ===========================================================================
// Gangrel Revel (100807)
// ===========================================================================

describe("Gangrel Revel (100807)", () => {
  it("plays for 1 pool in the master phase, is unique, and needs a ready controlled Gangrel", () => {
    const state = threeSeatGame();
    masterPhase(state);
    seatOf(state, "Alice").pool = 10;
    seatOf(state, "Alice").hand = [{ id: "gr", name: "Gangrel Revel" }];
    const v = find(state, "V1");
    v.clan = "Ventrue";
    find(state, "W").clan = "Gangrel";
    const engine = new VtesEngine(state, testRegistry);

    // Opponent's Gangrel does not satisfy the printed clan icon.
    expect(playOption(engine, "Gangrel Revel")).toBeUndefined();
    // A torpid Gangrel is not ready.
    v.clan = "Gangrel";
    v.inTorpor = true;
    const e2 = new VtesEngine(state, testRegistry);
    expect(playOption(e2, "Gangrel Revel")).toBeUndefined();
    // A ready (even locked) Gangrel does.
    v.inTorpor = false;
    v.locked = true;
    const e3 = new VtesEngine(state, testRegistry);
    expect(playOption(e3, "Gangrel Revel")).toBeDefined();
    playMaster(e3, "Gangrel Revel");

    expect(seatOf(state, "Alice").pool).toBe(9);
    const entry = permanent(state, "gr")!;
    expect(entry.aura).toMatchObject({ scope: "controller", clan: "Gangrel", strength: 1 });
    expect(seatOf(state, "Alice").permanents.some((p) => p.card.name === "Gangrel Revel")).toBe(true);

    // Unique: a second copy is not offered while one is controlled.
    masterPhase(state);
    seatOf(state, "Alice").hand = [{ id: "gr2", name: "Gangrel Revel" }];
    const e4 = new VtesEngine(state, testRegistry);
    expect(playOption(e4, "Gangrel Revel")).toBeUndefined();

    // Master phase only.
    minionPhase(state);
    const e5 = new VtesEngine(state, testRegistry);
    expect(playOption(e5, "Gangrel Revel")).toBeUndefined();
  });

  it("gives the controller's Gangrel +1 strength (and only them)", () => {
    const state = threeSeatGame();
    masterPhase(state);
    seatOf(state, "Alice").hand = [{ id: "gr", name: "Gangrel Revel" }];
    Object.assign(find(state, "V1"), { clan: "Gangrel", strength: 1, blood: 5 });
    const bobW = find(state, "W");
    Object.assign(bobW, { clan: "Gangrel", strength: 1, blood: 5 });
    const engine = new VtesEngine(state, testRegistry);
    playMaster(engine, "Gangrel Revel");
    minionPhase(state);
    // A fresh engine drives the combat with the played card in place.
    const e2 = new VtesEngine(state, testRegistry);
    runTrace(e2, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"],
      ["Bob", "block:W"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "pass"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "strike:hand"], ["Bob", "strike:hand"],
      ["Alice", "pass"], ["Bob", "pass"],
    ]);
    const dealt = state.eventLog.filter((e) => e.type === "DamageInflicted");
    expect(dealt.some((e) => e.type === "DamageInflicted" && e.minion === "W" && e.amount === 2)).toBe(true);
    expect(dealt.some((e) => e.type === "DamageInflicted" && e.minion === "V1" && e.amount === 1)).toBe(true);
  });

  it("can be burned as a Ⓓ action by a non-Ravnos minion (ally included), never by a Ravnos", () => {
    const state = threeSeatGame();
    masterPhase(state);
    seatOf(state, "Alice").hand = [{ id: "gr", name: "Gangrel Revel" }];
    find(state, "V1").clan = "Gangrel";
    const e = new VtesEngine(state, testRegistry);
    playMaster(e, "Gangrel Revel");

    minionPhase(state, "Bob");
    const bob = seatOf(state, "Bob");
    bob.minions = [
      makeMinion("W", "Bob", { clan: "Ravnos" }),
      makeMinion("M", "Bob", { clan: "Toreador" }),
      makeAlly("A", "Bob", 2),
    ];
    const engine = new VtesEngine(state, testRegistry);
    const dp = engine.decision()!;
    const cardId = permanent(state, "gr")!.card.id;
    const opts = dp.options.map((o) => o.id);
    expect(opts).toContain(`act:Gangrel Revel:${cardId}:burn:M`);
    expect(opts).toContain(`act:Gangrel Revel:${cardId}:burn:A`); // "Non-Ravnos minions"
    expect(opts.some((o) => o.startsWith(`act:Gangrel Revel:${cardId}:burn:W`))).toBe(false);

    const { id } = driveTo(engine, "Bob", `act:Gangrel Revel:${cardId}:burn:M`);
    engine.choose(id);
    driveWhile(engine, () => null, (d) => d.window === "turn.minion" && state.frames.length === 1, 80);
    const ev = state.eventLog.find((e) => e.type === "ActionAnnounced");
    expect(ev && ev.type === "ActionAnnounced" ? ev.directed : null).toBe(true);
    expect(ev && ev.type === "ActionAnnounced" ? ev.targetPermanent : null).toBe(cardId);
    expect(seatOf(state, "Alice").permanents.some((p) => p.card.name === "Gangrel Revel")).toBe(false);
  });
});

// ===========================================================================
// Dabbler (100485)
// ===========================================================================

describe("Dabbler (100485)", () => {
  function dabblerFixture(over: {
    disciplines?: Record<string, "basic" | "superior">;
    blood?: number;
    capacity?: number;
    hand?: Array<[string, string]>;
    locked?: boolean;
    sect?: string;
    clan?: string;
  } = {}): GameState {
    const state = threeSeatGame();
    const v = find(state, "V1");
    Object.assign(v, {
      disciplines: over.disciplines ?? { dom: "superior", ani: "superior", pro: "superior" },
      blood: over.blood ?? 4,
      capacity: over.capacity ?? 8,
      locked: over.locked ?? false,
      sect: over.sect ?? v.sect,
      clan: over.clan ?? v.clan,
    });
    v.attached.push(archetype("Dabbler", "d1"));
    seatOf(state, "Alice").hand = (over.hand ?? []).map(([id, name]) => ({ id, name }));
    return state;
  }

  it("plays as a trifle on a vampire you control (torpid included) and is exclusive", () => {
    const state = threeSeatGame();
    masterPhase(state);
    const alice = seatOf(state, "Alice");
    alice.hand = [{ id: "dab", name: "Dabbler" }, { id: "dab2", name: "Dabbler" }];
    const v1 = find(state, "V1");
    v1.inTorpor = true; // "Put this card on a vampire you control" — torpor region eligible
    alice.minions.push(makeAlly("A1", "Alice", 2));
    find(state, "W").inTorpor = false;
    const engine = new VtesEngine(state, testRegistry);
    const dp = engine.decision()!;
    const targetOf = (o: any) => o.params?.target as string | undefined;
    const dabOptions = dp.options.filter((o) => o.kind === "playCard" && o.name === "Dabbler");
    expect(dabOptions.some((o) => targetOf(o) === "V1")).toBe(true); // torpid own vampire
    expect(dabOptions.some((o) => targetOf(o) === "A1")).toBe(false); // ally is not a vampire
    expect(dabOptions.some((o) => targetOf(o) === "W")).toBe(false); // opponent's vampire

    const beforeActions = turnFrame(state).masterActionsLeft;
    playMaster(engine, "Dabbler", (o) => targetOf(o) === "V1");
    // Trifle refunds the master phase action.
    expect(turnFrame(state).masterActionsLeft).toBe(beforeActions);
    expect(v1.attached.some((p) => p.card.name === "Dabbler")).toBe(true);
    // "A vampire can have only one archetype."
    const e2 = new VtesEngine(state, testRegistry);
    const opts2 = e2.decision()!.options.filter((o) => o.kind === "playCard" && o.name === "Dabbler");
    expect(opts2.some((o) => targetOf(o) === "V1")).toBe(false);
    // Unique-per-bearer is not global uniqueness: another own vampire is still offered.
    state.seats[0]!.minions.push(makeMinion("V2", "Alice"));
    const e3 = new VtesEngine(state, testRegistry);
    expect(
      e3.decision()!.options.some(
        (o) => o.kind === "playCard" && o.name === "Dabbler" && targetOf(o) === "V2",
      ),
    ).toBe(true);
  });

  /** Run a successful bleed action in which the Dabbler vampire plays
   *  Conditioning (dom) and Beast Meld (ani + pro), stopping at the Dabbler
   *  choice frame. */
  function toDabblerOffer(
    state: GameState,
    opts: { actionCard?: string; block?: boolean } = {},
  ): VtesEngine {
    const engine = new VtesEngine(state, testRegistry);
    if (opts.actionCard) {
      const opt = engine.decision()!.options.find(
        (o) => o.kind === "playCard" && o.name === opts.actionCard,
      );
      if (!opt) throw new Error(`no play option for ${opts.actionCard}`);
      engine.choose(opt.id);
    } else {
      engine.choose("bleed:V1");
    }
    const played: string[] = [];
    let blocked = false;
    for (let i = 0; i < 180; i++) {
      const dp = engine.decision();
      if (!dp) throw new Error("game ended before Dabbler offer");
      if (dp.window === "choice" && dp.options.some((o) => o.id.startsWith("choice:Dabbler"))) return engine;
      if (dp.seat === "Alice") {
        const opt = dp.options.find(
          (o) =>
            o.kind === "playCard" &&
            ["Conditioning", "Beast Meld", "Obedient Flesh"].includes(o.name) &&
            !played.includes(o.name),
        );
        if (opt && opt.kind === "playCard") {
          engine.choose(opt.id);
          played.push(opt.name);
          continue;
        }
      }
      if (dp.seat === "Bob" && opts.block && !blocked && dp.options.some((o) => o.id === "block:W")) {
        engine.choose("block:W");
        blocked = true;
        continue;
      }
      defaultChoice(engine, dp);
    }
    throw new Error("Dabbler offer never appeared");
  }

  it("ANK 20180719-4 (G00014): once each turn means once during each player's turn", () => {
    const state = dabblerFixture({
      hand: [["c1", "Conditioning"], ["b1", "Beast Meld"]],
      blood: 7,
      capacity: 8,
    });
    const engine = toDabblerOffer(state);
    engine.choose(engine.decision()!.options.find((o) => o.id.endsWith(":gain"))!.id);
    const entry = find(state, "V1").attached[0]!;
    expect(entry.usedThisTurn).toBe(true);
    // A second qualifying action in the same turn offers nothing.
    driveWhile(engine, () => null, (d) => d.window === "turn.minion" && state.frames.length === 1, 120);
    find(state, "V1").locked = false;
    find(state, "V1").bledThisTurn = false;
    seatOf(state, "Alice").hand = [{ id: "c2", name: "Conditioning" }, { id: "b2", name: "Beast Meld" }];
    const e2 = engine;
    e2.choose("bleed:V1");
    const seen: string[] = [];
    for (let i = 0; i < 160; i++) {
      const dp = e2.decision();
      if (!dp) break;
      seen.push(...dp.options.map((o) => o.id));
      if (dp.options.some((o) => o.id.startsWith("choice:Dabbler"))) break;
      if (dp.window === "turn.minion" && state.frames.length === 1 && state.eventLog.filter((e) => e.type === "ActionResolved").length >= 2) break;
      const opt = dp.options.find(
        (o) => o.kind === "playCard" && (o.name === "Conditioning" || o.name === "Beast Meld"),
      );
      if (opt) { e2.choose(opt.id); continue; }
      defaultChoice(e2, dp);
    }
    expect(seen.some((x) => x.startsWith("choice:Dabbler"))).toBe(false);
    // The latch clears when another player's turn begins.
    e2.emit({ type: "TurnBegan", seat: "Bob", turnNumber: 2 });
    expect(entry.usedThisTurn).toBe(false);
  });

  it("ANK 20210309-3 (G00161): the bearer's controller chooses whether to use the effect", () => {
    const state = dabblerFixture({
      hand: [["c1", "Conditioning"], ["b1", "Beast Meld"]],
      blood: 5,
    });
    const engine = toDabblerOffer(state);
    const dp = engine.decision()!;
    const pass = dp.options.find((o) => o.id === "pass");
    expect(pass).toBeDefined();
    const bloodBefore = find(state, "V1").blood;
    engine.choose("pass");
    // Declining does not spend the once-per-turn use nor change anything.
    expect(find(state, "V1").attached[0]!.usedThisTurn ?? false).toBe(false);
    expect(find(state, "V1").blood).toBe(bloodBefore);
    driveWhile(engine, () => null, (d) => d.window === "turn.minion", 120);
  });

  it("ANK 20220411: cannot be used if the action is canceled (as played, and by Tangle Atropos' Hand)", () => {
    // (a) The action card itself is canceled as it is played: no action exists.
    {
      const state = dabblerFixture({ hand: [["ch", "Computer Hacking"]] });
      const bobW = find(state, "W");
      bobW.disciplines = { mal: "superior" };
      seatOf(state, "Bob").hand = [{ id: "ee", name: "Evil Eye" }];
      const engine = new VtesEngine(state, testRegistry);
      const opt = engine.decision()!.options.find((o) => o.kind === "playCard" && o.name === "Computer Hacking")!;
      engine.choose(opt.id);
      const { id } = driveTo(engine, "Bob", "play:Evil Eye:superior");
      engine.choose(id);
      const seen = driveWhile(
        engine,
        () => null,
        (d, s) => s.some((x) => x.includes("Dabbler")) || d.window === "turn.minion",
        160,
      );
      expect(state.eventLog.some((e) => e.type === "CardCanceled" && e.name === "Computer Hacking")).toBe(true);
      expect(seen.some((x) => x.includes("Dabbler"))).toBe(false);
    }
    // (b) An announced action canceled by Tangle Atropos' Hand after 3+
    // Disciplines were used: Dabbler cannot be used either.
    {
      const state = dabblerFixture({
        disciplines: { dom: "superior", ani: "superior", pro: "superior", pot: "superior" },
        blood: 7,
        hand: [["c1", "Conditioning"], ["b1", "Beast Meld"], ["t1", "Tangle Atropos' Hand"]],
      });
      // W's intercept must catch Beast Meld's +1 stealth so the block
      // succeeds and Tangle Atropos' Hand (usable only on a successful
      // block) can answer it.
      find(state, "W").attached.push({
        card: { id: "scope", name: "Scope" },
        locked: false,
        usedThisPhase: false,
        statics: { intercept: 3 },
        tags: [],
      });
      const engine = new VtesEngine(state, testRegistry);
      engine.choose("bleed:V1");
      engine.choose(driveTo(engine, "Alice", "play:Conditioning:basic").id);
      engine.choose(driveTo(engine, "Alice", "play:Beast Meld:basic").id);
      const block = driveTo(engine, "Bob", "block:W");
      engine.choose(block.id);
      const tang = driveTo(engine, "Alice", "play:Tangle Atropos' Hand:basic");
      const af = state.frames.find((f) => f.kind === "action") as ActionFrame | undefined;
      expect(af?.played.map((p) => p.card)).toEqual(
        expect.arrayContaining(["Conditioning", "Beast Meld"]),
      );
      engine.choose(tang.id);
      const seen: string[] = [];
      for (let i = 0; i < 200; i++) {
        const dp = engine.decision();
        if (!dp) break;
        seen.push(...dp.options.map((o) => o.id));
        if (dp.window === "turn.minion" && state.frames.length === 1) break;
        defaultChoice(engine, dp);
      }
      expect(seen.some((x) => x.includes("Dabbler"))).toBe(false);
      expect(find(state, "V1").attached[0]!.usedThisTurn ?? false).toBe(false);
    }
  });

  it("ANK 20220411: takes into account all the cards played, even if they are canceled", () => {
    const state = dabblerFixture({
      disciplines: { dom: "superior", ani: "superior", pro: "superior" },
      blood: 5,
      hand: [["c1", "Conditioning"], ["b1", "Beast Meld"]],
    });
    const bobW = find(state, "W");
    bobW.disciplines = { dom: "superior", dem: "basic" };
    seatOf(state, "Bob").hand = [{ id: "tc", name: "Touch of Clarity" }];
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("bleed:V1");
    // Conditioning (dom) is played and canceled as it is played.
    engine.choose(driveTo(engine, "Alice", "play:Conditioning:basic").id);
    engine.choose(driveTo(engine, "Bob", "play:Touch of Clarity:basic").id);
    // Touch of Clarity itself passes its as-played window and resolves.
    driveWhile(
      engine,
      () => null,
      () => state.eventLog.some((e) => e.type === "CardCanceled" && e.name === "Conditioning"),
      30,
    );
    expect(state.eventLog.some((e) => e.type === "CardCanceled" && e.name === "Conditioning")).toBe(true);
    // Beast Meld uses Animalism + Protean; with the canceled Dominate that
    // is 3 distinct Disciplines, so Dabbler triggers.
    engine.choose(driveTo(engine, "Alice", "play:Beast Meld:basic").id);
    const offer = driveTo(engine, "Alice", "choice:Dabbler");
    expect(offer.dp.window).toBe("choice");
    const gain = offer.dp.options.find((o) => o.id.endsWith(":gain"))!;
    const bloodBefore = find(state, "V1").blood;
    engine.choose(gain.id);
    expect(find(state, "V1").blood).toBe(bloodBefore + 1);
    expect(find(state, "V1").attached[0]!.usedThisTurn).toBe(true);
  });

  it("counts the action card itself: pre + dom + pro from (Enchant Kindred + Conditioning + Obedient Flesh)", () => {
    const state = dabblerFixture({
      disciplines: { pre: "basic", dom: "basic", pro: "basic" },
      blood: 6,
      hand: [["ek", "Enchant Kindred"], ["c1", "Conditioning"], ["o1", "Obedient Flesh"]],
    });
    const engine = new VtesEngine(state, testRegistry);
    const opt = engine.decision()!.options.find(
      (o) => o.kind === "playCard" && o.name === "Enchant Kindred" && o.mode === "basic",
    )!;
    engine.choose(opt.id);
    engine.choose(driveTo(engine, "Alice", "play:Conditioning:basic").id);
    engine.choose(driveTo(engine, "Alice", "play:Obedient Flesh:basic").id);
    const offer = driveTo(engine, "Alice", "choice:Dabbler");
    const gain = offer.dp.options.find((o) => o.id.endsWith(":gain"))!;
    engine.choose(gain.id);
    expect(find(state, "V1").attached[0]!.usedThisTurn).toBe(true);
  });

  it("triggers after an unsuccessful (blocked) action too", () => {
    const state = dabblerFixture({
      disciplines: { dom: "superior", ani: "superior", pro: "superior" },
      blood: 6,
      hand: [["c1", "Conditioning"], ["b1", "Beast Meld"]],
    });
    // Bob's blocker has enough intercept to block through Beast Meld's stealth.
    find(state, "W").attached.push({
      card: { id: "scope", name: "Scope" },
      locked: false,
      usedThisPhase: false,
      statics: { intercept: 3 },
      tags: [],
    });
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("bleed:V1");
    engine.choose(driveTo(engine, "Alice", "play:Conditioning:basic").id);
    engine.choose(driveTo(engine, "Alice", "play:Beast Meld:basic").id);
    const block = driveTo(engine, "Bob", "block:W");
    engine.choose(block.id);
    const offer = driveTo(engine, "Alice", "choice:Dabbler", 260);
    expect(offer.dp.window).toBe("choice");
    expect(state.eventLog.some((e) => e.type === "BlockSucceeded")).toBe(true);
  });

  it("counts only the mode actually used: one Invigorate mode is one Discipline, not three", () => {
    const state = dabblerFixture({
      sect: "anarch",
      disciplines: { ani: "basic", dom: "basic", pro: "basic" },
      blood: 4,
      hand: [["i1", "Invigorate"]],
    });
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("bleed:V1");
    const opt = driveTo(engine, "Alice", "play:Invigorate:basic:V1:noallies");
    engine.choose(opt.id);
    const seen = driveWhile(
      engine,
      () => null,
      (d, s) => (d.window === "turn.minion" && state.frames.length === 1) || s.some((x) => x.includes("Dabbler")),
      160,
    );
    expect(seen.some((x) => x.includes("Dabbler"))).toBe(false);
    expect(find(state, "V1").attached[0]!.usedThisTurn ?? false).toBe(false);

    // Same Discipline used by two cards counts once.
    const state2 = dabblerFixture({
      sect: "anarch",
      disciplines: { ani: "basic", dom: "basic", pro: "basic" },
      blood: 4,
      hand: [["c1", "Conditioning"], ["i1", "Invigorate"]],
    });
    const e2 = new VtesEngine(state2, testRegistry);
    e2.choose("bleed:V1");
    e2.choose(driveTo(e2, "Alice", "play:Conditioning:basic").id);
    e2.choose(driveTo(e2, "Alice", "play:Invigorate:basic:V1:noallies").id);
    const seen2 = driveWhile(
      e2,
      () => null,
      (d, s) => (d.window === "turn.minion" && state2.frames.length === 1) || s.some((x) => x.includes("Dabbler")),
      160,
    );
    expect(seen2.some((x) => x.includes("Dabbler"))).toBe(false);

    // The mode's VARIANT matters: Invigorate played as [dom] counts dom, not
    // the first mode's ani. With dom + pre only (Visions of Gehenna), that is
    // 2 distinct Disciplines — no trigger (a variant-blind read counts ani,
    // dom and pre = 3 and falsely triggers).
    const state3 = dabblerFixture({
      sect: "anarch",
      clan: "Ravnos", // Visions of Gehenna's printed clan icon
      disciplines: { dom: "basic", ani: "basic", pre: "basic" },
      blood: 4,
      hand: [["c1", "Conditioning"], ["i1", "Invigorate"], ["v1", "Visions of Gehenna"]],
    });
    const e3 = new VtesEngine(state3, testRegistry);
    e3.choose("bleed:V1");
    e3.choose(driveTo(e3, "Alice", "play:Conditioning:basic").id);
    e3.choose(driveTo(e3, "Alice", "play:Invigorate:basic:V1:noallies").id);
    e3.choose(driveTo(e3, "Alice", "play:Visions of Gehenna:basic").id);
    const seen3 = driveWhile(
      e3,
      () => null,
      (d, s) => (d.window === "turn.minion" && state3.frames.length === 1) || s.some((x) => x.includes("Dabbler")),
      160,
    );
    expect(seen3.some((x) => x.includes("Dabbler"))).toBe(false);
  });

  it("burns 1 blood to unlock (only when locked with blood) or gains 1 blood", () => {
    // Locked with blood: both choices are offered; unlock burns a blood.
    {
      const state = dabblerFixture({
        blood: 7,
        capacity: 8,
        hand: [["c1", "Conditioning"], ["b1", "Beast Meld"]],
      });
      const engine = toDabblerOffer(state);
      // The acting vampire locked at announcement and still holds it.
      expect(find(state, "V1").locked).toBe(true);
      const opts = engine.decision()!.options.map((o) => o.id);
      expect(opts.some((o) => o.startsWith("choice:Dabbler") && o.endsWith(":unlock"))).toBe(true);
      expect(opts.some((o) => o.startsWith("choice:Dabbler") && o.endsWith(":gain"))).toBe(true);
      const bloodBefore = find(state, "V1").blood;
      engine.choose(engine.decision()!.options.find((o) => o.id.endsWith(":unlock"))!.id);
      expect(find(state, "V1").locked).toBe(false);
      expect(find(state, "V1").blood).toBe(bloodBefore - 1);
    }
    // Locked with no blood: cannot burn 1 blood, only gain.
    {
      const state2 = dabblerFixture({
        blood: 7,
        capacity: 8,
        hand: [["c1", "Conditioning"], ["b1", "Beast Meld"]],
      });
      const engine = toDabblerOffer(state2);
      find(state2, "V1").blood = 0;
      // The pending choice's options are recomputed live.
      const opts = engine.decision()!.options.map((o) => o.id);
      expect(opts.some((x) => x.endsWith(":unlock"))).toBe(false);
      expect(opts.some((x) => x.endsWith(":gain"))).toBe(true);
    }
    // Unlocked vampire: only the gain option is offered.
    {
      const state = dabblerFixture({
        blood: 7,
        capacity: 8,
        hand: [["c1", "Conditioning"], ["b1", "Beast Meld"]],
      });
      const engine = toDabblerOffer(state);
      find(state, "V1").locked = false;
      const opts = engine.decision()!.options.map((o) => o.id);
      expect(opts.some((x) => x.endsWith(":unlock"))).toBe(false);
      expect(opts.some((x) => x.endsWith(":gain"))).toBe(true);
    }
  });
});

// ===========================================================================
// Mob Connections (101229)
// ===========================================================================

describe("Mob Connections (101229)", () => {
  it("plays in the master phase, is unique, and costs 0 pool", () => {
    const state = threeSeatGame();
    masterPhase(state);
    seatOf(state, "Alice").hand = [{ id: "mc", name: "Mob Connections" }, { id: "mc2", name: "Mob Connections" }];
    const engine = new VtesEngine(state, testRegistry);
    expect(playOption(engine, "Mob Connections")).toBeDefined();
    playMaster(engine, "Mob Connections");
    expect(seatOf(state, "Alice").permanents.some((p) => p.card.name === "Mob Connections")).toBe(true);
    expect(seatOf(state, "Alice").pool).toBe(10);
    masterPhase(state);
    const e2 = new VtesEngine(state, testRegistry);
    expect(playOption(e2, "Mob Connections")).toBeUndefined(); // unique
    minionPhase(state);
    const e3 = new VtesEngine(state, testRegistry);
    expect(playOption(e3, "Mob Connections")).toBeUndefined();
  });

  it("locks to give its controller's combatant 1 press, only usable to continue combat", () => {
    const state = threeSeatGame();
    state.seats[0]!.permanents.push({ card: { id: "mc1", name: "Mob Connections" }, locked: false, usedThisPhase: false, statics: {}, tags: [] });
    const engine = new VtesEngine(state, testRegistry);
    const early: string[] = [];
    runTrace(engine, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // announce
      ["Alice", "pass"],
      ["Bob", "block:W"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // → combat
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // before range
      ["Alice", "pass"], ["Bob", "pass"], // range
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"], // before strikes
      ["Alice", "strike:hand"], ["Bob", "strike:hand"],
    ]);
    // Before the press step it must not be offered.
    for (let i = 0; i < 10; i++) {
      const dp = engine.decision();
      if (!dp) break;
      if (dp.options.some((o) => o.id === "ability:Mob Connections:mc1:press")) {
        early.push("ability:Mob Connections:mc1:press");
        break;
      }
      expect(dp.options.some((o) => o.id.includes("Mob Connections"))).toBe(false);
      defaultChoice(engine, dp);
    }
    expect(early).toEqual(["ability:Mob Connections:mc1:press"]);
    engine.choose("ability:Mob Connections:mc1:press");
    expect(state.seats[0]!.permanents[0]!.locked).toBe(true);
    const dp = engine.decision()!;
    expect(dp.window).toBe("combat.press");
    expect(dp.options.some((o) => o.id === "press:continue")).toBe(true);
    // The grant is continue-only: it cannot be cashed to end combat.
    expect(dp.options.some((o) => o.id === "press:end")).toBe(false);
    engine.choose("press:continue");
    expect(state.frames.some((f) => f.kind === "combat")).toBe(true);
  });

  it("gives the press to the controller's blocking minion when that side is opposing", () => {
    const state = threeSeatGame();
    state.seats[1]!.permanents.push({ card: { id: "mc2", name: "Mob Connections" }, locked: false, usedThisPhase: false, statics: {}, tags: [] });
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("bleed:V1");
    let gave = false;
    for (let i = 0; i < 160; i++) {
      const dp = engine.decision();
      if (!dp) break;
      const opts = dp.options.map((o) => o.id);
      if (opts.includes("block:W")) {
        engine.choose("block:W");
        continue;
      }
      if (dp.window === "combat.press" && dp.seat === "Bob") {
        const ability = opts.find((o) => o.startsWith("ability:Mob Connections:mc2:press"));
        if (ability) {
          engine.choose(ability);
          gave = true;
          const next = engine.decision()!;
          expect(next.seat).toBe("Bob");
          expect(next.options.some((o) => o.id === "press:continue")).toBe(true);
          break;
        }
      }
      if (dp.window === "turn.minion" && state.frames.length === 1) break;
      defaultChoice(engine, dp);
    }
    expect(gave).toBe(true);
    expect(state.seats[1]!.permanents[0]!.locked).toBe(true);
  });

  it("the granted press is only usable to continue combat — it cannot cancel a continue to end combat", () => {
    const state = threeSeatGame();
    state.seats[1]!.permanents.push({ card: { id: "mc3", name: "Mob Connections" }, locked: false, usedThisPhase: false, statics: {}, tags: [] });
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("bleed:V1");
    let injected = false;
    let used = false;
    for (let i = 0; i < 200; i++) {
      const dp = engine.decision();
      if (!dp) break;
      const opts = dp.options.map((o) => o.id);
      if (!injected) {
        const cf = state.frames.find((f) => f.kind === "combat");
        if (cf && cf.kind === "combat") {
          cf.presses.acting += 1; // Alice can press to continue
          injected = true;
        }
      }
      if (opts.includes("block:W")) {
        engine.choose("block:W");
        continue;
      }
      if (dp.window === "combat.press" && dp.seat === "Alice" && opts.includes("press:continue")) {
        engine.choose("press:continue");
        continue;
      }
      if (dp.window === "combat.press" && dp.seat === "Bob") {
        const ability = opts.find((o) => o.startsWith("ability:Mob Connections:mc3:press"));
        if (ability) {
          engine.choose(ability);
          used = true;
          const next = engine.decision()!;
          expect(next.window).toBe("combat.press");
          // Continue-only credit: it cannot be cashed to end the combat
          // that the acting side already pressed to continue.
          expect(next.options.some((o) => o.id === "press:end")).toBe(false);
          break;
        }
      }
      if (dp.window === "turn.minion" && state.frames.length === 1) break;
      defaultChoice(engine, dp);
    }
    expect(injected).toBe(true);
    expect(used).toBe(true);
    expect(state.eventLog.some((e) => e.type === "CombatEnded")).toBe(false);
  });

  it("a locked Mob Connections offers no press", () => {
    const state = threeSeatGame();
    state.seats[0]!.permanents.push({ card: { id: "mc1", name: "Mob Connections" }, locked: true, usedThisPhase: false, statics: {}, tags: [] });
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("bleed:V1");
    const seen: string[] = [];
    for (let i = 0; i < 160; i++) {
      const dp = engine.decision();
      if (!dp) break;
      const opts = dp.options.map((o) => o.id);
      seen.push(...opts);
      expect(opts.some((x) => x.startsWith("ability:Mob Connections"))).toBe(false);
      if (dp.window === "turn.minion" && state.frames.length === 1 && state.eventLog.some((e) => e.type === "ActionResolved")) break;
      if (opts.includes("block:W")) engine.choose("block:W");
      else defaultChoice(engine, dp);
    }
    expect(state.eventLog.some((e) => e.type === "CombatBegan")).toBe(true);
    expect(seen.some((x) => x.startsWith("ability:Mob Connections"))).toBe(false);
  });

  it("is not offered when the controller has no minion in the combat", () => {
    const state = threeSeatGame();
    minionPhase(state, "Bob");
    // Alice owns Mob Connections; the combat is Bob vs Carol.
    state.seats[0]!.permanents.push({ card: { id: "mc1", name: "Mob Connections" }, locked: false, usedThisPhase: false, statics: {}, tags: [] });
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("bleed:W");
    let blocked = false;
    let fought = false;
    for (let i = 0; i < 180; i++) {
      const dp = engine.decision();
      if (!dp) break;
      const opts = dp.options.map((o) => o.id);
      expect(opts.some((x) => x.startsWith("ability:Mob Connections"))).toBe(false);
      if (state.frames.some((f) => f.kind === "combat")) fought = true;
      if (dp.window === "turn.minion" && state.frames.length === 1) break;
      if (!blocked && opts.includes("block:N")) {
        engine.choose("block:N");
        blocked = true;
        continue;
      }
      defaultChoice(engine, dp);
    }
    expect(blocked).toBe(true);
    expect(fought).toBe(true);
  });

  it("any minion (ally included) may burn it as a Ⓓ action; locked minions may not", () => {
    const state = threeSeatGame();
    minionPhase(state, "Bob");
    seatOf(state, "Alice").permanents.push({
      card: { id: "mc1", name: "Mob Connections" },
      locked: false,
      usedThisPhase: false,
      statics: {},
      tags: [],
    });
    seatOf(state, "Bob").minions = [
      makeMinion("W", "Bob", { clan: "Toreador" }),
      makeAlly("A", "Bob", 2),
      makeMinion("M", "Bob", { locked: true }),
    ];
    const engine = new VtesEngine(state, testRegistry);
    const opts = engine.decision()!.options.map((o) => o.id);
    expect(opts).toContain("act:Mob Connections:mc1:burn:W");
    expect(opts).toContain("act:Mob Connections:mc1:burn:A"); // "Minions", not only vampires
    expect(opts).not.toContain("act:Mob Connections:mc1:burn:M"); // locked cannot act
    engine.choose("act:Mob Connections:mc1:burn:W");
    // Announce it: a directed action against the card's controller.
    let announced = false;
    for (let i = 0; i < 10 && !announced; i++) {
      const ev = state.eventLog.find((e) => e.type === "ActionAnnounced");
      if (ev && ev.type === "ActionAnnounced") {
        expect(ev.directed).toBe(true);
        expect(ev.targetPermanent).toBe("mc1");
        announced = true;
        break;
      }
      const dp = engine.decision();
      if (!dp) break;
      defaultChoice(engine, dp);
    }
    expect(announced).toBe(true);
    driveWhile(engine, () => null, (d) => d.window === "turn.minion" && state.frames.length === 1, 120);
    expect(seatOf(state, "Alice").permanents.some((p) => p.card.name === "Mob Connections")).toBe(false);
  });
});

// ===========================================================================
// Monster (101242)
// ===========================================================================

describe("Monster (101242)", () => {
  it("plays only on a ready own vampire and a vampire can have only one archetype", () => {
    const state = threeSeatGame();
    masterPhase(state);
    const alice = seatOf(state, "Alice");
    alice.hand = [{ id: "mon", name: "Monster" }, { id: "dab", name: "Dabbler" }];
    const v1 = find(state, "V1");
    v1.inTorpor = true;
    alice.minions.push(makeAlly("A1", "Alice", 2));
    const engine = new VtesEngine(state, testRegistry);
    const targetOf = (o: any) => o.params?.target as string | undefined;
    const mon = (e: VtesEngine) =>
      e.decision()!.options.filter((o) => o.kind === "playCard" && o.name === "Monster");
    expect(mon(engine).some((o) => targetOf(o) === "V1")).toBe(false); // torpid: needs a ready vampire
    expect(mon(engine).some((o) => targetOf(o) === "A1")).toBe(false); // ally is not a vampire
    v1.inTorpor = false;
    const e2 = new VtesEngine(state, testRegistry);
    expect(mon(e2).some((o) => targetOf(o) === "V1")).toBe(true); // ready, own

    // Dabbler on V1 makes V1 ineligible for Monster (one archetype).
    playMaster(e2, "Dabbler", (o) => targetOf(o) === "V1");
    alice.minions.push(makeMinion("V2", "Alice"));
    masterPhase(state);
    const e3 = new VtesEngine(state, testRegistry);
    const mopts = mon(e3);
    expect(mopts.some((o) => targetOf(o) === "V1")).toBe(false);
    expect(mopts.some((o) => targetOf(o) === "V2")).toBe(true);
    playMaster(e3, "Monster", (o) => targetOf(o) === "V2");
    expect(find(state, "V2").attached.some((p) => p.card.name === "Monster")).toBe(true);
  });

  /** Alice's V1 (strength 3) bleeds; Bob's W (0 strength, 1 blood) blocks
   *  and goes to torpor, leaving V1 locked with blood >= 1. Returns the
   *  engine at the first after-resolution/press step. */
  function monsterCombat(
    over: {
      v1Blood?: number;
      v1Locked?: boolean;
      wStrength?: number;
      wBlood?: number;
      monsterOn?: string;
      withMonster?: boolean;
      hand?: Array<[string, string]>;
    } = {},
  ): { state: GameState; engine: VtesEngine } {
    const state = threeSeatGame();
    minionPhase(state);
    const v1 = find(state, "V1");
    Object.assign(v1, { strength: 3, blood: over.v1Blood ?? 3, capacity: 8, disciplines: { ...v1.disciplines } });
    const w = find(state, "W");
    Object.assign(w, { strength: over.wStrength ?? 0, blood: over.wBlood ?? 1 });
    const target = find(state, over.monsterOn ?? "V1");
    if (over.withMonster !== false) target.attached.push(archetype("Monster", "mon1"));
    if (over.hand) seatOf(state, "Alice").hand = over.hand.map(([id, name]) => ({ id, name }));
    else seatOf(state, "Alice").hand = [];
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  /** Drive one bleed+block combat to its end; returns the options seen. */
  function playMonsterCombat(engine: VtesEngine, state: GameState, stop?: (id: string) => boolean): string[] {
    const seen: string[] = [];
    engine.choose("bleed:V1");
    for (let i = 0; i < 220; i++) {
      const dp = engine.decision();
      if (!dp) break;
      const opts = dp.options.map((o) => o.id);
      seen.push(...opts);
      if (stop) {
        const hit = opts.find(stop);
        if (hit) return seen;
      }
      if (opts.includes("block:W")) {
        engine.choose("block:W");
        continue;
      }
      defaultChoice(engine, dp);
      if (dp.window === "turn.minion" && state.frames.length === 1 && i > 5) break;
    }
    return seen;
  }

  it("ANK 20180719-4 (G00014): once each turn means once during each player's turn — burns 1 blood to unlock after combat when the opposing minion is not ready", () => {
    const { state, engine } = monsterCombat({ v1Blood: 3 });
    engine.choose("bleed:V1");
    // Get through block and combat, then take the Monster option when offered.
    let took = false;
    let early = false;
    for (let i = 0; i < 260; i++) {
      const dp = engine.decision();
      if (!dp) break;
      const opts = dp.options.map((o) => o.id);
      const mon = dp.options.find((o) => o.id.startsWith("ability:Monster:"));
      if (mon) {
        expect(dp.window).toBe("action.afterResolution");
        expect(find(state, "W").inTorpor).toBe(true);
        engine.choose(mon.id);
        took = true;
        break;
      }
      if (state.frames.some((f) => f.kind === "combat") && opts.some((x) => x.startsWith("ability:Monster"))) early = true;
      if (opts.includes("block:W")) engine.choose("block:W");
      else defaultChoice(engine, dp);
    }
    expect(took).toBe(true);
    expect(early).toBe(false);
    expect(find(state, "V1").locked).toBe(false);
    expect(find(state, "V1").blood).toBe(2);
    expect(find(state, "V1").attached[0]!.usedThisTurn).toBe(true);

    // Finish the after-resolution window, then take a second action this
    // turn: Monster has already been used once this turn and is not offered.
    driveWhile(engine, () => null, (d) => d.window === "turn.minion" && state.frames.length === 1, 120);
    Object.assign(find(state, "M"), { strength: 0, blood: 1, locked: false });
    seatOf(state, "Alice").hand = [{ id: "br", name: "Bum's Rush" }];
    const br = engine
      .decision()!
      .options.find((o) => o.kind === "playCard" && o.name === "Bum's Rush");
    expect(br, ids(engine).join(", ")).toBeDefined();
    engine.choose(br!.id);
    let secondOffer = false;
    let combat2 = false;
    for (let i = 0; i < 260; i++) {
      const dp = engine.decision();
      if (!dp) break;
      if (dp.options.some((o) => o.id.startsWith("ability:Monster"))) secondOffer = true;
      if (state.frames.some((f) => f.kind === "combat")) combat2 = true;
      if (dp.window === "turn.minion" && state.frames.length === 1 && combat2) break;
      if (dp.options.some((o) => o.id === "strike:hand")) engine.choose("strike:hand");
      else defaultChoice(engine, dp);
    }
    expect(combat2).toBe(true);
    expect(find(state, "M").inTorpor).toBe(true);
    expect(secondOffer).toBe(false);
    // The latch clears when the next player's turn begins.
    engine.emit({ type: "TurnBegan", seat: "Bob", turnNumber: 2 });
    expect(find(state, "V1").attached[0]!.usedThisTurn).toBe(false);
  });

  it("requires the opposing minion to be not ready, the bearer locked with blood, and a combat involving it", () => {
    // Opposing minion still ready (survives the strike): no offer.
    {
      const { state, engine } = monsterCombat({ v1Blood: 3, wBlood: 4 });
      const seen = playMonsterCombat(engine, state);
      expect(find(state, "W").inTorpor).toBe(false);
      expect(seen.some((x) => x.startsWith("ability:Monster"))).toBe(false);
    }
    // Bearer has no blood to burn: V1 starts with 1 blood, W's hand strike
    // deals the last point while V1 sends W to torpor; no Monster offer.
    {
      const { state, engine } = monsterCombat({
        v1Blood: 1,
        wStrength: 1,
        wBlood: 1,
      });
      const seen = playMonsterCombat(engine, state);
      expect(find(state, "W").inTorpor).toBe(true);
      expect(find(state, "V1").blood).toBe(0);
      expect(seen.some((x) => x.startsWith("ability:Monster"))).toBe(false);
    }
    // The combat did not involve the bearer: Monster on V2 offers nothing.
    {
      const state = threeSeatGame();
      minionPhase(state);
      const v1 = find(state, "V1");
      Object.assign(v1, { strength: 3, blood: 3, capacity: 8 });
      const v2 = makeMinion("V2", "Alice");
      v2.locked = true; // locked, so only the "involving this vampire" guard stops an offer
      v2.attached.push(archetype("Monster", "mon2"));
      state.seats[0]!.minions.push(v2);
      Object.assign(find(state, "W"), { strength: 0, blood: 1 });
      seatOf(state, "Alice").hand = [];
      const e = new VtesEngine(state, testRegistry);
      const seen = playMonsterCombat(e, state);
      expect(find(state, "W").inTorpor).toBe(true);
      expect(seen.some((x) => x.startsWith("ability:Monster"))).toBe(false);
    }
  });

  it("ANK 20230314: is used after combat effectively ends and can be ordered with other cards played after combat", () => {
    for (const order of ["zephyr-first", "monster-first"] as const) {
      const state = threeSeatGame();
      minionPhase(state);
      const v1 = find(state, "V1");
      Object.assign(v1, {
        strength: 3,
        blood: 3,
        capacity: 8,
        disciplines: { cel: "basic" },
      });
      v1.attached.push(archetype("Monster", "mon1"));
      Object.assign(find(state, "W"), { strength: 0, blood: 1 });
      seatOf(state, "Alice").hand = [{ id: "z", name: "Zephyr" }];
      const engine = new VtesEngine(state, testRegistry);
      engine.choose("bleed:V1");
      // Walk to the after-resolution window; both Monster and Zephyr are
      // offered at the same decision point.
      let dp: DecisionPoint | undefined;
      for (let i = 0; i < 260; i++) {
        const d = engine.decision();
        if (!d) break;
        const opts = d.options.map((o) => o.id);
        if (
          d.seat === "Alice" &&
          opts.some((o) => o.startsWith("ability:Monster")) &&
          opts.some((o) => o.startsWith("play:Zephyr:basic"))
        ) {
          dp = d;
          break;
        }
        if (opts.includes("block:W")) engine.choose("block:W");
        else defaultChoice(engine, d);
      }
      expect(dp, `both options offered for ${order}`).toBeDefined();
      expect(dp!.window).toBe("action.afterResolution");
      expect(state.frames.some((f) => f.kind === "combat")).toBe(false);
      const monId = dp!.options.find((o) => o.id.startsWith("ability:Monster"))!.id;
      const zephId = dp!.options.find((o) => o.id.startsWith("play:Zephyr:basic"))!.id;
      if (order === "zephyr-first") {
        engine.choose(zephId);
        // Zephyr schedules an end-of-turn unlock and does not unlock now;
        // Monster is still offered.
        expect(find(state, "V1").locked).toBe(true);
        const next = driveTo(engine, "Alice", "ability:Monster");
        engine.choose(next.id);
        expect(find(state, "V1").locked).toBe(false);
        expect(find(state, "V1").blood).toBe(2);
      } else {
        engine.choose(monId);
        expect(find(state, "V1").locked).toBe(false);
        // Playing Monster reopened the cycle: Zephyr is still playable.
        const z = driveTo(engine, "Alice", "play:Zephyr:basic");
        engine.choose(z.id);
        expect(state.eventLog.some((e) => e.type === "CardPlayed" && e.name === "Zephyr")).toBe(true);
      }
    }
  });

  it("ANK 20210309-3 (G00161): the controller can decline Monster's optional trigger", () => {
    const { state, engine } = monsterCombat({ v1Blood: 3 });
    engine.choose("bleed:V1");
    let declined = false;
    for (let i = 0; i < 260; i++) {
      const dp = engine.decision();
      if (!dp) break;
      const opts = dp.options.map((o) => o.id);
      if (opts.some((o) => o.startsWith("ability:Monster"))) {
        expect(dp.window).toBe("action.afterResolution");
        expect(opts).toContain("pass");
        expect(find(state, "V1").locked).toBe(true);
        engine.choose("pass");
        declined = true;
        break;
      }
      if (opts.includes("block:W")) engine.choose("block:W");
      else defaultChoice(engine, dp);
    }
    expect(declined).toBe(true);
    driveWhile(engine, () => null, (d) => d.window === "turn.minion" && state.frames.length === 1, 120);
    expect(find(state, "V1").locked).toBe(true);
    expect(find(state, "V1").blood).toBe(3);
    expect(find(state, "V1").attached[0]!.usedThisTurn ?? false).toBe(false);
  });

  it("is not offered after Freak Drive already unlocked the bearer (needs a locked vampire to unlock)", () => {
    const state = threeSeatGame();
    minionPhase(state);
    const v1 = find(state, "V1");
    Object.assign(v1, { strength: 3, blood: 4, capacity: 8, disciplines: { for: "superior" } });
    v1.attached.push(archetype("Monster", "mon1"));
    Object.assign(find(state, "W"), { strength: 0, blood: 1 });
    seatOf(state, "Alice").hand = [{ id: "fd", name: "Freak Drive" }];
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("bleed:V1");
    let afterFd = false;
    const postFd: string[] = [];
    for (let i = 0; i < 260; i++) {
      const dp = engine.decision();
      if (!dp) break;
      const opts = dp.options.map((o) => o.id);
      if (afterFd) postFd.push(...opts);
      const fd = opts.find((x) => x.startsWith("play:Freak Drive:superior"));
      if (!afterFd && dp.seat === "Alice" && fd) {
        // Both Monster and Freak Drive are offered in the same window.
        expect(opts.some((x) => x.startsWith("ability:Monster"))).toBe(true);
        engine.choose(fd);
        afterFd = true;
        continue;
      }
      if (dp.window === "turn.minion" && state.frames.length === 1) break;
      if (opts.includes("block:W")) engine.choose("block:W");
      else defaultChoice(engine, dp);
    }
    expect(afterFd).toBe(true);
    expect(find(state, "V1").locked).toBe(false);
    expect(find(state, "V1").blood).toBe(3);
    // After Freak Drive unlocked the bearer, Monster is no longer offered.
    expect(postFd.some((x) => x.startsWith("ability:Monster"))).toBe(false);
  });
});

// ===========================================================================
// Kumpania (101068)
// ===========================================================================

describe("Kumpania (101068)", () => {
  it("plays for 1 pool in the master phase, is unique, and needs a ready Ravnos", () => {
    const state = threeSeatGame();
    masterPhase(state);
    const alice = seatOf(state, "Alice");
    alice.hand = [{ id: "k", name: "Kumpania" }, { id: "k2", name: "Kumpania" }];
    const v = find(state, "V1");
    v.clan = "Ventrue";
    find(state, "W").clan = "Ravnos";
    const e0 = new VtesEngine(state, testRegistry);
    expect(playOption(e0, "Kumpania")).toBeUndefined();
    v.clan = "Ravnos";
    v.inTorpor = true;
    const e1 = new VtesEngine(state, testRegistry);
    expect(playOption(e1, "Kumpania")).toBeUndefined();
    v.inTorpor = false;
    const engine = new VtesEngine(state, testRegistry);
    expect(playOption(engine, "Kumpania")).toBeDefined();
    playMaster(engine, "Kumpania");
    expect(seatOf(state, "Alice").pool).toBe(9);
    const entry = seatOf(state, "Alice").permanents.find((p) => p.card.name === "Kumpania")!;
    expect(entry.tags).not.toContain("location"); // "Unique. Put this card in play." — not a location
    // Unique: second copy not offered.
    masterPhase(state);
    const e2 = new VtesEngine(state, testRegistry);
    expect(playOption(e2, "Kumpania")).toBeUndefined();
  });

  it("locks to give a controlled Ravnos with capacity 5+ +1 intercept, only when needed", () => {
    const state = threeSeatGame();
    masterPhase(state, "Bob");
    seatOf(state, "Bob").hand = [{ id: "k", name: "Kumpania" }];
    const w = find(state, "W");
    Object.assign(w, { clan: "Ravnos", capacity: 5, blood: 3 });
    find(state, "M").clan = "Ventrue";
    const e0 = new VtesEngine(state, testRegistry);
    playMaster(e0, "Kumpania");
    minionPhase(state, "Alice");
    // A +2-stealth action (Preternatural Strength), so +1 intercept does not
    // satisfy p. 26's "only when needed": after the lock is paid the card is
    // still locked and must not be offered again.
    Object.assign(find(state, "V1"), { disciplines: { pot: "basic" }, blood: 3 });
    seatOf(state, "Alice").hand = [{ id: "ps", name: "Preternatural Strength" }];
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("play:Preternatural Strength:basic:V1:ps");
    // Pass the as-played window and reach Bob's block declaration.
    let blockedCandidate = false;
    for (let i = 0; i < 160; i++) {
      const dp = engine.decision();
      if (!dp) break;
      const opts = dp.options.map((o) => o.id);
      if (opts.includes("block:W")) {
        engine.choose("block:W");
        blockedCandidate = true;
        break;
      }
      defaultChoice(engine, dp);
    }
    expect(blockedCandidate).toBe(true);
    // The acting seat is asked first inside the attempt, then Bob's option.
    let used = false;
    const seen: string[] = [];
    for (let i = 0; i < 80; i++) {
      const dp = engine.decision();
      if (!dp) break;
      const opts = dp.options.map((o) => o.id);
      seen.push(...opts);
      const entry = seatOf(state, "Bob").permanents.find((p) => p.card.name === "Kumpania")!;
      if (!used) {
        const ability = dp.options.find((o) => o.id.startsWith("ability:Kumpania"));
        if (ability) {
          expect(find(state, "W").name).toBe("W");
          engine.choose(ability.id);
          used = true;
          expect(entry.locked).toBe(true);
          const im = state.eventLog.find((e) => e.type === "InterceptModified" && e.minion === "W");
          expect(im && im.type === "InterceptModified" ? im.delta : null).toBe(1);
          continue;
        }
      } else {
        // While the block attempt is still open, the locked card is never
        // offered again (intercept is still needed: stealth 2 vs 1).
        expect(opts.some((x) => x.startsWith("ability:Kumpania"))).toBe(false);
      }
      if (!state.frames.some((f) => f.kind === "blockAttempt")) break;
      defaultChoice(engine, dp);
    }
    expect(used).toBe(true);
    expect(seen.length).toBeGreaterThan(0);
  });

  it("does not give +1 intercept to another Methuselah's Ravnos or below capacity 5", () => {
    // Alice owns Kumpania; Bob's Ravnos attempts to block Alice's hunt.
    const state = threeSeatGame();
    state.seats[0]!.permanents.push({ card: { id: "k1", name: "Kumpania" }, locked: false, usedThisPhase: false, statics: {}, tags: [] });
    Object.assign(find(state, "M"), { clan: "Ravnos", capacity: 5 });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "hunt:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"],
      ["Bob", "block:M"],
    ]);
    // Alice (acting, and owner of Kumpania) is asked first inside the block
    // attempt window: her location must not help Bob's Ravnos.
    for (let i = 0; i < 8; i++) {
      const d = engine.decision();
      if (!d) break;
      expect(d.options.some((o) => o.id.startsWith("ability:Kumpania"))).toBe(false);
      if (!state.frames.some((f) => f.kind === "blockAttempt")) break;
      defaultChoice(engine, d);
    }
    // Below capacity 5: Bob's own Kumpania is not offered either.
    const s2 = threeSeatGame();
    Object.assign(find(s2, "M"), { clan: "Ravnos", capacity: 4 });
    s2.seats[1]!.permanents.push(loc("k2", "Kumpania"));
    const e2 = new VtesEngine(s2, testRegistry);
    runTrace(e2, [
      ["Alice", "hunt:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"],
      ["Bob", "block:M"],
      ["Alice", "pass"],
    ]);
    const d2 = e2.decision()!;
    expect(d2.options.some((o) => o.id.startsWith("ability:Kumpania"))).toBe(false);
  });

  it("is not a location: Rewilding cannot burn it, only actual locations", () => {
    const state = threeSeatGame();
    masterPhase(state, "Bob");
    find(state, "W").clan = "Ravnos";
    find(state, "W").capacity = 5;
    seatOf(state, "Bob").hand = [{ id: "k1", name: "Kumpania" }];
    const e0 = new VtesEngine(state, testRegistry);
    playMaster(e0, "Kumpania");
    // Bob also has an actual location; Alice's Gangrel tries to burn one.
    seatOf(state, "Bob").permanents.push({
      card: { id: "rc1", name: "Ravnos Carnival" },
      locked: false,
      usedThisPhase: false,
      statics: {},
      tags: ["location", "Ravnos Carnival"],
      counters: 1,
    });
    minionPhase(state, "Alice");
    find(state, "V1").clan = "Gangrel";
    seatOf(state, "Alice").hand = [{ id: "rw", name: "Rewilding" }];
    const engine = new VtesEngine(state, testRegistry);
    const opts = engine
      .decision()!
      .options.filter((o) => o.kind === "playCard" && o.name === "Rewilding")
      .map((o) => o.id);
    expect(opts.some((o) => o.includes("k1"))).toBe(false);
    expect(opts.some((o) => o.includes("rc1"))).toBe(true);
  });
});

// ===========================================================================
// Ravnos Cache (101552)
// ===========================================================================

describe("Ravnos Cache (101552)", () => {
  function cachePlayed(): { state: GameState; engine: VtesEngine } {
    const state = threeSeatGame();
    masterPhase(state);
    const alice = seatOf(state, "Alice");
    alice.hand = [{ id: "cache", name: "Ravnos Cache" }];
    find(state, "V1").clan = "Ravnos";
    const engine = new VtesEngine(state, testRegistry);
    playMaster(engine, "Ravnos Cache");
    return { state, engine };
  }

  it("plays in the master phase, costs 0 pool, requires a ready Ravnos, and is unique", () => {
    const state = threeSeatGame();
    masterPhase(state);
    const alice = seatOf(state, "Alice");
    alice.hand = [{ id: "cache", name: "Ravnos Cache" }, { id: "cache2", name: "Ravnos Cache" }];
    find(state, "V1").clan = "Ventrue";
    find(state, "W").clan = "Ravnos";
    const e0 = new VtesEngine(state, testRegistry);
    expect(playOption(e0, "Ravnos Cache")).toBeUndefined();
    find(state, "V1").clan = "Ravnos";
    find(state, "V1").inTorpor = true;
    const e1 = new VtesEngine(state, testRegistry);
    expect(playOption(e1, "Ravnos Cache")).toBeUndefined();
    find(state, "V1").inTorpor = false;
    const engine = new VtesEngine(state, testRegistry);
    expect(playOption(engine, "Ravnos Cache")).toBeDefined();
    playMaster(engine, "Ravnos Cache");
    expect(seatOf(state, "Alice").pool).toBe(10); // cost 0
    const entry = seatOf(state, "Alice").permanents.find((p) => p.card.name === "Ravnos Cache")!;
    expect(entry.tags).toContain("location");
    expect(entry.counters).toBe(0);
    expect(entry.costSource).toEqual({ pays: ["blood", "pool"], for: "equipment", locks: true });
    masterPhase(state);
    const e2 = new VtesEngine(state, testRegistry);
    expect(playOption(e2, "Ravnos Cache")).toBeUndefined();
  });

  function cacheInPlay(counters = 2, locked = false): GameState {
    const state = threeSeatGame();
    seatOf(state, "Alice").permanents.push({
      card: { id: "cache", name: "Ravnos Cache" },
      locked,
      usedThisPhase: false,
      statics: {},
      tags: ["location", "Ravnos Cache"],
      counters,
      costSource: { pays: ["blood", "pool"], for: "equipment", locks: true },
    });
    return state;
  }

  it("during your master phase moves 1 pool for 2 counters once per phase, and cannot spend the last pool", () => {
    const state = cacheInPlay(0);
    masterPhase(state);
    const engine = new VtesEngine(state, testRegistry);
    expect(seatOf(state, "Alice").pool).toBe(10);
    const id = driveTo(engine, "Alice", "ability:Ravnos Cache").id;
    engine.choose(id);
    const entry = seatOf(state, "Alice").permanents.find((p) => p.card.name === "Ravnos Cache")!;
    expect(entry.counters).toBe(2);
    expect(entry.usedThisPhase).toBe(true);
    expect(seatOf(state, "Alice").pool).toBe(9);
    expect(ids(engine).some((x) => x.startsWith("ability:Ravnos Cache"))).toBe(false);

    // Cannot move the last pool counter (would oust yourself).
    const s2 = cacheInPlay(0);
    masterPhase(s2);
    seatOf(s2, "Alice").pool = 1;
    const e2 = new VtesEngine(s2, testRegistry);
    expect(ids(e2).some((x) => x.startsWith("ability:Ravnos Cache"))).toBe(false);
    seatOf(s2, "Alice").pool = 2;
    const e3 = new VtesEngine(s2, testRegistry);
    expect(ids(e3).some((x) => x.startsWith("ability:Ravnos Cache"))).toBe(true);

    // Not offered outside your own master phase.
    const s3 = cacheInPlay(0);
    minionPhase(s3);
    const e4 = new VtesEngine(s3, testRegistry);
    expect(ids(e4).some((x) => x.startsWith("ability:Ravnos Cache"))).toBe(false);
    const s4 = cacheInPlay(0);
    masterPhase(s4, "Bob");
    const e5 = new VtesEngine(s4, testRegistry);
    expect(ids(e5).some((x) => x.startsWith("ability:Ravnos Cache"))).toBe(false);
  });

  it("RTR 19960112: counters pay the equipment's pool or blood cost, as appropriate", () => {
    // Pool-cost equipment (Ivory Bow: 1 pool), equipped by a non-Ravnos
    // minion you control.
    {
      const state = cacheInPlay(2);
      const alice = seatOf(state, "Alice");
      alice.minions.push(makeMinion("V2", "Alice"));
      alice.hand = [{ id: "bow", name: "Ivory Bow" }];
      const e = new VtesEngine(state, testRegistry);
      const dp = e.decision()!;
      const opt = dp.options.find(
        (o) => o.kind === "playCard" && o.name === "Ivory Bow" && o.minion === "V2" && o.id.includes("cache/0/1"),
      );
      expect(opt, dp.options.map((o) => o.id).join(", ")).toBeDefined();
      e.choose(opt!.id);
      driveWhile(e, () => null, (d) => d.window === "turn.minion" && state.frames.length === 1, 160);
      const cache = seatOf(state, "Alice").permanents.find((p) => p.card.name === "Ravnos Cache")!;
      expect(cache.counters).toBe(1);
      expect(cache.locked).toBe(true);
      expect(seatOf(state, "Alice").pool).toBe(10); // 1 pool paid by the counter
      expect(find(state, "V2").attached.some((p) => p.card.name === "Ivory Bow")).toBe(true);
    }
    // Blood-cost equipment (Baleful Doll: 1 blood).
    {
      const state = cacheInPlay(2);
      const alice = seatOf(state, "Alice");
      alice.minions.push(makeMinion("V2", "Alice"));
      alice.hand = [{ id: "doll", name: "Baleful Doll" }];
      const e = new VtesEngine(state, testRegistry);
      const dp = e.decision()!;
      const opt = dp.options.find(
        (o) => o.kind === "playCard" && o.name === "Baleful Doll" && o.minion === "V2" && o.id.includes("cache/1/0"),
      );
      expect(opt, dp.options.map((o) => o.id).join(", ")).toBeDefined();
      e.choose(opt!.id);
      driveWhile(e, () => null, (d) => d.window === "turn.minion" && state.frames.length === 1, 160);
      const cache = seatOf(state, "Alice").permanents.find((p) => p.card.name === "Ravnos Cache")!;
      expect(cache.counters).toBe(1);
      expect(find(state, "V2").blood).toBe(2); // the blood came from the counter, not the vampire
      expect(find(state, "V2").attached.some((p) => p.card.name === "Baleful Doll")).toBe(true);
    }
  });

  it("only minions you control may use its counters, only while unlocked", () => {
    const state = threeSeatGame();
    minionPhase(state, "Bob");
    seatOf(state, "Alice").permanents.push({
      card: { id: "cache", name: "Ravnos Cache" },
      locked: false,
      usedThisPhase: false,
      statics: {},
      tags: ["location", "Ravnos Cache"],
      counters: 2,
      costSource: { pays: ["blood", "pool"], for: "equipment", locks: true },
    });
    seatOf(state, "Bob").hand = [{ id: "doll", name: "Baleful Doll" }];
    find(state, "W").blood = 1;
    const e = new VtesEngine(state, testRegistry);
    const dp = e.decision()!;
    expect(dp.options.some((o) => o.kind === "playCard" && o.name === "Baleful Doll")).toBe(true);
    expect(dp.options.some((o) => o.id.includes("cache/"))).toBe(false);

    const s2 = threeSeatGame();
    s2.seats[0]!.permanents.push({
      card: { id: "cache", name: "Ravnos Cache" },
      locked: true,
      usedThisPhase: false,
      statics: {},
      tags: ["location", "Ravnos Cache"],
      counters: 2,
      costSource: { pays: ["blood", "pool"], for: "equipment", locks: true },
    });
    s2.seats[0]!.hand = [{ id: "doll", name: "Baleful Doll" }];
    const e2 = new VtesEngine(s2, testRegistry);
    expect(e2.decision()!.options.some((o) => o.id.includes("cache/"))).toBe(false);
  });

  it("does not pay for action cards (equipment only)", () => {
    const state = threeSeatGame();
    seatOf(state, "Alice").minions[0]!.clan = "Ravnos";
    seatOf(state, "Alice").minions[0]!.blood = 0; // cannot pay its own blood cost
    seatOf(state, "Alice").permanents.push({
      card: { id: "cache", name: "Ravnos Cache" },
      locked: false,
      usedThisPhase: false,
      statics: {},
      tags: ["location", "Ravnos Cache"],
      counters: 2,
      costSource: { pays: ["blood", "pool"], for: "equipment", locks: true },
    });
    seatOf(state, "Alice").hand = [{ id: "ps", name: "Preternatural Strength" }];
    seatOf(state, "Alice").minions[0]!.disciplines = { pot: "basic" };
    seatOf(state, "Alice").minions[0]!.blood = 1;
    const e = new VtesEngine(state, testRegistry);
    const dp = e.decision()!;
    expect(dp.options.some((o) => o.kind === "playCard" && o.name === "Preternatural Strength")).toBe(true);
    expect(dp.options.some((o) => o.kind === "playCard" && o.name === "Preternatural Strength" && o.id.includes("cache/"))).toBe(false);
  });
});

// ===========================================================================
// Ravnos Carnival (101553)
// ===========================================================================

describe("Ravnos Carnival (101553)", () => {
  const carnivalSource = {
    pays: ["blood" as const],
    for: "action" as const,
    clan: "Ravnos",
    burnWhenEmpty: true,
  };

  function withCarnival(counters: number, over: {
    blood?: number;
    disciplines?: Record<string, "basic" | "superior">;
    hand?: Array<[string, string]>;
    pool?: number;
    clan?: string;
    sect?: string;
  } = {}): GameState {
    const state = threeSeatGame();
    const v = find(state, "V1");
    Object.assign(v, {
      clan: over.clan ?? "Ravnos",
      blood: over.blood ?? 3,
      capacity: 8,
      disciplines: over.disciplines ?? { pot: "basic", pre: "basic" },
      sect: over.sect ?? v.sect,
    });
    if (over.pool !== undefined) seatOf(state, "Alice").pool = over.pool;
    seatOf(state, "Alice").permanents.push({
      card: { id: "rc", name: "Ravnos Carnival" },
      controller: "Alice",
      locked: false,
      usedThisPhase: false,
      statics: {},
      tags: ["location", "Ravnos Carnival"],
      counters,
      costSource: carnivalSource,
    });
    seatOf(state, "Alice").hand = (over.hand ?? []).map(([id, name]) => ({ id, name }));
    return state;
  }

  it("plays for 1 pool in the master phase, needs a ready Ravnos, is unique, and enters with 1 counter per Ravnos you control", () => {
    const state = threeSeatGame();
    masterPhase(state);
    const alice = seatOf(state, "Alice");
    alice.pool = 4;
    alice.hand = [{ id: "rc", name: "Ravnos Carnival" }, { id: "rc2", name: "Ravnos Carnival" }];
    const v1 = find(state, "V1");
    v1.clan = "Ravnos";
    v1.inTorpor = true;
    const e0 = new VtesEngine(state, testRegistry);
    expect(playOption(e0, "Ravnos Carnival")).toBeUndefined(); // no ready Ravnos (torpid does not count for the icon)
    v1.inTorpor = false;
    // A second (torpid) Ravnos you control still adds a counter; Bob's Ravnos does not.
    alice.minions.push(makeMinion("V2", "Alice", { clan: "Ravnos", inTorpor: true }));
    alice.minions.push(makeMinion("V3", "Alice", { clan: "Brujah" }));
    find(state, "W").clan = "Ravnos";
    const engine = new VtesEngine(state, testRegistry);
    expect(playOption(engine, "Ravnos Carnival")).toBeDefined();
    playMaster(engine, "Ravnos Carnival");
    const entry = alice.permanents.find((p) => p.card.name === "Ravnos Carnival")!;
    expect(entry.counters).toBe(2); // only Alice's Ravnos (ready + torpid)
    expect(entry.costSource).toEqual({
      pays: ["blood"],
      for: "action",
      clan: "Ravnos",
      burnWhenEmpty: true,
    });
    expect(alice.pool).toBe(3); // 4 - 1
    // Unique: second copy not offered; master phase only.
    masterPhase(state);
    const e2 = new VtesEngine(state, testRegistry);
    expect(playOption(e2, "Ravnos Carnival")).toBeUndefined();
    const sMinion = threeSeatGame();
    minionPhase(sMinion);
    find(sMinion, "V1").clan = "Ravnos";
    seatOf(sMinion, "Alice").hand = [{ id: "rc", name: "Ravnos Carnival" }];
    const eMinion = new VtesEngine(sMinion, testRegistry);
    expect(playOption(eMinion, "Ravnos Carnival")).toBeUndefined();
    // Never oust yourself: 1 pool is not enough to pay its 1-pool cost.
    const s2 = threeSeatGame();
    masterPhase(s2);
    find(s2, "V1").clan = "Ravnos";
    seatOf(s2, "Alice").pool = 1;
    seatOf(s2, "Alice").hand = [{ id: "rc", name: "Ravnos Carnival" }];
    const e3 = new VtesEngine(s2, testRegistry);
    expect(playOption(e3, "Ravnos Carnival")).toBeUndefined();
  });

  it("LSJ 20050408: a Ravnos with 1 blood can attempt a 2-blood action card when the Carnival can pay", () => {
    // Heart of the City costs 2 blood; V1 has only 1.
    const state = withCarnival(2, {
      blood: 1,
      disciplines: { pre: "basic" },
      hand: [["hc", "Heart of the City"]],
    });
    const engine = new VtesEngine(state, testRegistry);
    const dp = engine.decision()!;
    const opts = dp.options.filter((o) => o.kind === "playCard" && o.name === "Heart of the City");
    // Cannot afford it alone: no plain option.
    expect(opts.some((o) => !o.id.includes("rc/"))).toBe(false);
    expect(opts.some((o) => o.id.includes("rc/1/0"))).toBe(true);
    expect(opts.some((o) => o.id.includes("rc/2/0"))).toBe(true);
    const split = opts.find((o) => o.id.includes("rc/2/0"))!;
    engine.choose(split.id);
    driveWhile(
      engine,
      () => null,
      (d) => d.window === "turn.minion" && state.frames.length === 1 && state.eventLog.some((e) => e.type === "ActionResolved"),
      160,
    );
    expect(find(state, "V1").attached.some((p) => p.card.name === "Heart of the City")).toBe(true);
    // The Carnival paid the whole 2-blood cost and burned itself when emptied.
    expect(seatOf(state, "Alice").permanents.some((p) => p.card.name === "Ravnos Carnival")).toBe(false);
    expect(find(state, "V1").blood).toBe(1);
  });

  it("RTR 20111202: the number of counters used is announced as part of the action terms", () => {
    const state = withCarnival(2, {
      blood: 1,
      disciplines: { pre: "basic" },
      hand: [["hc", "Heart of the City"]],
    });
    const engine = new VtesEngine(state, testRegistry);
    const dp = engine.decision()!;
    const opts = dp.options.filter((o) => o.kind === "playCard" && o.name === "Heart of the City");
    // "Some or all": 1 counter + 1 blood, or both counters.
    expect(opts.some((o) => o.id.includes("rc/1/0"))).toBe(true);
    expect(opts.some((o) => o.id.includes("rc/2/0"))).toBe(true);
    const chosen = opts.find((o) => o.id.includes("rc/1/0"))!;
    engine.choose(chosen.id);
    // Pass the as-played window; the action is then announced with the
    // chosen split as part of its terms (before resolution).
    for (let i = 0; i < 8 && !state.frames.some((f) => f.kind === "action"); i++) {
      const d = engine.decision()!;
      if (d.window === "card.asPlayed") engine.choose("pass");
      else break;
    }
    const af = state.frames.find((f) => f.kind === "action") as ActionFrame;
    expect(af.costFromCards).toEqual([{ cardId: "rc", blood: 1, pool: 0 }]);
    // Finish the action: exactly the announced counter is spent, the rest
    // comes from the vampire.
    driveWhile(
      engine,
      () => null,
      (d) => d.window === "turn.minion" && state.frames.length === 1 && state.eventLog.some((e) => e.type === "ActionResolved"),
      160,
    );
    const rc = seatOf(state, "Alice").permanents.find((p) => p.card.name === "Ravnos Carnival")!;
    expect(rc.counters).toBe(1);
    expect(find(state, "V1").blood).toBe(0);
    expect(find(state, "V1").attached.some((p) => p.card.name === "Heart of the City")).toBe(true);
  });

  it("ANK 20180109: cannot pay for a cardless action (rescue) or an action provided by a card in play", () => {
    // LSJ 20070224: same ruling, asserted by this test.
    // (a) Cardless rescue: 2 blood, actor and/or victim only.
    {
      const state = withCarnival(2, { blood: 0 });
      const alice = seatOf(state, "Alice");
      alice.minions.push(
        makeMinion("T", "Alice", { inTorpor: true, blood: 0, capacity: 5 }),
      );
      const engine = new VtesEngine(state, testRegistry);
      expect(ids(engine).some((x) => x.startsWith("rescue:"))).toBe(false);
      // Positive control: with 2 blood on the actor, rescue is offered
      // (and the Carnival is untouched).
      find(state, "V1").blood = 2;
      const e2 = new VtesEngine(state, testRegistry);
      expect(ids(e2).some((x) => x.startsWith("rescue:"))).toBe(true);
      void engine;
    }
    // (b) An action provided by a card in play: Powerbase: Munich's burn
    // action costs 1 blood; an independent figures with 0 blood cannot pay,
    // and Carnival counters cannot cover it.
    {
      const state = withCarnival(2, { blood: 0, sect: "independent" });
      seatOf(state, "Bob").permanents.push({
        card: { id: "pm", name: "Powerbase: Munich" },
        locked: false,
        usedThisPhase: false,
        statics: {},
        tags: ["location"],
      });
      const engine = new VtesEngine(state, testRegistry);
      expect(ids(engine).some((x) => x.startsWith("act:Powerbase: Munich:pm:burn:V1"))).toBe(false);
      find(state, "V1").blood = 1;
      const e2 = new VtesEngine(state, testRegistry);
      expect(ids(e2).some((x) => x.startsWith("act:Powerbase: Munich:pm:burn:V1"))).toBe(true);
      void engine;
    }
  });

  it("counters pay blood costs of action cards only, never a pool cost", () => {
    const state = withCarnival(2, {
      blood: 3,
      hand: [["ar", "Aranthebes, The Immortal"]], // 1 pool action card
    });
    const engine = new VtesEngine(state, testRegistry);
    const opts = engine.decision()!.options.filter((o) => o.kind === "playCard" && o.name === "Aranthebes, The Immortal");
    expect(opts.length).toBeGreaterThan(0);
    expect(opts.some((o) => o.id.includes("rc/"))).toBe(false);
  });

  it("burns itself as soon as the last counter is spent", () => {
    const state = withCarnival(1, {
      blood: 3,
      disciplines: { pot: "basic" },
      hand: [["ps", "Preternatural Strength"]],
    });
    const engine = new VtesEngine(state, testRegistry);
    const split = engine.decision()!.options.find((o) => o.kind === "playCard" && o.name === "Preternatural Strength" && o.id.includes("rc/1/0"))!;
    engine.choose(split.id);
    driveWhile(
      engine,
      () => null,
      (d) => d.window === "turn.minion" && state.frames.length === 1 && state.eventLog.some((e) => e.type === "ActionResolved"),
      160,
    );
    expect(seatOf(state, "Alice").permanents.some((p) => p.card.name === "Ravnos Carnival")).toBe(false);
  });
});

// ===========================================================================
// Black Market Cache (102351)
// ===========================================================================

describe("Black Market Cache (102351)", () => {
  function bmcGame(library: Array<{ id: string; name: string }>): { state: GameState; engine: VtesEngine } {
    const state = threeSeatGame();
    masterPhase(state);
    seatOf(state, "Alice").minions[0]!.clan = "Ravnos";
    seatOf(state, "Alice").hand = [{ id: "bmc", name: "Black Market Cache" }];
    // The first card is drawn as the replacement draw for the master card.
    seatOf(state, "Alice").library = [
      { id: "fill1", name: "Conditioning" },
      { id: "fill2", name: "Conditioning" },
      ...library,
    ];
    return { state, engine: new VtesEngine(state, testRegistry) };
  }

  it("plays in the master phase, needs a ready Ravnos, is unique, and searches up to three non-unique equipment", () => {
    const state = threeSeatGame();
    masterPhase(state);
    const alice = seatOf(state, "Alice");
    alice.hand = [{ id: "bmc", name: "Black Market Cache" }, { id: "bmc2", name: "Black Market Cache" }];
    find(state, "V1").clan = "Ventrue";
    find(state, "W").clan = "Ravnos";
    const e0 = new VtesEngine(state, testRegistry);
    expect(playOption(e0, "Black Market Cache")).toBeUndefined();
    find(state, "V1").clan = "Ravnos";
    find(state, "V1").inTorpor = true;
    const e1 = new VtesEngine(state, testRegistry);
    expect(playOption(e1, "Black Market Cache")).toBeUndefined();
    find(state, "V1").inTorpor = false;
    const engine = new VtesEngine(state, testRegistry);
    expect(playOption(engine, "Black Market Cache")).toBeDefined();
    alice.library = [
      { id: "fill", name: "Conditioning" }, // replacement draw
      { id: "e1", name: ".44 Magnum" },
      { id: "e2", name: "Assault Rifle" },
      { id: "e3", name: "Flaming Candle" },
      { id: "e4", name: "Sword of Nuln" }, // unique: excluded
      { id: "n1", name: "Conditioning" }, // not equipment
    ];
    // A fresh engine with the library loaded.
    const e2 = new VtesEngine(state, testRegistry);
    playMaster(e2, "Black Market Cache");
    expect(seatOf(state, "Alice").pool).toBe(10);
    const entry = seatOf(state, "Alice").permanents.find((p) => p.card.name === "Black Market Cache")!;
    expect(entry.tags).toContain("location");
    const dp = e2.decision()!;
    const opts = dp.options.map((o) => o.id);
    expect(opts.some((x) => x.includes("searchStore:none"))).toBe(true);
    expect(opts.some((x) => x.includes("searchStore:e4"))).toBe(false); // unique equipment
    expect(opts.some((x) => x.includes("searchStore:n1"))).toBe(false); // not equipment
    // "Up to three": no combination of all three eligible? there are exactly
    // three eligible equipment, plus at most three chosen.
    expect(opts.some((x) => x.includes("searchStore:e1,e2,e3"))).toBe(true);
    // A fourth eligible equipment must not produce a 4-card option.
    const s2 = threeSeatGame();
    masterPhase(s2);
    find(s2, "V1").clan = "Ravnos";
    seatOf(s2, "Alice").hand = [{ id: "bmc", name: "Black Market Cache" }];
    seatOf(s2, "Alice").library = [
      { id: "fill", name: "Conditioning" }, // replacement draw
      { id: "f1", name: ".44 Magnum" },
      { id: "f2", name: "Assault Rifle" },
      { id: "f3", name: "Agate Talisman" },
      { id: "f4", name: "Flaming Candle" },
    ];
    const e3 = new VtesEngine(s2, testRegistry);
    playMaster(e3, "Black Market Cache");
    const opts3 = e3.decision()!.options.map((o) => o.id).filter((x) => x.includes("searchStore:"));
    expect(opts3.some((x) => x.includes("f1,f2,f3,f4"))).toBe(false);
    expect(opts3.length).toBe(15); // subsets up to 3 of 4 eligible + none
    for (const o of opts3) {
      const pick = o.split("searchStore:")[1]!;
      if (pick !== "none") expect(pick.split(",").length).toBeLessThanOrEqual(3);
    }
    // Unique: second copy not offered.
    masterPhase(state);
    const e4 = new VtesEngine(state, testRegistry);
    expect(playOption(e4, "Black Market Cache")).toBeUndefined();
  });

  it("shuffles even when finding nothing, stores face up/out of play, and burns when empty", () => {
    const { state, engine } = bmcGame([
      { id: "e1", name: ".44 Magnum" },
      { id: "e2", name: "Assault Rifle" },
    ]);
    playMaster(engine, "Black Market Cache");
    const dp = engine.decision()!;
    const none = dp.options.find((o) => o.id.endsWith("searchStore:none"))!;
    engine.choose(none.id);
    // Rulebook p. 14: must shuffle afterwards, found or not; no cards -> burn.
    expect(state.eventLog.some((e) => e.type === "LibraryShuffled")).toBe(true);
    expect(seatOf(state, "Alice").permanents.some((p) => p.card.name === "Black Market Cache")).toBe(false);

    // Take two cards: face up and out of play.
    const s2 = bmcGame([
      { id: "e1", name: ".44 Magnum" },
      { id: "e2", name: "Assault Rifle" },
    ]);
    playMaster(s2.engine, "Black Market Cache");
    const pick = s2.engine.decision()!.options.find((o) => o.id.endsWith("searchStore:e1,e2"))!;
    s2.engine.choose(pick.id);
    const entry = seatOf(s2.state, "Alice").permanents.find((p) => p.card.name === "Black Market Cache")!;
    expect(entry.stored?.map((c) => c.name)).toEqual([".44 Magnum", "Assault Rifle"]);
    expect(entry.storedFaceUp).toBe(true);
    // Both equipment cards left the library (only the spare filler remains).
    expect(seatOf(s2.state, "Alice").library.map((c) => c.id)).toEqual(["fill2"]);
    expect(s2.state.eventLog.some((e) => e.type === "LibraryShuffled")).toBe(true);
  });

  it("offers each stored card in place of a draw and burns when drained", () => {
    const { state, engine } = bmcGame([
      { id: "e1", name: ".44 Magnum" },
      { id: "e2", name: "Assault Rifle" },
    ]);
    playMaster(engine, "Black Market Cache");
    engine.choose(engine.decision()!.options.find((o) => o.id.endsWith("searchStore:e1,e2"))!.id);
    // Force a draw (replacement draw for an effect).
    engine.drawCards("Alice", 1);
    const dp = engine.decision()!;
    const opts = dp.options.map((o) => o.id);
    expect(opts).toContain("choice:Black Market Cache:bmc:drawFrom:e1");
    expect(opts).toContain("choice:Black Market Cache:bmc:drawFrom:e2");
    expect(opts).toContain("choice:Black Market Cache:bmc:drawFrom:library");
    engine.choose("choice:Black Market Cache:bmc:drawFrom:e1");
    expect(seatOf(state, "Alice").hand.some((c) => c.id === "e1")).toBe(true);
    // One card remains: not burned yet.
    expect(seatOf(state, "Alice").permanents.some((p) => p.card.name === "Black Market Cache")).toBe(true);
    engine.drawCards("Alice", 1);
    const dp2 = engine.decision()!;
    expect(dp2.options.map((o) => o.id)).toContain("choice:Black Market Cache:bmc:drawFrom:e2");
    engine.choose("choice:Black Market Cache:bmc:drawFrom:e2");
    expect(seatOf(state, "Alice").hand.some((c) => c.id === "e2")).toBe(true);
    expect(seatOf(state, "Alice").permanents.some((p) => p.card.name === "Black Market Cache")).toBe(false);
  });
});
