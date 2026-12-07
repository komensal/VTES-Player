/**
 * Wave 195 — Alia 3.39 / Ambrosius 3.44 ruling tests (Akhenaten/Alia/Ambrosius
 * hard case, continued from wave 194).
 *
 * Alia: ANK 20180111, LSJ 19980303, LSJ 20020218, LSJ 20080205-2, LSJ 20060417.
 * Ambrosius: LSJ 20010627/20010629/20090304-1 (immune), RBK retainer + LSJ
 * 20100204/20040518-2/20100302-1 (put in play ignoring requirements).
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { disciplinesOf, VtesEngine } from "../../src/engine/index.ts";
import { makeAlly, makeMinion, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function ally(state: GameState, name: string, id: string, extra: Partial<MinionState> = {}): MinionState {
  const stats = testRegistry[name]!.allyEntry!(null);
  const self: PermanentInPlay = {
    card: { id, name }, locked: false, usedThisPhase: false, statics: stats.statics, tags: stats.tags,
  };
  const m = makeAlly(id, "Alice", 2, { name, strength: 1, disciplines: { ...(stats.disciplines ?? {}) }, attached: [self], ...extra });
  state.seats[0]!.minions.push(m);
  return m;
}
const ids = (engine: VtesEngine): string[] => engine.decision()?.options.map((o) => o.id) ?? [];

describe("Alia: meets missing disciplines (G00083 / G00085)", () => {
  /** Bob's vampire bleeds Alice; Alice holds Telepathic Counter [aus] and only Alia can play it. */
  function bleeded() {
    const state = threeSeatGame();
    const alia = ally(state, "Alia, God's Messenger", "alia");
    state.seats[0]!.hand.push({ id: "tc", name: "Telepathic Counter" });
    const turn = state.frames[0]!;
    if (turn.kind === "turn") turn.seat = "Carol";
    const engine = new VtesEngine(state, testRegistry);
    engine.choose("bleed:N");
    return { state, alia, engine };
  }
  function offerWhenReacting(engine: VtesEngine): string[] {
    for (let i = 0; i < 12; i++) {
      const dp = engine.decision();
      if (!dp) return [];
      if (dp.seat === "Alice" && dp.options.some((o) => o.id.startsWith("play:Telepathic Counter"))) {
        return dp.options.map((o) => o.id);
      }
      engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
    }
    return [];
  }

  it("ANK 20180111: one grant is only the inferior version — Telepathic Counter basic offered, superior never", () => {
    const { engine } = bleeded();
    const offered = offerWhenReacting(engine);
    expect(offered.some((id) => id.startsWith("play:Telepathic Counter:basic:alia"))).toBe(true);
    expect(offered.some((id) => id.startsWith("play:Telepathic Counter:superior"))).toBe(false);
  });

  it("LSJ 19980303: while able to play [aus] cards she does not actually have a superior Discipline", () => {
    const { alia } = bleeded();
    expect(disciplinesOf(alia)).toEqual({ aus: "basic", obe: "basic" });
    expect(disciplinesOf(alia).aus).not.toBe("superior");
  });

  // LSJ 20020218: not applicable — it limits several *similar effects* combined to
  // meet a multi-Discipline card; Alia has one printed grant, and a card needing a
  // Discipline she lacks (e.g. [pot]) is never offered (negative below).
  it("LSJ 20020218 (negative): a card needing a Discipline outside her grant is not offered", () => {
    const state = threeSeatGame();
    ally(state, "Alia, God's Messenger", "alia");
    state.seats[0]!.hand.push({ id: "h", name: "Hide" }); // not an [aus]/[obe] card
    const opts = ids(new VtesEngine(state, testRegistry)).filter((id) => id.includes(":alia"));
    expect(opts.some((id) => id.startsWith("play:Hide"))).toBe(false);
  });

  // LSJ 20080205-2 / LSJ 20060417: not applicable — they cover cards *associated with
  // an effect* that supplies the Discipline (Pack Alpha → Raven Spy); Alia's grant is
  // her own printed text, with no associated employed/played cards.
});

describe("Ambrosius: immune and ignoring requirements (G00026 / G00110)", () => {
  function game() {
    const state = threeSeatGame();
    const amb = ally(state, "Ambrosius, The Ferryman", "amb");
    state.seats[0]!.ashHeap = [{ id: "raven", name: "Raven Spy" }];
    return { state, amb, engine: new VtesEngine(state, testRegistry) };
  }

  it("LSJ 20010627 / LSJ 20010629 / LSJ 20090304-1: immune = damage not inflicted, even environmental, even unpreventable", () => {
    const { amb, engine } = game();
    engine.applyEnvironmentalDamage(amb.id, 3, false);
    expect(amb.blood).toBe(2);
    expect(amb.inTorpor).toBe(false);
  });

  it("LSJ 20010627 (negative): aggravated damage is not prevented", () => {
    const { amb, engine } = game();
    engine.applyEnvironmentalDamage(amb.id, 1, true);
    expect(amb.blood).toBe(1);
  });

  it("RBK retainer: a retriever's retainer needing [ani] comes in at the inferior version (1 life, not 2)", () => {
    const { state, engine } = game();
    state.seats[0]!.minions.push(makeMinion("V9", "Alice", {})); // no [ani]
    engine.choose("act:Ambrosius, The Ferryman:amb:retrieve:raven:V9");
    for (let i = 0; i < 12 && state.seats[0]!.ashHeap?.some((c) => c.id === "raven"); i++) {
      const dp = engine.decision();
      if (!dp) break;
      engine.choose((dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id);
    }
    const v = state.seats[0]!.minions.find((m) => m.id === "V9")!;
    const raven = v.attached.find((e) => e.card.id === "raven");
    expect(raven).toBeDefined();
    expect(raven!.life).toBe(1);
    expect(raven!.counters).toBe(3);
  });

  it("LSJ 20100204 (negative): no ready vampire to receive it — no retrieve option", () => {
    const { state } = game();
    state.seats[0]!.minions = state.seats[0]!.minions.filter((m) => m.kind !== "vampire");
    expect(ids(new VtesEngine(state, testRegistry)).some((id) => id.includes(":retrieve:"))).toBe(false);
  });

  // LSJ 20040518-2: not applicable — retainers have no X cost and the retrieved
  // card is moved, not played; LSJ 20100302-1: not applicable — it moves no minion.
});

// RBK equip / RBK recruit-ally: not applicable — Ambrosius only moves a RETAINER from the
// ash heap to a vampire; he neither equips nor recruits an ally (RBK employ-retainer is
// pinned by the inferior-version test above).
