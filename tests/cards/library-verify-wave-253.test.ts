/**
 * Verification wave 253 — "continue the action as if unblocked": Crypt's
 * Sons, Wamukota, Shadow Boxing and Go-getter, and the action card's way
 * out of the ash heap [LSJ 20070808-1]. docs/block-continuation-design.md
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { currentBleed, currentStealth, VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function find(state: GameState, id: string): MinionState {
  const minion = state.seats.flatMap((seat) => seat.minions).find((candidate) => candidate.id === id);
  if (!minion) throw new Error(`missing minion ${id}`);
  return minion;
}
function seatOf(state: GameState, id: string) {
  return state.seats.find((candidate) => candidate.id === id)!;
}
function actionFrame(state: GameState) {
  const frame = state.frames.find((candidate) => candidate.kind === "action");
  return frame?.kind === "action" ? frame : undefined;
}
function ids(engine: VtesEngine): string[] {
  return engine.decision()?.options.map((option) => option.id) ?? [];
}
function passive(engine: VtesEngine): void {
  const dp = engine.decision();
  if (!dp) return;
  const pick = dp.options.find((option) => option.id === "pass") ??
    dp.options.find((option) => option.id === "strike:hand") ??
    dp.options.find((option) => option.id === "press:end") ?? dp.options[0]!;
  engine.choose(pick.id);
}
function play(engine: VtesEngine, prefix: string): void {
  const option = ids(engine).find((id) => id.startsWith(prefix));
  expect(option, `missing ${prefix}; offered: ${ids(engine).join(", ")}`).toBeDefined();
  engine.choose(option!);
  for (let i = 0; i < 8 && engine.decision()?.window === "card.asPlayed"; i++) passive(engine);
}
/** Pass until the action is over, collecting every option offered. */
function finish(engine: VtesEngine, state: GameState): { seat: string; id: string; window: string }[] {
  const seen: { seat: string; id: string; window: string }[] = [];
  for (let i = 0; i < 200 && actionFrame(state) && engine.decision(); i++) {
    const dp = engine.decision()!;
    seen.push(...dp.options.map((o) => ({ seat: dp.seat, id: o.id, window: dp.window })));
    passive(engine);
  }
  return seen;
}
/** Pass until `prefix` is offered; false once the action is over. */
function walkTo(engine: VtesEngine, state: GameState, prefix: string): boolean {
  for (let i = 0; i < 200 && actionFrame(state) && engine.decision(); i++) {
    if (ids(engine).some((id) => id.startsWith(prefix))) return true;
    passive(engine);
  }
  return false;
}
function attach(state: GameState, minion: string, id: string, name: string): PermanentInPlay {
  const handler = testRegistry[name]!;
  const made = handler.permanentEntry?.("basic");
  const entry: PermanentInPlay = {
    card: { id, name }, locked: false, usedThisPhase: false,
    statics: { ...(made?.statics ?? handler.permanentStatics ?? {}) },
    tags: [...(made?.tags ?? handler.permanentTags ?? [])],
    ...(made?.life !== undefined ? { life: made.life } : {}),
  };
  find(state, minion).attached.push(entry);
  return entry;
}
function sharpEyes(state: GameState, minion: string): void {
  find(state, minion).attached.push({
    card: { id: `eyes-${minion}`, name: "test intercept" }, locked: false, usedThisPhase: false,
    statics: { intercept: 3 }, tags: [],
  });
}
const inAshHeap = (state: GameState, cardId: string) =>
  (seatOf(state, "Alice").ashHeap ?? []).filter((c) => c.id === cardId).length;

type Setup = (state: GameState) => void;
/** Alice's V1 announces `announce`; Bob blocks with M. Stops in the block
 *  attempt, before block resolution. */
function blocked(announce: string, setup: Setup) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), { blood: 8, capacity: 8 });
  Object.assign(find(state, "M"), { blood: 8, capacity: 8 });
  sharpEyes(state, "M");
  setup(state);
  const engine = new VtesEngine(state, testRegistry);
  play(engine, announce);
  for (let i = 0; i < 20 && !ids(engine).includes("block:M"); i++) passive(engine);
  play(engine, "block:M");
  return { state, engine };
}
const hand = (name: string, id: string): Setup => (s) => { seatOf(s, "Alice").hand.push({ id, name }); };
const all = (...setups: Setup[]): Setup => (s) => { for (const f of setups) f(s); };

