/**
 * Wave 346 — ruling-named tests for Hourglass of the Mind, Domain of
 * Evernight, Enkil Cog and The Book of Going Forth by Night, written from the
 * rulings' sentences.
 */
import { describe, expect, it } from "vitest";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeAlly, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const ids = (e: VtesEngine) => e.decision()!.options.map((o) => o.id);

describe("multi-discipline cards count as requiring the discipline being used (LSJ 20011204-3 / PIB 20130704)", () => {
  function hourglass(disc: Record<string, "basic" | "superior">) {
    const state = threeSeatGame();
    state.seats[0]!.minions[0]!.disciplines = disc;
    state.seats[0]!.hand = [{ id: "hg", name: "Hourglass of the Mind" }];
    return new VtesEngine(state, testRegistry);
  }
  it("LSJ 20011204-3: Hourglass — a vampire with only [pot] can play the [pot] mode, not the [tem] mode", () => {
    const o = ids(hourglass({ pot: "basic" }));
    expect(o).toContain("play:Hourglass of the Mind:basic:V1:pot:hg");
    expect(o).not.toContain("play:Hourglass of the Mind:basic:V1:tem:hg");
  });
  it("PIB 20130704: Hourglass — a vampire with only [tem] can play the [tem] mode, not the [pot] mode", () => {
    const o = ids(hourglass({ tem: "basic" }));
    expect(o).toContain("play:Hourglass of the Mind:basic:V1:tem:hg");
    expect(o).not.toContain("play:Hourglass of the Mind:basic:V1:pot:hg");
  });
  it("LSJ 20011204-3 / PIB 20130704: Domain of Evernight — the [tem] mode needs [tem], the [obf] mode needs [obf]", () => {
    const mk = (disc: Record<string, "basic" | "superior">) => {
      const state = threeSeatGame();
      state.seats[0]!.minions[0]!.disciplines = disc;
      state.seats[0]!.minions[0]!.blood = 5;
      state.seats[0]!.hand = [{ id: "de", name: "Domain of Evernight" }];
      const engine = new VtesEngine(state, testRegistry);
      runTrace(engine, [["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
      return ids(engine);
    };
    const withTem = mk({ tem: "basic" });
    expect(withTem).toContain("play:Domain of Evernight:basic:V1:tem:de");
    const withObf = mk({ obf: "basic" });
    expect(withObf).not.toContain("play:Domain of Evernight:basic:V1:tem:de");
  });
});

describe("Enkil Cog 'played after resolution' (PIB 20150915)", () => {
  it("PIB 20150915: offered only once the bleed has resolved (action.afterResolution), not while it is being resolved", () => {
    const state = threeSeatGame();
    Object.assign(state.seats[0]!.minions[0]!, { capacity: 10, blood: 5 });
    state.seats[0]!.hand = [{ id: "cog", name: "Enkil Cog" }];
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]]);
    expect(ids(engine).some((i) => i.includes("Enkil Cog"))).toBe(false);
    for (let i = 0; i < 16 && engine.decision()!.window !== "action.afterResolution"; i++) engine.choose("pass");
    expect(engine.decision()!.window).toBe("action.afterResolution");
    expect(ids(engine).some((i) => i.includes("Enkil Cog"))).toBe(true);
  });
});

describe("The Book of Going Forth by Night rulings", () => {
  it("TOM 19960226-1: stealing the ally needs no requirements — a bearer with no [ser] of its own steals it", () => {
    const state = threeSeatGame();
    const v1 = state.seats[0]!.minions[0]!;
    Object.assign(v1, { blood: 5, strength: 1, disciplines: {} });
    const ally = makeAlly("A", "Bob", 3);
    state.seats[1]!.minions.push(ally);
    v1.attached.push({
      card: { id: "book", name: "The Book of Going Forth by Night" },
      locked: false, usedThisPhase: false,
      statics: testRegistry["The Book of Going Forth by Night"]!.permanentStatics ?? {},
      tags: [],
    });
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [
      ["Alice", "bleed:V1"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:A"], ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ]);
    ally.blood = 0;
    engine.decision();
    const stolen = state.seats[0]!.minions.find((m) => m.id === "A");
    expect(stolen).toBeDefined();
    expect(stolen!.locked).toBe(true);
    expect(state.seats[1]!.minions.some((m) => m.id === "A")).toBe(false);
  });
  // ANK 20220816: not applicable — Imbued incapacitation is the Imbued expansion's change; no Imbued exist in this pool.
});
