/** Wave 225 — decided hard cases: Eye of Hazimel, Lucian, Mictlantecuhtli,
 *  Brainwash and Cadet. */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine, currentBleed, isBlackHand } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };
const ids = (t: T) => t.engine.decision()?.options.map((o) => o.id) ?? [];
function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
function combatOf(state: GameState): CombatFrame | undefined {
  const f = state.frames.find((x) => x.kind === "combat");
  return f?.kind === "combat" ? f : undefined;
}
function give(m: MinionState, name: string): MinionState {
  const entry = testRegistry[name]?.cryptEntry?.();
  if (!entry) throw new Error(`no crypt entry for ${name}`);
  m.attached.push({
    card: { id: m.id, name }, controller: m.controller, owner: m.controller,
    locked: false, usedThisPhase: false, statics: entry.statics, tags: entry.tags,
  });
  return m;
}
function equip(state: GameState, minion: string, id: string, name: string): PermanentInPlay {
  const h = testRegistry[name];
  if (!h) throw new Error(`no handler for ${name}`);
  const p: PermanentInPlay = {
    card: { id, name }, locked: false, usedThisPhase: false,
    statics: h.permanentStatics ?? {}, tags: h.permanentTags ?? [],
  };
  find(state, minion).attached.push(p);
  return p;
}
function passive(t: T) {
  const dp = t.engine.decision()!;
  const pick = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "press:end") ??
    dp.options.find((o) => o.id === "strike:hand") ?? dp.options.find((o) => o.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, pick.id]]);
}
function fight(alice: string[] = [], bob: string[] = [], setup: (s: GameState) => void = () => {}): T {
  const state = threeSeatGame();
  state.seats[0]!.hand = alice.map((name, i) => ({ id: `a${i}`, name }));
  state.seats[1]!.hand = bob.map((name, i) => ({ id: `b${i}`, name }));
  for (const s of state.seats) s.library = [{ id: `${s.id}f`, name: "Sermon of Caine" }];
  const disciplines = { ani: "superior", pot: "superior", obf: "superior", pre: "superior" } as const;
  Object.assign(find(state, "V1"), { capacity: 8, blood: 6, locked: false, disciplines: { ...disciplines } });
  Object.assign(find(state, "W"), { capacity: 8, blood: 6, locked: false, disciplines: { ...disciplines } });
  setup(state);
  const t = { state, engine: new VtesEngine(state, testRegistry) };
  runTrace(t.engine, [["Alice", "bleed:V1"]]);
  for (let i = 0; i < 40 && !ids(t).includes("block:W"); i++) passive(t);
  runTrace(t.engine, [["Bob", "block:W"]]);
  for (let i = 0; i < 40 && !combatOf(state); i++) passive(t);
  expect(combatOf(state), "combat began").toBeDefined();
  return t;
}
function take(t: T, seat: string, match: string) {
  for (let i = 0; i < 80; i++) {
    const hit = t.engine.decision()!.seat === seat ? ids(t).find((o) => o.includes(match)) : undefined;
    if (hit) { runTrace(t.engine, [[seat, hit]]); return; }
    passive(t);
  }
  throw new Error(`never offered ${match}: ${ids(t).join(" ")}`);
}
function endCombat(t: T) {
  for (let i = 0; i < 120 && combatOf(t.state); i++) passive(t);
}