// ---------------------------------------------------------------------------

/** V1 is a Laibon equipping; V1b "WK" is Wamukota. */
const wamukota: Setup = (s) => {
  find(s, "V1").sect = "laibon";
  const wk = makeMinion("WK", "Alice", { sect: "laibon", blood: 5, capacity: 8 });
  seatOf(s, "Alice").minions.push(wk);
  attach(s, "WK", "wk", "Wamukota (G4)");
};
const WK = "ability:Wamukota (G4):wk:continue";
const equipping = (extra: Setup = () => {}) =>
  blocked("play:.44 Magnum", all(wamukota, hand(".44 Magnum", "mg"), extra));

describe("Wamukota (201463)", () => {
  it("locks himself and the blocker; the equip resolves as if unblocked", () => {
    const { state, engine } = equipping();
    play(engine, WK);
    expect(find(state, "WK").locked).toBe(true);
    expect(find(state, "M").locked).toBe(true);
    finish(engine, state);
    expect(find(state, "V1").attached.some((p) => p.card.id === "mg")).toBe(true);
    expect(inAshHeap(state, "mg")).toBe(0);
    expect(state.eventLog.some((e) => e.type === "CombatBegan")).toBe(false);
  });

  it("works while recruiting and employing too", () => {
    const employ = blocked("play:J. S. Simmons, Esq.", all(wamukota, hand("J. S. Simmons, Esq.", "js")));
    expect(ids(employ.engine)).toContain(WK);
    const recruit = blocked("play:Vagabond Mystic", all(wamukota, hand("Vagabond Mystic", "vm")));
    expect(ids(recruit.engine)).toContain(WK);
  });

  it("NEGATIVE: not on a bleed, not for a non-Laibon, not when locked, not for his own action", () => {
    expect(ids(equipping().engine)).toContain(WK); // positive control
    expect(ids(blocked("bleed:V1", wamukota).engine)).not.toContain(WK);
    expect(ids(equipping((s) => { find(s, "V1").sect = "anarch"; }).engine)).not.toContain(WK);
    expect(ids(equipping((s) => { find(s, "WK").locked = true; }).engine)).not.toContain(WK);
    const own = blocked("play:.44 Magnum", all(hand(".44 Magnum", "mg"), (s) => {
      find(s, "V1").sect = "laibon";
      attach(s, "V1", "wk", "Wamukota (G4)");
    }));
    find(own.state, "V1").locked = false; // unlocked again mid-action
    expect(ids(own.engine)).not.toContain(WK);
  });

  it("NEGATIVE: not offered while the block would fail", () => {
    const { engine } = equipping((s) => {
      find(s, "M").attached = [];
    });
    expect(ids(engine)).not.toContain(WK);
  });

  it("is not offered to another Methuselah's Wamukota", () => {
    const { engine } = equipping((s) => {
      const alice = seatOf(s, "Alice");
      const wk = alice.minions.splice(alice.minions.findIndex((m) => m.id === "WK"), 1)[0]!;
      wk.controller = "Carol";
      seatOf(s, "Carol").minions.push(wk);
    });
    const offered: string[] = [];
    for (let i = 0; i < 4; i++) { offered.push(...ids(engine)); passive(engine); }
    expect(offered).not.toContain(WK);
  });

  it("LSJ 20011022: usable while Wamukota is in torpor", () => {
    const { state, engine } = equipping((s) => { find(s, "WK").inTorpor = true; });
    play(engine, WK);
    expect(find(state, "M").locked).toBe(true);
  });

  it("RTR 19941109: an action modifier played before the block stays in effect", () => {
    const { state, engine } = equipping((s) => {
      Object.assign(find(s, "V1"), { disciplines: { obf: "basic" } });
      find(s, "M").attached[0]!.statics = { intercept: 5 };
      seatOf(s, "Alice").hand.push({ id: "cg", name: "Cloak the Gathering" });
    });
    // Back out of the block window: the modifier is played by the actor.
    play(engine, "play:Cloak the Gathering:basic");
    const before = currentStealth(state, actionFrame(state)!.actionId);
    expect(before).toBe(2);
    for (let i = 0; i < 6 && !ids(engine).includes(WK); i++) passive(engine);
    play(engine, WK);
    expect(currentStealth(state, actionFrame(state)!.actionId)).toBe(before);
  });

  it("ANK 20190116: a Methuselah who declined to block gets no new opportunity", () => {
    const { state, engine } = equipping();
    actionFrame(state)!.declinedBlocks = ["Carol"];
    play(engine, WK);
    const seen = finish(engine, state);
    expect(seen.some((o) => o.seat === "Carol" && o.id.startsWith("block:"))).toBe(false);
  });

  it("LSJ 20070808-1: no continuation when the action card would not reach the ash heap (Swarm)", () => {
    const swarm = (extra: Setup = () => {}) =>
      blocked("play:Swarm", all(wamukota, hand("Swarm", "sw"), extra));
    expect(ids(swarm().engine)).not.toContain(WK);
    // Control: with a Swarm already on the actor the new one is burned
    // normally, so it would be in the ash heap and the action continues.
    expect(ids(swarm((s) => { attach(s, "V1", "old", "Swarm"); }).engine)).toContain(WK);
  });

  it("8423.101914: a blocked Swarm goes on the acting minion before combat", () => {
    const { state, engine } = blocked("play:Swarm", all(wamukota, hand("Swarm", "sw")));
    for (let i = 0; i < 30 && !state.eventLog.some((e) => e.type === "CombatBegan"); i++) passive(engine);
    const entered = state.eventLog.findIndex((e) => e.type === "PermanentEnteredPlay" && e.cardId === "sw");
    const fight = state.eventLog.findIndex((e) => e.type === "CombatBegan");
    expect(entered).toBeGreaterThanOrEqual(0);
    expect(fight).toBeGreaterThan(entered);
    expect(find(state, "V1").attached.some((p) => p.card.id === "sw")).toBe(true);
    expect(inAshHeap(state, "sw")).toBe(0);
  });

  it("prints +1 bleed", () => {
    const state = threeSeatGame();
    attach(state, "V1", "wk", "Wamukota (G4)");
    const engine = new VtesEngine(state, testRegistry);
    play(engine, "bleed:V1");
    expect(currentBleed(state, actionFrame(state)!)).toBe(2);
  });
});

