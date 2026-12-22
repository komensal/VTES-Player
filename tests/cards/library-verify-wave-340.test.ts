/**
 * Verification wave 340 — priority T2 G6 crypt vampires (Power and the Inner Voice):
 * 4.164 Aaradhya, The Callous Tyrant (201733)
 * 4.175 Concordia (201744)          — "Sabbat bishop."
 * 4.178 Damian (201747)
 * 4.191 Khin Aye (201760)
 * 4.193 Lika, The Purger (201762)   — "Sabbat."
 * 4.195 Lyyli Yösydän (201764)      — "Sabbat."
 * 4.197 Onkabetse, Arriviste (201766) — "Sabbat."
 * 4.200 Rasha Tarabzouni (201769)   — "Sabbat bishop."
 * 4.201 Rexton "Savage" Abernathy (201770)
 * 4.205 Suwira (201774)             — "Sabbat."
 *
 * Evidence: printed text in data/vtes-raw.json and `rules:lookup`
 * (only group rulings LSJ 20011022 G00027 / G00107 exist for these cards).
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine, handSizeOf } from "../../src/engine/index.ts";
import { buildHandlerRegistry } from "../../src/cards/effects/cards.ts";
import { importCryptCard } from "../../src/ui/cardinfo.ts";
import { makeAlly, makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const handlers = buildHandlerRegistry();

function asVampire(m: MinionState, cryptName: string): MinionState {
  const entry = handlers[cryptName]?.cryptEntry?.();
  if (!entry) throw new Error(`no crypt entry for ${cryptName}`);
  m.attached.push({
    card: { id: m.id, name: cryptName },
    controller: m.controller,
    owner: m.controller,
    locked: false,
    usedThisPhase: false,
    statics: entry.statics,
    tags: entry.tags,
  });
  return m;
}
function seat(state: GameState, id: string) {
  const s = state.seats.find((x) => x.id === id);
  if (!s) throw new Error(`no seat ${id}`);
  return s;
}
function optionIds(engine: VtesEngine): string[] {
  return engine.decision()?.options.map((o) => o.id) ?? [];
}
function walkTo(engine: VtesEngine, prefix: string, limit = 120): boolean {
  for (let i = 0; i < limit; i++) {
    const dp = engine.decision();
    if (!dp) return false;
    if (dp.options.some((o) => o.id.startsWith(prefix))) return true;
    const pick =
      dp.options.find((o) => o.id === "pass") ??
      dp.options.find((o) => o.id === "end") ??
      dp.options[0]!;
    runTrace(engine, [[dp.seat, pick.id]]);
  }
  return false;
}
function bleedFor(state: GameState): number {
  const engine = new VtesEngine(state, testRegistry);
  const before = seat(state, "Bob").pool;
  runTrace(engine, [["Alice", "bleed:V1"]]);
  for (let i = 0; i < 40 && engine.decision(); i++) {
    const dp = engine.decision()!;
    const pick = dp.options.find((o) => o.id === "pass") ?? dp.options[0]!;
    runTrace(engine, [[dp.seat, pick.id]]);
    if (state.eventLog.some((e) => e.type === "ActionResolved")) break;
  }
  return before - seat(state, "Bob").pool;
}

describe("wave 340 — printed card data", () => {
  const rows: Array<[number, number, string, string, string | null]> = [
    [201733, 10, "Ventrue", "sabbat", "cardinal"],
    [201744, 6, "Ventrue", "sabbat", "bishop"],
    [201747, 8, "Lasombra", "sabbat", "archbishop"],
    [201760, 7, "Ventrue", "sabbat", "priscus"],
    [201762, 3, "Lasombra", "sabbat", null],
    [201764, 5, "Lasombra", "sabbat", null],
    [201766, 4, "Brujah", "sabbat", null],
    [201769, 6, "Lasombra", "sabbat", "bishop"],
    [201770, 8, "Brujah", "sabbat", "archbishop"],
    [201774, 2, "Ventrue", "sabbat", null],
  ];
  for (const [id, cap, clan, sect, title] of rows) {
    it(`${id}: capacity ${cap}, ${clan}, ${sect}, title ${title}`, () => {
      const imp = importCryptCard(id);
      expect(imp.capacity).toBe(cap);
      expect(imp.clan).toBe(clan);
      expect(imp.sect).toBe(sect);
      expect(imp.title ?? null).toBe(title);
    });
  }
});

describe("wave 340 — vanilla Sabbat vampires print no ability", () => {
  const vanilla = [
    "Concordia (G6)",
    "Lika, The Purger (G6)",
    "Lyyli Yösydän (G6)",
    "Onkabetse, Arriviste (G6)",
    "Rasha Tarabzouni (G6)",
    "Suwira (G6)",
  ];
  for (const name of vanilla) {
    it(`${name}: no statics (bleed stays 1) and no extra tags`, () => {
      const entry = handlers[name]?.cryptEntry?.();
      expect(entry).toBeDefined();
      expect(entry!.statics.bleed ?? 0).toBe(0);
      expect(entry!.statics.handSize ?? 0).toBe(0);
      expect(entry!.statics.cannotBeBlockedBy).toBeUndefined();
      const state = threeSeatGame();
      asVampire(state.seats[0]!.minions[0]!, name);
      expect(bleedFor(state)).toBe(1); // control: a vanilla vampire bleeds for 1
    });
  }
});

describe("wave 340 — Damian: +1 bleed while you control a ready cardinal", () => {
  it("positive: a ready (unlocked) cardinal gives +1 bleed", () => {
    const s = threeSeatGame();
    asVampire(s.seats[0]!.minions[0]!, "Damian (G6)");
    s.seats[0]!.minions.push(makeMinion("V2", "Alice", { title: "cardinal" }));
    expect(bleedFor(s)).toBe(2);
  });
  it("positive: a LOCKED cardinal is still ready", () => {
    const s = threeSeatGame();
    asVampire(s.seats[0]!.minions[0]!, "Damian (G6)");
    s.seats[0]!.minions.push(makeMinion("V2", "Alice", { title: "cardinal", locked: true }));
    expect(bleedFor(s)).toBe(2);
  });
  it("negative: a torpid cardinal is not ready", () => {
    const s = threeSeatGame();
    asVampire(s.seats[0]!.minions[0]!, "Damian (G6)");
    s.seats[0]!.minions.push(makeMinion("V2", "Alice", { title: "cardinal", inTorpor: true }));
    expect(bleedFor(s)).toBe(1);
  });
  it("negative: another seat's cardinal does not count (you control)", () => {
    const s = threeSeatGame();
    asVampire(s.seats[0]!.minions[0]!, "Damian (G6)");
    s.seats[1]!.minions.push(makeMinion("V9", "Bob", { title: "cardinal" }));
    expect(bleedFor(s)).toBe(1);
  });
  it("negative: a non-cardinal title does not count", () => {
    const s = threeSeatGame();
    asVampire(s.seats[0]!.minions[0]!, "Damian (G6)");
    s.seats[0]!.minions.push(makeMinion("V2", "Alice", { title: "bishop" }));
    expect(bleedFor(s)).toBe(1);
  });
});

describe("wave 340 — Khin Aye: +1 hand size while your predator has more ready minions", () => {
  // Seating Alice → Bob → Carol: Alice's predator is Carol.
  function fixture() {
    const s = threeSeatGame();
    const k = asVampire(s.seats[0]!.minions[0]!, "Khin Aye (G6)");
    return { s, k, base: handSizeOf(s, "Alice") };
  }
  it("negative: predator has the same number of ready minions", () => {
    const { s, base } = fixture();
    expect(handSizeOf(s, "Alice")).toBe(base);
  });
  it("positive: predator has more ready minions", () => {
    const { s, base } = fixture();
    // Without Khin Aye the baseline for the same board:
    s.seats[2]!.minions.push(makeMinion("N2", "Carol"));
    expect(handSizeOf(s, "Alice")).toBe(base + 1);
  });
  it("negative: the predator's TORPID minion is not ready, so it does not count", () => {
    const { s, base } = fixture();
    s.seats[2]!.minions.push(makeMinion("N2", "Carol", { inTorpor: true }));
    expect(handSizeOf(s, "Alice")).toBe(base);
  });
  it("positive: the predator's locked minion is still ready", () => {
    const { s, base } = fixture();
    s.seats[2]!.minions.push(makeMinion("N2", "Carol", { locked: true }));
    expect(handSizeOf(s, "Alice")).toBe(base + 1);
  });
  it("LSJ 20011022 G00107: the passive applies even while Khin Aye is in torpor", () => {
    const { s, k, base } = fixture();
    s.seats[2]!.minions.push(makeMinion("N2", "Carol"));
    k.inTorpor = true;
    // Khin Aye is not ready, so Alice has 0 ready minions; the predator has 2.
    expect(handSizeOf(s, "Alice")).toBe(base + 1);
  });
});

describe("wave 340 — Rexton: allies and vampires with capacity 3 or less cannot block him", () => {
  function blockers(configure: (bob: GameState["seats"][number]) => void): string[] {
    const state = threeSeatGame();
    asVampire(state.seats[0]!.minions[0]!, 'Rexton "Savage" Abernathy (G6)');
    configure(state.seats[1]!);
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "bleed:V1"]]);
    walkTo(engine, "block:");
    return optionIds(engine).filter((o) => o.startsWith("block:"));
  }
  it("capacity 4 vampire CAN block (boundary, positive control)", () => {
    const ids = blockers((bob) => {
      bob.minions[0]!.capacity = 4;
      bob.minions[1]!.capacity = 4;
    });
    expect(ids).toContain("block:W");
  });
  it("capacity 3 vampire cannot block, capacity 4 can (boundary)", () => {
    const ids = blockers((bob) => {
      bob.minions[0]!.capacity = 4;
      bob.minions[1]!.capacity = 3;
    });
    expect(ids).toContain("block:W");
    expect(ids).not.toContain("block:M");
  });
  it("an ally cannot block regardless of its capacity", () => {
    const ids = blockers((bob) => {
      bob.minions[0]!.capacity = 8;
      bob.minions[1]!.capacity = 8;
      bob.minions.push(makeAlly("AL", "Bob", 8, { name: "Underbridge Stray" }));
    });
    expect(ids).toContain("block:W");
    expect(ids).not.toContain("block:AL");
  });
  it("the bar does not apply to other vampires' actions (a plain vampire bleeding is blocked by a capacity-3 vampire)", () => {
    const state = threeSeatGame();
    state.seats[1]!.minions[0]!.capacity = 3;
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "bleed:V1"]]);
    walkTo(engine, "block:");
    expect(optionIds(engine)).toContain("block:W");
  });
  // LSJ 20011022 G00107: not applicable — a torpid Rexton cannot perform an
  // action, so there is nothing for the bar to apply to.
});

describe("wave 340 — Aaradhya: can unlock after a successful political action", () => {
  // LSJ 20011022 G00027: not applicable — a torpid Aaradhya cannot perform
  // the political action the unlock follows.
  function play(block: boolean) {
    const state = threeSeatGame();
    const v1 = asVampire(state.seats[0]!.minions[0]!, "Aaradhya, The Callous Tyrant (G6)");
    v1.title = "prince";
    v1.blood = 5;
    state.seats[0]!.hand.push({ id: "au1", name: "Anarchist Uprising" });
    // Bob's W gets +1 intercept so a block attempt can succeed (stealth 0).
    state.seats[1]!.minions[0]!.attached.push({
      card: { id: "int", name: "intercept" },
      controller: "Bob",
      owner: "Bob",
      locked: false,
      usedThisPhase: false,
      statics: { intercept: 1 },
      tags: [],
    });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "play:Anarchist Uprising"]]);
    if (block) {
      expect(walkTo(engine, "block:W", 60)).toBe(true);
      runTrace(engine, [["Bob", "block:W"]]);
    }
    let seen = false;
    for (let i = 0; i < 200 && engine.decision(); i++) {
      const dp = engine.decision()!;
      if (dp.options.some((o) => o.id.startsWith("choice:Aaradhya"))) {
        seen = true;
        break;
      }
      const pick =
        dp.options.find((o) => o.id === "pass") ??
        dp.options.find((o) => o.id === "end") ??
        dp.options.find((o) => o.id === "press:end") ??
        dp.options.find((o) => o.id.startsWith("strike:hand")) ??
        dp.options[0]!;
      runTrace(engine, [[dp.seat, pick.id]]);
    }
    return { seen, state };
  }
  it("+1 bleed (positive) against a vanilla vampire's bleed of 1 (control)", () => {
    const s = threeSeatGame();
    asVampire(s.seats[0]!.minions[0]!, "Aaradhya, The Callous Tyrant (G6)");
    expect(bleedFor(s)).toBe(2);
    expect(bleedFor(threeSeatGame())).toBe(1);
  });
  it("negative: a plain bleed (not a political action) offers no unlock", () => {
    const state = threeSeatGame();
    asVampire(state.seats[0]!.minions[0]!, "Aaradhya, The Callous Tyrant (G6)");
    state.seats[0]!.minions[0]!.blood = 4;
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "bleed:V1"]]);
    expect(walkTo(engine, "choice:Aaradhya", 60)).toBe(false);
  });
  it("positive: an unblocked political action offers the unlock", () => {
    expect(play(false).seen).toBe(true);
  });
  it("negative: the unlock is offered BEFORE the referendum is decided, so a failed referendum cannot withhold it", () => {
    const { state } = play(false);
    // The offer sits inside the called referendum, before a single vote.
    expect(state.eventLog.some((e) => e.type === "ReferendumCalled")).toBe(true);
    expect(state.eventLog.some((e) => e.type === "VoteCast")).toBe(false);
    expect(state.eventLog.some((e) => e.type === "ReferendumResolved")).toBe(false);
  });
  it("negative: a BLOCKED political action is not successful — no unlock offer", () => {
    expect(play(true).seen).toBe(false);
  });
});