describe("Eye of Hazimel (100678) — full printed text", () => {
  it("adds +1 bleed, and no Eye means no bonus", () => {
    for (const [withEye, expected] of [[true, 2], [false, 1]] as const) {
      const state = threeSeatGame();
      find(state, "V1").blood = 4;
      if (withEye) equip(state, "V1", "eye", "Eye of Hazimel");
      const engine = new VtesEngine(state, testRegistry);
      runTrace(engine, [["Alice", "bleed:V1"]]);
      const af = state.frames.find((f) => f.kind === "action");
      if (af?.kind !== "action") throw new Error("no bleed action");
      expect(currentBleed(state, af)).toBe(expected);
    }
  });

  it("adds +1 strength to a hand strike; a bearer without it deals the ordinary 1", () => {
    const withEye = fight([], [], (s) => equip(s, "W", "eye", "Eye of Hazimel"));
    endCombat(withEye);
    expect(find(withEye.state, "V1").blood).toBe(4);
    const control = fight();
    endCombat(control);
    expect(find(control.state, "V1").blood).toBe(5);
  });

  it("combat cards cost the bearer 1 fewer blood; another minion pays full price", () => {
    const discounted = fight([], ["Slam"], (s) => equip(s, "W", "eye", "Eye of Hazimel"));
    take(discounted, "Bob", "play:Slam:basic");
    expect(find(discounted.state, "W").blood).toBe(6);
    const control = fight([], ["Slam"]);
    take(control, "Bob", "play:Slam:basic");
    expect(find(control.state, "W").blood).toBe(5);
  });

  it("costs 3 pool to equip and a second copy cannot be played by the same Methuselah", () => {
    const state = threeSeatGame();
    state.seats[0]!.pool = 10;
    state.seats[0]!.hand = [{ id: "eye", name: "Eye of Hazimel" }];
    find(state, "V1").blood = 4;
    const engine = new VtesEngine(state, testRegistry);
    const opt = engine.decision()!.options.find((o) => o.id.startsWith("play:Eye of Hazimel"))!.id;
    runTrace(engine, [["Alice", opt]]);
    for (let i = 0; i < 30 && !find(state, "V1").attached.some((p) => p.card.id === "eye"); i++) passive({ state, engine });
    expect(state.seats[0]!.pool).toBe(7);
    expect(find(state, "V1").attached.some((p) => p.card.id === "eye")).toBe(true);
    state.seats[0]!.hand = [{ id: "eye2", name: "Eye of Hazimel" }];
    expect(engine.decision()!.options.some((o) => o.id.startsWith("play:Eye of Hazimel"))).toBe(false);
  });

  it("grants the bearer a directed rush", () => {
    const state = threeSeatGame();
    find(state, "V1").blood = 4;
    equip(state, "V1", "eye", "Eye of Hazimel");
    const t = { state, engine: new VtesEngine(state, testRegistry) };
    const opt = ids(t).find((o) => o.startsWith("act:Eye of Hazimel:eye:rush:V1:W"));
    expect(opt).toBeDefined();
    runTrace(t.engine, [["Alice", opt!]]);
    for (let i = 0; i < 40 && !combatOf(state); i++) passive(t);
    expect(combatOf(state)).toBeDefined();
  });

  it("RTR 19960221: the granted rush fizzles if the Eye is no longer on the actor", () => {
    const state = threeSeatGame();
    find(state, "V1").blood = 4;
    state.seats[0]!.minions.push(makeMinion("V2", "Alice", { blood: 3 }));
    equip(state, "V1", "eye", "Eye of Hazimel");
    const t = { state, engine: new VtesEngine(state, testRegistry) };
    const opt = ids(t).find((o) => o.startsWith("act:Eye of Hazimel:eye:rush:V1:W"));
    expect(opt).toBeDefined();
    runTrace(t.engine, [["Alice", opt!]]);
    // Announcement locked V1, so moving the Eye is now legal.
    t.engine.moveAttachment("eye", "V2", "Alice");
    for (let i = 0; i < 40 && state.frames.some((f) => f.kind === "action"); i++) passive(t);
    expect(combatOf(state)).toBeUndefined();
    expect(find(state, "V2").attached.some((p) => p.card.id === "eye")).toBe(true);
  });

  it("cannot be taken by equip-from-minion while ready, but can once locked", () => {
    const state = threeSeatGame();
    find(state, "V1").blood = 4;
    state.seats[0]!.minions.push(makeMinion("V2", "Alice", { blood: 3 }));
    equip(state, "V1", "eye", "Eye of Hazimel");
    const t = { state, engine: new VtesEngine(state, testRegistry) };
    expect(ids(t)).not.toContain("equipfrom:V2:eye");
    find(state, "V1").locked = true;
    expect(ids(t)).toContain("equipfrom:V2:eye");
  });
});