// ---------------------------------------------------------------------------

describe("Crypt's Sons (100476) — the action card", () => {
  const CS = "ability:Crypt's Sons:cs:breakblock";
  const sons: Setup = (s) => {
    Object.assign(find(s, "V1"), { sect: "anarch" });
    attach(s, "V1", "cs", "Crypt's Sons");
  };

  it("LSJ 20070808-1: continues an ordinary equip, the card leaving nothing behind in the ash heap", () => {
    const { state, engine } = blocked("play:.44 Magnum", all(sons, hand(".44 Magnum", "mg")));
    play(engine, CS);
    finish(engine, state);
    expect(find(state, "V1").attached.some((p) => p.card.id === "mg")).toBe(true);
    expect(inAshHeap(state, "mg")).toBe(0);
  });

  it("LSJ 20070808-1: not offered for Reinforcements (removed from the game even if blocked)", () => {
    const { engine } = blocked("play:Reinforcements", all(sons, hand("Reinforcements", "rf"), (s) => {
      find(s, "V1").title = "baron";
    }));
    expect(ids(engine)).not.toContain(CS);
  });

  it("LSJ 20070808-1: not offered for a blocked Swarm", () => {
    const { engine } = blocked("play:Swarm", all(sons, hand("Swarm", "sw"), (s) => {
      // Swarm asks for a Laibon; the retainer's Anarch requirement was
      // checked when Crypt's Sons was employed.
      find(s, "V1").sect = "laibon";
    }));
    expect(ids(engine)).not.toContain(CS);
  });

  it("NEGATIVE: not offered while the block would fail", () => {
    const { engine } = blocked("play:.44 Magnum", all(sons, hand(".44 Magnum", "mg"), (s) => {
      find(s, "M").attached = [];
    }));
    expect(ids(engine)).not.toContain(CS);
  });
});