function chainsawTargetBlood(withMict: boolean): number {
  const state = threeSeatGame();
  const tf = state.frames[0]!;
  if (tf.kind !== "turn") throw new Error("no turn frame");
  tf.phase = "unlock";
  tf.unlockDone = false;
  const bearer = find(state, "V1");
  bearer.blood = 8;
  bearer.capacity = 10;
  bearer.locked = false;
  equip(state, "V1", "cs", "Talbot's Chainsaw");
  const target = makeMinion("V2", "Alice", { blood: 8, capacity: 10, locked: false });
  if (withMict) give(target, "Mictlantecuhtli (G5)");
  state.seats[0]!.minions.push(target);
  const engine = new VtesEngine(state, testRegistry);
  const pick = engine.decision()!.options.find((o) => o.id === "choice:Talbot's Chainsaw:cs:unlockPhaseDamage:V2");
  expect(pick).toBeDefined();
  runTrace(engine, [["Alice", pick!.id]]);
  return find(state, "V2").blood;
}

describe("Mictlantecuhtli (200984) — weapon immunity", () => {
  it("LSJ 20010627: a weapon strike inflicts nothing; the negative control takes its damage", () => {
    const immune = fight([], [], (s) => {
      give(find(s, "V1"), "Mictlantecuhtli (G5)");
      equip(s, "W", "bat", "Baseball Bat");
    });
    take(immune, "Bob", "ability:Baseball Bat:bat:strike");
    endCombat(immune);
    expect(find(immune.state, "V1").blood).toBe(6);
    const control = fight([], [], (s) => equip(s, "W", "bat", "Baseball Bat"));
    take(control, "Bob", "ability:Baseball Bat:bat:strike");
    endCombat(control);
    expect(find(control.state, "V1").blood).toBe(4);
  });

  it("LSJ 20010629: weapon immunity also covers damage outside combat", () => {
    expect(chainsawTargetBlood(true)).toBe(8);
    expect(chainsawTargetBlood(false)).toBe(5);
  });

  it("LSJ 20090304-1: Talbot's Chainsaw's unlock packet is weapon damage", () => {
    expect(chainsawTargetBlood(true)).toBe(8);
  });

  it("LSJ 20100514: an ordinary vampire takes the Chainsaw's 3; Mictlantecuhtli takes none", () => {
    expect(chainsawTargetBlood(false)).toBe(5);
    expect(chainsawTargetBlood(true)).toBe(8);
  });

  it("keeps +1 strength while being immune only to weapons", () => {
    const t = fight([], [], (s) => give(find(s, "W"), "Mictlantecuhtli (G5)"));
    endCombat(t);
    expect(find(t.state, "V1").blood).toBe(4);
  });
});

describe("Mictlantecuhtli (200984) — diablerie payout", () => {
  function diablerie(diablerist: "V1" | "V2") {
    const state = threeSeatGame();
    const mict = give(find(state, "V1"), "Mictlantecuhtli (G5)");
    mict.blood = 2;
    const other = makeMinion("V2", "Alice", { blood: 2, capacity: 5 });
    const torpid = makeMinion("V3", "Alice", { blood: 2, capacity: 5, inTorpor: true });
    state.seats[0]!.minions.push(other, torpid);
    const victim = find(state, "M");
    victim.inTorpor = true;
    victim.blood = 0;
    const before = find(state, "W").blood;
    const engine = new VtesEngine(state, testRegistry);
    engine.commitDiablerie(diablerist, "M");
    return { state, other, torpid, mict, before };
  }

  it("each OTHER ready vampire of his controller gains 1 before the blood hunt", () => {
    const { state, other, torpid, mict, before } = diablerie("V1");
    expect(other.blood).toBe(3);
    expect(torpid.blood).toBe(2);
    expect(mict.blood).toBe(2);
    expect(find(state, "W").blood).toBe(before);
    const payout = state.eventLog.findIndex((e) => e.type === "BloodGained" && e.minion === "V2");
    expect(payout).toBeGreaterThan(state.eventLog.findIndex((e) => e.type === "DiablerieCommitted"));
    expect(state.frames.some((f) => f.kind === "referendum" && f.variant === "bloodHunt")).toBe(true);
  });

  it("does not pay when somebody else commits the diablerie", () => {
    const { other, torpid, mict } = diablerie("V2");
    expect(other.blood).toBe(2);
    expect(torpid.blood).toBe(2);
    expect(mict.blood).toBe(2);
  });
});

function strikeMenu(t: T, seat: string): string[] {
  for (let i = 0; i < 80; i++) {
    const dp = t.engine.decision()!;
    if (dp.seat === seat && ids(t).some((o) => o.startsWith("strike:") || o.includes(":strike"))) return ids(t);
    passive(t);
  }
  throw new Error(`no strike menu for ${seat}`);
}

describe("Lucian, the Perfect (200871)", () => {
  it("keeps +3 bleed", () => {
    const state = threeSeatGame();
    give(find(state, "V1"), "Lucian, the Perfect (G4)");
    find(state, "V1").blood = 6;
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "bleed:V1"]]);
    const af = state.frames.find((f) => f.kind === "action");
    if (af?.kind !== "action") throw new Error("no bleed");
    expect(currentBleed(state, af)).toBe(4);
  });

  it("a hand strike against him costs 1 blood at declaration", () => {
    const t = fight([], [], (s) => give(find(s, "V1"), "Lucian, the Perfect (G4)"));
    take(t, "Bob", "strike:hand");
    endCombat(t);
    expect(find(t.state, "W").blood).toBe(4); // 1 surcharge + 1 damage
    expect(find(t.state, "V1").blood).toBe(5); // the hand strike still lands
  });

  it("the opponent may decline: no surcharge and no strike", () => {
    const t = fight([], [], (s) => give(find(s, "V1"), "Lucian, the Perfect (G4)"));
    expect(strikeMenu(t, "Bob")).toContain("strike:decline");
    take(t, "Bob", "strike:decline");
    endCombat(t);
    expect(find(t.state, "W").blood).toBe(5); // Alice's hand strike only
    expect(find(t.state, "V1").blood).toBe(6);
  });

  it("LSJ 20090528-2-2: a weapon-committed minion cannot decline", () => {
    const t = fight([], [], (s) => {
      give(find(s, "V1"), "Lucian, the Perfect (G4)");
      equip(s, "W", "sr", "Sniper Rifle");
    });
    take(t, "Bob", "ability:Sniper Rifle:sr:snipe");
    const menu = strikeMenu(t, "Bob");
    expect(menu).toContain("ability:Sniper Rifle:sr:strike");
    expect(menu).not.toContain("strike:decline");
  });

  it("LSJ 20090528-2: strikes targeting cards on him pay no surcharge", () => {
    const t = fight([], ["Canine Horde"], (s) => {
      give(find(s, "V1"), "Lucian, the Perfect (G4)");
      equip(s, "V1", "bat", "Baseball Bat");
    });
    take(t, "Bob", "play:Canine Horde:superior");
    expect(find(t.state, "W").blood).toBe(6);
    endCombat(t);
    expect(find(t.state, "V1").attached.some((p) => p.card.id === "bat")).toBe(false);
    expect(find(t.state, "W").blood).toBe(5); // only Alice's ordinary hand strike
  });

  it("LSJ 20031118: Catatonic Fear's post-combat strike still pays the surcharge", () => {
    const t = fight([], ["Catatonic Fear"], (s) => give(find(s, "V1"), "Lucian, the Perfect (G4)"));
    take(t, "Bob", "play:Catatonic Fear:superior");
    endCombat(t);
    expect(find(t.state, "W").blood).toBe(4); // 1 printed cost + 1 surcharge
    expect(find(t.state, "V1").blood).toBe(5); // the after-combat point still lands
  });

  it("LSJ 20090529: an Aid from Bats strike pays the additional cost", () => {
    const taxed = fight([], ["Aid from Bats"], (s) => give(find(s, "V1"), "Lucian, the Perfect (G4)"));
    take(taxed, "Bob", "play:Aid from Bats:basic");
    expect(find(taxed.state, "W").blood).toBe(5);
    const control = fight([], ["Aid from Bats"]);
    take(control, "Bob", "play:Aid from Bats:basic");
    expect(find(control.state, "W").blood).toBe(6);
  });

  it("LSJ 20070829-1: another effect's cost reduction applies to the surcharge", () => {
    const reduced = fight([], ["Aid from Bats"], (s) => {
      give(find(s, "V1"), "Lucian, the Perfect (G4)");
      equip(s, "W", "eye", "Eye of Hazimel");
    });
    take(reduced, "Bob", "play:Aid from Bats:basic");
    // 0 printed + 1 Lucian - 1 Eye = 0 total.
    expect(find(reduced.state, "W").blood).toBe(6);
    const noReduction = fight([], ["Aid from Bats"], (s) => give(find(s, "V1"), "Lucian, the Perfect (G4)"));
    take(noReduction, "Bob", "play:Aid from Bats:basic");
    expect(find(noReduction.state, "W").blood).toBe(5);
  });

  it("LSJ 20090703: an ally pays at declaration; last life ends combat and later damage uses remaining life", () => {
    const hordes = (life: number) => fight([], [], (s) => {
      give(find(s, "V1"), "Lucian, the Perfect (G4)");
      const w = find(s, "W");
      Object.assign(w, { kind: "ally" as const, name: "Shambling Hordes", blood: life, capacity: 3, strength: 0, attached: [] });
      equip(s, "W", "hordes", "Shambling Hordes");
    });
    const survivesPayment = hordes(2);
    endCombat(survivesPayment);
    const dealt = survivesPayment.state.eventLog.filter((e) => e.type === "DamageInflicted" && e.minion === "V1");
    expect(dealt).toHaveLength(1);
    expect(dealt[0]).toMatchObject({ amount: 1 }); // 2 life - 1 paid, not the original 2

    const lastLife = hordes(1);
    endCombat(lastLife);
    expect(lastLife.state.seats[1]!.minions.some((m) => m.id === "W")).toBe(false);
    expect(lastLife.state.eventLog.some((e) => e.type === "DamageInflicted" && e.minion === "V1")).toBe(false);
    expect(find(lastLife.state, "V1").blood).toBe(6);
  });
});