// ---------------------------------------------------------------------------

/** A blocked action fought out with V1 ending the combat; `torporM` sends
 *  the blocker to torpor. Walks to the end of the combat. */
function fought(announce: string, setup: Setup, torporM: boolean) {
  const made = blocked(announce, all((s) => {
    find(s, "M").blood = torporM ? 0 : 8;
    find(s, "M").strength = 1;
    find(s, "V1").strength = 1;
  }, setup));
  return made;
}

describe("Shadow Boxing (101736)", () => {
  const SB = "play:Shadow Boxing:superior";
  const boxer: Setup = all(hand("Shadow Boxing", "sb"), (s) => {
    Object.assign(find(s, "V1"), { disciplines: { obf: "superior", pot: "superior" } });
  });
  const boxing = (extra: Setup = () => {}, torporM = true, announce = "bleed:V1") =>
    fought(announce, all(boxer, extra), torporM);

  it("ANK 20230314: used after the combat has ended; burns 1 blood and the bleed succeeds", () => {
    const { state, engine } = boxing();
    const early: string[] = [];
    for (let i = 0; i < 200 && !ids(engine).some((id) => id.startsWith(SB)); i++) {
      early.push(...ids(engine));
      passive(engine);
    }
    expect(early.some((id) => id.startsWith(SB))).toBe(false);
    expect(engine.decision()!.window).toBe("action.afterResolution");
    expect(state.frames.some((f) => f.kind === "combat")).toBe(false);
    const blood = find(state, "V1").blood;
    const pool = seatOf(state, "Bob").pool;
    play(engine, SB);
    expect(find(state, "V1").blood).toBe(blood - 1);
    finish(engine, state);
    expect(seatOf(state, "Bob").pool).toBe(pool - 1);
  });

  it("NEGATIVE: not usable while the blocking minion is ready", () => {
    const { state, engine } = boxing(() => {}, false);
    expect(walkTo(engine, state, SB)).toBe(false);
  });

  it("NEGATIVE: not usable without both superior disciplines", () => {
    for (const disciplines of [{ obf: "superior", pot: "basic" }, { obf: "basic", pot: "superior" }] as const) {
      const { state, engine } = boxing((s) => { find(s, "V1").disciplines = disciplines; });
      expect(walkTo(engine, state, SB)).toBe(false);
    }
  });

  it("RTR 19970630: not after the combat of a successful action (no block)", () => {
    const state = threeSeatGame();
    boxer(state);
    Object.assign(find(state, "V1"), { blood: 8, capacity: 8, strength: 1 });
    Object.assign(find(state, "M"), { blood: 0, capacity: 8 });
    find(state, "M").locked = true;
    seatOf(state, "Alice").hand.push({ id: "br", name: "Bum's Rush" });
    const engine = new VtesEngine(state, testRegistry);
    play(engine, "play:Bum's Rush");
    const seen = finish(engine, state);
    expect(state.eventLog.some((e) => e.type === "CombatEnded")).toBe(true);
    expect(seen.some((o) => o.id.startsWith(SB))).toBe(false);
  });

  it("NEGATIVE: not after a block that brought no combat", () => {
    // The blocker is burned as it blocks a vampire: blocked, no combat.
    const { state, engine } = boxing((s) => {
      find(s, "M").attached.push({
        card: { id: "shy", name: "test shy blocker" }, locked: false, usedThisPhase: false,
        statics: { burnOnBlockingVampire: true }, tags: [],
      });
    });
    expect(walkTo(engine, state, SB)).toBe(false);
    expect(state.eventLog.some((e) => e.type === "BlockSucceeded")).toBe(true);
    expect(state.eventLog.some((e) => e.type === "CombatEnded")).toBe(false);
  });

  it("G00097 ANK 20210226: cannot be played by a vampire with no blood to burn", () => {
    const { state, engine } = boxing();
    find(state, "V1").blood = 0;
    expect(walkTo(engine, state, SB)).toBe(false);
  });

  it("G00065 ANK 20210226: the burn is an effect — a cost reduction does not lower it", () => {
    const { state, engine } = boxing((s) => { attach(s, "V1", "ad", "Adana de Sforza (G4)"); });
    expect(walkTo(engine, state, SB)).toBe(true);
    const blood = find(state, "V1").blood;
    play(engine, SB);
    expect(find(state, "V1").blood).toBe(blood - 1);
  });

  it("ANK 20200114: only the acting minion may use it, not another of your vampires", () => {
    const { state, engine } = boxing((s) => {
      find(s, "V1").disciplines = {};
      seatOf(s, "Alice").minions.push(makeMinion("V9", "Alice", {
        blood: 5, capacity: 8, disciplines: { obf: "superior", pot: "superior" },
      }));
    });
    expect(walkTo(engine, state, SB)).toBe(false);
  });

  it("LSJ 20070808-1: not offered when the action card is not in the ash heap", () => {
    const card = (name: string, extra: Setup) =>
      boxing(all(hand(name, "ac"), extra), true, `play:${name}`);
    const gone = card("Reinforcements", (s) => { find(s, "V1").title = "baron"; });
    expect(walkTo(gone.engine, gone.state, SB)).toBe(false);
    const there = card(".44 Magnum", () => {});
    expect(walkTo(there.engine, there.state, SB)).toBe(true);
  });

  it("LSJ 20070808-1: a continued equip takes the card out of the ash heap", () => {
    const { state, engine } = boxing(hand(".44 Magnum", "mg"), true, "play:.44 Magnum");
    expect(walkTo(engine, state, SB)).toBe(true);
    expect(inAshHeap(state, "mg")).toBe(1);
    play(engine, SB);
    finish(engine, state);
    expect(find(state, "V1").attached.some((p) => p.card.id === "mg")).toBe(true);
    expect(inAshHeap(state, "mg")).toBe(0);
  });

  it("ANK 20190116: a Methuselah who declined to block gets no new opportunity", () => {
    const { state, engine } = boxing();
    actionFrame(state)!.declinedBlocks = ["Carol"];
    expect(walkTo(engine, state, SB)).toBe(true);
    play(engine, SB);
    const seen = finish(engine, state);
    expect(seen.some((o) => o.id.startsWith("block:"))).toBe(false);
  });

  it("RTR 19941109: the action's modifiers are still in effect when it continues", () => {
    const { state, engine } = boxing((s) => {
      find(s, "V1").disciplines = { obf: "superior", pot: "superior", dom: "basic" };
      seatOf(s, "Alice").hand.push({ id: "c1", name: "Conditioning" });
    });
    play(engine, "play:Conditioning:basic");
    const pool = seatOf(state, "Bob").pool;
    expect(walkTo(engine, state, SB)).toBe(true);
    play(engine, SB);
    finish(engine, state);
    expect(seatOf(state, "Bob").pool).toBe(pool - 3);
  });
});

// ---------------------------------------------------------------------------

describe("Go-getter (102355)", () => {
  const GG = "play:Go-getter:superior";
  const getter: Setup = all(hand("Go-getter", "gg"), (s) => {
    Object.assign(find(s, "V1"), { clan: "Ravnos", disciplines: { obf: "superior" } });
  });
  const getting = (extra: Setup = () => {}, announce = "play:.44 Magnum") =>
    blocked(announce, all(getter, hand(".44 Magnum", "mg"), extra));

  it("after a blocked action resolves: burns 1 blood and the equip goes through", () => {
    const { state, engine } = getting();
    expect(walkTo(engine, state, GG)).toBe(true);
    expect(engine.decision()!.window).toBe("action.afterResolution");
    expect(inAshHeap(state, "mg")).toBe(1);
    const blood = find(state, "V1").blood;
    play(engine, GG);
    expect(find(state, "V1").blood).toBe(blood - 1);
    finish(engine, state);
    expect(find(state, "V1").attached.some((p) => p.card.id === "mg")).toBe(true);
    expect(inAshHeap(state, "mg")).toBe(0);
  });

  it("NEGATIVE: not during a bleed action", () => {
    const { state, engine } = getting(() => {}, "bleed:V1");
    expect(walkTo(engine, state, GG)).toBe(false);
  });

  it("NEGATIVE: not for a non-Ravnos", () => {
    const { state, engine } = getting((s) => { find(s, "V1").clan = "Toreador"; });
    expect(walkTo(engine, state, GG)).toBe(false);
  });

  it("NEGATIVE: the superior mode needs superior Obfuscate", () => {
    const { state, engine } = getting((s) => { find(s, "V1").disciplines = { obf: "basic" }; });
    expect(walkTo(engine, state, GG)).toBe(false);
  });

  it("NEGATIVE: not without blood to burn", () => {
    const { state, engine } = getting();
    find(state, "V1").blood = 0;
    expect(walkTo(engine, state, GG)).toBe(false);
  });

  it("NEGATIVE: not after an action nobody blocked", () => {
    const state = threeSeatGame();
    getter(state);
    seatOf(state, "Alice").hand.push({ id: "mg", name: ".44 Magnum" });
    const engine = new VtesEngine(state, testRegistry);
    play(engine, "play:.44 Magnum");
    expect(finish(engine, state).some((o) => o.id.startsWith(GG))).toBe(false);
  });

  it("LSJ 20070808-1: not offered when the action card is not in the ash heap", () => {
    const { state, engine } = blocked("play:Reinforcements", all(getter, hand("Reinforcements", "rf"), (s) => {
      find(s, "V1").title = "baron";
    }));
    expect(walkTo(engine, state, GG)).toBe(false);
  });

  it("[obf] is +1 stealth", () => {
    const { state, engine } = getting((s) => {
      find(s, "V1").disciplines = { obf: "basic" };
      find(s, "M").attached[0]!.statics = { intercept: 5 };
    });
    const id = actionFrame(state)!.actionId;
    const before = currentStealth(state, id);
    play(engine, "play:Go-getter:basic");
    expect(currentStealth(state, id)).toBe(before + 1);
  });
});