function uncontrolled(id: string, seat: string, opts: Parameters<typeof makeMinion>[2] = {}): MinionState {
  const m = makeMinion(id, seat, opts);
  m.inUncontrolledRegion = true;
  return m;
}
function phase(state: GameState, seat: string, which: "master" | "minion" | "influence") {
  const tf = state.frames[0]!;
  if (tf.kind !== "turn") throw new Error("no turn frame");
  tf.seat = seat;
  tf.phase = which;
  tf.unlockDone = true;
  if (which === "master") tf.masterActionsLeft = 1;
  if (which === "influence") tf.transfersLeft = 4;
}
function attachBrainwash(engine: VtesEngine, regionSeat: string, target: string, controller = "Bob") {
  const h = testRegistry["Brainwash"]!;
  engine.putPermanentInPlay({
    card: { id: "bw", name: "Brainwash" }, seat: controller, controller,
    attachTo: target, uncontrolledSeat: regionSeat,
    statics: h.permanentStatics ?? {}, tags: h.permanentTags ?? [],
  });
}

describe("Brainwash (100245) — uncontrolled attachment", () => {
  it("LSJ 20040728: targets the prey's face-down vampire by position, not by name", () => {
    const state = threeSeatGame();
    state.seats[0]!.uncontrolled = [
      { card: uncontrolled("hidden-a", "Alice", { name: "Hidden A" }), counters: 0 },
      { card: uncontrolled("hidden-b", "Alice", { name: "Hidden B" }), counters: 0 },
    ];
    state.seats[2]!.hand = [{ id: "bw", name: "Brainwash" }];
    phase(state, "Carol", "master");
    const engine = new VtesEngine(state, testRegistry);
    const plays = engine.decision()!.options.filter((o) => o.kind === "playCard" && o.id.startsWith("play:Brainwash"));
    expect(plays).toHaveLength(2);
    expect(plays[0]!.label).toContain("uncontrolled card #1");
    expect(plays[0]!.label).not.toContain("Hidden A");
    expect(plays[0]).toMatchObject({ params: { uncontrolledSeat: "Alice", position: "0" } });
    expect(plays[0]).not.toHaveProperty("params.target");
    runTrace(engine, [["Carol", plays[0]!.id]]);
    for (let i = 0; i < 12 && !state.seats[0]!.uncontrolled[0]!.card.attached.some((p) => p.card.id === "bw"); i++) {
      passive({ state, engine });
    }
    const attached = state.seats[0]!.uncontrolled[0]!.card.attached.find((p) => p.card.id === "bw");
    expect(attached).toBeDefined();
    expect(attached!.controller).toBe("Carol");
    expect(state.seats[0]!.uncontrolled[1]!.card.attached.some((p) => p.card.id === "bw")).toBe(false);
  });

  it("LSJ 20010211: only transfers are barred; other movement, graduation and Banishment return work", () => {
    const state = threeSeatGame();
    const target = uncontrolled("u", "Alice", { capacity: 2 });
    state.seats[0]!.uncontrolled = [
      { card: target, counters: 2 },
      { card: uncontrolled("v", "Alice", { capacity: 4 }), counters: 0 },
    ];
    phase(state, "Alice", "influence");
    const engine = new VtesEngine(state, testRegistry);
    attachBrainwash(engine, "Alice", "u");
    const t = { state, engine };
    expect(ids(t)).not.toContain("inf:add:u");
    expect(ids(t)).not.toContain("inf:take:u");
    expect(ids(t)).toContain("inf:add:v"); // negative space: another vampire is unaffected
    expect(ids(t)).toContain("inf:out:u"); // graduation is not a transfer
    engine.emit({ type: "UncontrolledBloodAdded", seat: "Alice", minion: "u", amount: 1 });
    expect(state.seats[0]!.uncontrolled[0]!.counters).toBe(3); // non-transfer movement still works
    runTrace(engine, [["Alice", "inf:out:u"]]);
    expect(find(state, "u").blood).toBe(2); // excess drains on entry
    expect(find(state, "u").attached.some((p) => p.card.id === "bw")).toBe(true);

    engine.emit({ type: "MovedToUncontrolled", seat: "Alice", minion: "u", home: "lastController" });
    const banished = state.seats[0]!.uncontrolled.find((u) => u.card.id === "u")!;
    expect(banished.card.attachmentsOutOfPlay).toBe(true);
    engine.emit({ type: "UncontrolledBloodRemoved", seat: "Alice", minion: "u", amount: 1 });
    expect(ids(t)).toContain("inf:add:u"); // the stacked effect is out of play until return
    engine.moveUncontrolledToReady("Alice", "u");
    expect(find(state, "u").attached.some((p) => p.card.id === "bw")).toBe(true);
    expect(ids(t)).not.toContain("inf:add:u"); // and it resumes on return
  });

  it("any minion may burn it as a +1 stealth directed action", () => {
    const state = threeSeatGame();
    state.seats[0]!.uncontrolled = [{ card: uncontrolled("u", "Alice"), counters: 0 }];
    phase(state, "Alice", "minion");
    find(state, "V1").blood = 3;
    const engine = new VtesEngine(state, testRegistry);
    attachBrainwash(engine, "Alice", "u");
    const t = { state, engine };
    const opt = ids(t).find((o) => o.startsWith("act:Brainwash:bw:burn:V1"));
    expect(opt).toBeDefined();
    runTrace(engine, [["Alice", opt!]]);
    expect(state.eventLog.find((e) => e.type === "ActionAnnounced")).toMatchObject({ directed: true, target: "Bob" });
    expect(state.eventLog.some((e) => e.type === "StealthModified" && e.delta === 1)).toBe(true);
    for (let i = 0; i < 30 && state.seats[1]!.ashHeap?.some((c) => c.id === "bw") !== true; i++) passive(t);
    expect(state.seats[1]!.ashHeap?.some((c) => c.id === "bw")).toBe(true);
    expect(state.seats[0]!.uncontrolled[0]!.card.attached.some((p) => p.card.id === "bw")).toBe(false);
  });
});