// ---------------------------------------------------------------------------

describe("a continued action card is filed in the ash heap once", () => {
  const boxer: Setup = all(hand("Shadow Boxing", "sb"), hand("Computer Hacking", "ch"), (s) => {
    Object.assign(find(s, "V1"), { disciplines: { obf: "superior", pot: "superior" }, strength: 1 });
    find(s, "M").blood = 0;
  });

  it("LSJ 20070808-1: after Shadow Boxing", () => {
    const { state, engine } = blocked("play:Computer Hacking", boxer);
    expect(walkTo(engine, state, "play:Shadow Boxing:superior")).toBe(true);
    play(engine, "play:Shadow Boxing:superior");
    finish(engine, state);
    expect(state.eventLog.some((e) => e.type === "ActionContinued")).toBe(true);
    expect(inAshHeap(state, "ch")).toBe(1);
  });

  it("LSJ 20070808-1: after the Ambulance reopens blocks", () => {
    const { state, engine } = blocked("play:Computer Hacking", all(hand("Computer Hacking", "ch"), (s) => {
      attach(s, "V1", "amb", "Ambulance");
    }));
    expect(walkTo(engine, state, "ability:Ambulance:amb:continue")).toBe(true);
    play(engine, "ability:Ambulance:amb:continue");
    for (let i = 0; i < 20 && !state.eventLog.some((e) => e.type === "ActionContinued"); i++) passive(engine);
    expect(inAshHeap(state, "ch")).toBe(0);
    finish(engine, state);
    expect(inAshHeap(state, "ch")).toBe(1);
  });
});