describe("Cadet (100275)", () => {
  it("LSJ 20070322: grants Black Hand only to a controlled Sabbat vampire", () => {
    const state = threeSeatGame();
    const sab = uncontrolled("sab", "Alice", { sect: "sabbat", capacity: 2 });
    state.seats[0]!.uncontrolled = [
      { card: sab, counters: 0 },
      { card: uncontrolled("bh", "Alice", { sect: "sabbat", blackHand: true }), counters: 0 },
      { card: uncontrolled("cam", "Alice", { sect: "camarilla" }), counters: 0 },
      { card: uncontrolled("already", "Alice", { sect: "sabbat" }), counters: 0 },
    ];
    state.seats[0]!.uncontrolled[3]!.card.attached.push({
      card: { id: "old-cadet", name: "Cadet" }, locked: false, usedThisPhase: false, statics: {}, tags: [],
    });
    state.seats[0]!.hand = [{ id: "cadet", name: "Cadet" }];
    phase(state, "Alice", "master");
    const engine = new VtesEngine(state, testRegistry);
    const plays = engine.decision()!.options.filter((o) => o.id.startsWith("play:Cadet"));
    expect(plays).toHaveLength(1);
    expect(testRegistry["Cadet"]!.isTrifle).toBe(true);
    runTrace(engine, [["Alice", plays[0]!.id]]);
    for (let i = 0; i < 12 && !sab.attached.some((p) => p.card.id === "cadet"); i++) passive({ state, engine });
    expect(sab.attached.some((p) => p.card.id === "cadet")).toBe(true);
    expect(isBlackHand(sab)).toBe(false); // not controlled yet
    phase(state, "Alice", "influence");
    state.seats[0]!.uncontrolled[0]!.counters = 2;
    runTrace(engine, [["Alice", "inf:out:sab"]]);
    expect(isBlackHand(sab)).toBe(true);
    sab.sect = "camarilla";
    expect(isBlackHand(sab)).toBe(false);
  });
});

describe("Brainwash + advanced merging (rulebook pp. 38–39)", () => {
  it("LSJ 20030422: a brainwashed advanced vampire can merge; its other cards and counters burn", () => {
    const state = threeSeatGame();
    const base = give(find(state, "V1"), "Theo Bell (G2)");
    Object.assign(base, {
      name: "Theo Bell (G2)", capacity: 5, blood: 3, locked: true,
      disciplines: { dom: "basic" },
    });
    equip(state, "V1", "kevlar", "Kevlar Vest");
    const advanced = give(uncontrolled("adv", "Alice", {
      name: "Theo Bell (G2 ADV)", capacity: 6,
      disciplines: { dom: "superior", pot: "superior" },
    }), "Theo Bell (G2 ADV)");
    const ordinaryBase = uncontrolled("base-copy", "Alice", { name: "Theo Bell (G2)" });
    state.seats[0]!.uncontrolled = [{ card: advanced, counters: 4 }, { card: ordinaryBase, counters: 0 }];
    state.seats[0]!.pool = 10;
    phase(state, "Alice", "influence");
    const engine = new VtesEngine(state, testRegistry);
    attachBrainwash(engine, "Alice", "adv");
    const t = { state, engine };
    const mergeOptions = ids(t).filter((o) => o.startsWith("inf:merge:"));
    expect(mergeOptions).toEqual(["inf:merge:V1:adv"]); // two base printings do not pair
    runTrace(engine, [["Alice", mergeOptions[0]!]]);
    expect(base.name).toBe("Theo Bell (G2 ADV)");
    expect(base.capacity).toBe(6);
    expect(base.disciplines).toEqual({ dom: "superior", pot: "superior" });
    expect(base.blood).toBe(3);
    expect(base.locked).toBe(true);
    expect(base.attached.some((p) => p.card.id === "kevlar")).toBe(true);
    expect(base.attached.some((p) => p.card.name === "Theo Bell (G2)")).toBe(true);
    expect(base.attached.some((p) => p.card.id === "adv")).toBe(true);
    expect(base.attached.some((p) => p.card.id === "bw")).toBe(false);
    expect(state.seats[1]!.ashHeap?.some((c) => c.id === "bw")).toBe(true);
    expect(state.seats[0]!.uncontrolled.some((u) => u.card.id === "adv")).toBe(false);
    expect(state.seats[0]!.pool).toBe(9); // 1 pool cost; the 4 counters did NOT return
    expect(state.frames[0]).toMatchObject({ transfersLeft: 0 });
    expect(state.eventLog.some((e) => e.type === "VampireEnteredPlay" && e.minion === "V1")).toBe(false);
  });
});