describe("\"combat ends, the action continues\" needs the action card too", () => {
  const torrent: Setup = all(hand("Torrent", "to"), (s) => {
    Object.assign(find(s, "V1"), { sect: "laibon", disciplines: { cel: "superior" } });
  });
  function after(name: string) {
    const made = blocked(`play:${name}`, all(torrent, hand(name, "ac")));
    let used = false;
    let again = false;
    for (let i = 0; i < 200 && actionFrame(made.state) && made.engine.decision(); i++) {
      const strike = ids(made.engine).find((id) => id.startsWith("play:Torrent:superior"));
      if (used && ids(made.engine).includes("block:W")) again = true;
      if (strike && !used) { used = true; play(made.engine, "play:Torrent:superior"); }
      else passive(made.engine);
    }
    expect(used).toBe(true);
    return { ...made, again };
  }

  it("LSJ 20070808-1: a blocked equip continues and goes through", () => {
    const { state, again } = after(".44 Magnum");
    expect(again).toBe(true);
    expect(find(state, "V1").attached.some((p) => p.card.id === "ac")).toBe(true);
  });

  it("LSJ 20070808-1: a blocked Swarm, now on the actor, does not continue", () => {
    const { state, again } = after("Swarm");
    expect(again).toBe(false);
    expect(find(state, "V1").attached.some((p) => p.card.id === "ac")).toBe(true);
  });
});

describe("Shadow Boxing (101736) — the combat half", () => {
  const SB = "play:Shadow Boxing:basic";
  function fight(disciplines: MinionState["disciplines"] = { obf: "basic", pot: "basic" }, setup: Setup = () => {}) {
    return blocked("bleed:V1", all(hand("Shadow Boxing", "sb"), (s) => {
      Object.assign(find(s, "V1"), { disciplines, strength: 1 });
      find(s, "M").strength = 1;
    }, setup));
  }
  /** Walk until Alice decides in `window`. */
  function to(engine: VtesEngine, window: string): void {
    for (let i = 0; i < 60; i++) {
      const dp = engine.decision()!;
      if (dp.window === window && dp.seat === "Alice") return;
      passive(engine);
    }
    throw new Error(`never reached ${window}`);
  }
  const offered = (engine: VtesEngine) => ids(engine).some((id) => id.startsWith(SB));
  function range(state: GameState, engine: VtesEngine, value: "close" | "long") {
    to(engine, "combat.range");
    const frame = state.frames.find((f) => f.kind === "combat");
    if (frame?.kind !== "combat") throw new Error("no combat");
    frame.range = value;
  }

  it("maneuvers to close range only", () => {
    const far = fight();
    range(far.state, far.engine, "long");
    expect(offered(far.engine)).toBe(true);
    const near = fight();
    range(near.state, near.engine, "close");
    expect(offered(near.engine)).toBe(false);
  });

  it("presses to continue combat", () => {
    const { state, engine } = fight();
    for (let i = 0; i < 60 && !offered(engine); i++) passive(engine);
    expect(engine.decision()!.window).toBe("combat.press");
    play(engine, SB);
    to(engine, "combat.chooseStrike"); // a second round of strikes
    expect(state.eventLog.some((e) => e.type === "PressUsed" && e.toContinue)).toBe(true);
  });

  it("NEGATIVE: not as a press to end combat", () => {
    const { engine } = fight(undefined, (s) => {
      find(s, "M").attached.push({
        card: { id: "pr", name: "test press" }, locked: false, usedThisPhase: false,
        statics: { pressPerCombat: 1 }, tags: [],
      });
    });
    let checked = false;
    for (let i = 0; i < 60; i++) {
      const dp = engine.decision()!;
      if (dp.window === "combat.press" && dp.seat === "Bob" && ids(engine).includes("press:continue")) {
        engine.choose("press:continue");
        to(engine, "combat.press");
        expect(offered(engine)).toBe(false);
        checked = true;
        break;
      }
      passive(engine);
    }
    expect(checked).toBe(true);
  });

  it("NEGATIVE: the combat modes need both disciplines", () => {
    for (const disciplines of [{ obf: "basic" }, { pot: "basic" }] as const) {
      const made = fight({ ...disciplines });
      range(made.state, made.engine, "long");
      expect(offered(made.engine)).toBe(false);
    }
  });
});
