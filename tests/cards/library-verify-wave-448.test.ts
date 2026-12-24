/**
 * Wave 448 — Dual Form (100592), Dread Gaze (100586), Earth Swords (100602),
 * Earthshock (100604): ruling-named tests. Dual Form's pair-burn is built in
 * this wave (MinionState.dualGroup, notifyLeaveReady).
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine, capacityOf, disciplinesOf } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (s: GameState, id: string): MinionState => {
  const m = s.seats.flatMap((x) => x.minions).find((x) => x.id === id);
  if (!m) throw new Error(id);
  return m;
};
const has = (s: GameState, id: string): boolean => s.seats.some((x) => x.minions.some((m) => m.id === id));
const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];

function passUntil(engine: VtesEngine, done: () => boolean, max = 60): void {
  for (let i = 0; i < max && !done(); i++) {
    const d = engine.decision();
    if (!d) return;
    runTrace(engine, [[d.seat, d.options.some((o) => o.id === "pass") ? "pass" : d.options[0]!.id]]);
  }
}

function game(v1: Partial<MinionState> = {}) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), {
    blood: 5, capacity: 5, locked: false, disciplines: { pro: "superior" }, clan: "Gangrel", sect: "camarilla", ...v1,
  });
  return { state, engine: new VtesEngine(state, testRegistry) };
}

/** Play Dual Form at superior with `actorId` and wait for the copy `cardId`. */
function dualForm(g: { state: GameState; engine: VtesEngine }, actorId: string, cardId: string, amount = 0): void {
  g.state.seats[0]!.hand.push({ id: cardId, name: "Dual Form" });
  const opt = ids(g.engine).find((o) => o.startsWith(`play:Dual Form:superior:${actorId}:`) && o.endsWith(`:${amount}:${cardId}`));
  if (!opt) throw new Error(`Dual Form not offered: ${ids(g.engine).join(",")}`);
  runTrace(g.engine, [["Alice", opt]]);
  passUntil(g.engine, () => has(g.state, cardId) && !g.state.frames.some((f) => f.kind === "action" || f.kind === "cardPlay"));
  if (!has(g.state, cardId)) throw new Error("no copy");
  // let the action finish: back to the actor's own turn window
  passUntil(g.engine, () => !g.state.frames.some((f) => f.kind === "action" || f.kind === "cardPlay"));
}

describe("Dual Form (100592)", () => {
  it("RTR 19990712: capacity is never reduced below one (positive control: 5 → 4)", () => {
    const low = game({ capacity: 2, blood: 2 });
    dualForm(low, "V1", "df");
    expect(capacityOf(find(low.state, "V1"))).toBe(1);
    expect(capacityOf(find(low.state, "df"))).toBe(1);
    // a further reduction cannot take it below one
    find(low.state, "V1").permanentCapacityDelta = -3;
    expect(capacityOf(find(low.state, "V1"))).toBe(1);
    const normal = game();
    dualForm(normal, "V1", "df");
    expect(capacityOf(find(normal.state, "V1"))).toBe(4);
  });

  it("LSJ 20050116-1: only clan, sect, capacity and disciplines are copied — not title, infernal, scarce", () => {
    const g = game({ title: "bishop", infernal: true, scarce: true } as Partial<MinionState>);
    dualForm(g, "V1", "df");
    const copy = find(g.state, "df");
    expect(copy.clan).toBe("Gangrel");
    expect(copy.sect).toBe("camarilla");
    expect(disciplinesOf(copy).pro).toBe("superior");
    expect(copy.title).toBeNull();
    expect(copy.infernal).toBeUndefined();
    expect(copy.scarce).toBeUndefined();
    // positive control: the original keeps them
    expect(find(g.state, "V1").title).toBe("bishop");
    expect(find(g.state, "V1").infernal).toBe(true);
  });

  it("LSJ 20050116-2: the capacity reduction happens first, so the copy also has the reduced capacity", () => {
    const g = game();
    dualForm(g, "V1", "df");
    expect(capacityOf(find(g.state, "df"))).toBe(4);
    expect(capacityOf(find(g.state, "V1"))).toBe(4);
  });

  it("ANK 20170226: disciplines are copied at resolution (incl. additional ones); later gains are not copied", () => {
    const g = game({ disciplines: { pro: "superior", ani: "basic" } });
    dualForm(g, "V1", "df");
    const copy = find(g.state, "df");
    expect(disciplinesOf(copy).ani).toBe("basic");
    expect(disciplinesOf(copy).pro).toBe("superior");
    g.engine.emit({ type: "DisciplineGained", minion: "V1", discipline: "cel" });
    expect(disciplinesOf(find(g.state, "V1")).cel).toBe("basic");
    expect(disciplinesOf(copy).cel).toBeUndefined();
  });

  it("LSJ 20050117-1: if one of the pair leaves the ready region, the other is burned (torpor and burn)", () => {
    for (const leaver of ["V1", "df"] as const) {
      const other = leaver === "V1" ? "df" : "V1";
      const g = game();
      dualForm(g, "V1", "df");
      expect(find(g.state, "df").dualGroup).toBeDefined();
      expect(find(g.state, "df").dualGroup).toBe(find(g.state, "V1").dualGroup);
      g.engine.sendToTorpor(leaver);
      expect(find(g.state, leaver).inTorpor, `${leaver} went to torpor`).toBe(true);
      expect(has(g.state, other), `${other} burned`).toBe(false);
    }
    const burn = game();
    dualForm(burn, "V1", "df");
    burn.engine.burnMinion("df");
    expect(has(burn.state, "df")).toBe(false);
    expect(has(burn.state, "V1")).toBe(false);
  });

  it("LSJ 20050117-1: burning the other does not burn the first again — one clean burn each, a unrelated vampire is untouched", () => {
    const g = game();
    dualForm(g, "V1", "df");
    const bystander = g.state.seats[0]!.minions.filter((m) => m.id !== "V1" && m.id !== "df");
    g.engine.burnMinion("V1");
    expect(has(g.state, "V1")).toBe(false);
    expect(has(g.state, "df")).toBe(false);
    for (const b of bystander) expect(has(g.state, b.id)).toBe(true);
    // the card of the copy went to the ash heap exactly once
    expect((g.state.seats[0]!.ashHeap ?? []).filter((c) => c.id === "df")).toHaveLength(1);
  });

  it("LSJ 20050117-2: with several Dual Forms of the same vampire, all the others burn when one leaves — whatever the chain", () => {
    const g = game();
    dualForm(g, "V1", "df1");
    // second copy of the original
    Object.assign(find(g.state, "V1"), { locked: false, playedSinceUnlock: [] });
    find(g.state, "V1").blood = 4;
    dualForm(g, "V1", "df2");
    // a copy of a copy: df1 acts
    const df1 = find(g.state, "df1");
    df1.locked = false;
    df1.blood = 4;
    df1.disciplines = { pro: "superior" };
    g.state.seats[0]!.hand.push({ id: "df3", name: "Dual Form" });
    passUntil(g.engine, () => ids(g.engine).some((o) => o.startsWith("play:Dual Form:superior:df1:")), 80);
    const opt = ids(g.engine).find((o) => o.startsWith("play:Dual Form:superior:df1:") && o.includes("df3"));
    expect(opt, "a copy of a copy must be playable").toBeDefined();
    runTrace(g.engine, [["Alice", opt!]]);
    passUntil(g.engine, () => has(g.state, "df3"));
    expect(has(g.state, "df3")).toBe(true);
    expect(find(g.state, "df3").dualGroup).toBe(find(g.state, "V1").dualGroup);
    const members = ["V1", "df1", "df2", "df3"];
    expect(members.every((id) => find(g.state, id).dualGroup === find(g.state, "V1").dualGroup)).toBe(true);
    g.engine.burnMinion("df3");
    for (const id of members) expect(has(g.state, id), `${id} burned`).toBe(false);
  });

  it("LSJ 20051103: the capacity reduction is permanent — the copy leaving does not restore it, and it survives torpor and the uncontrolled region", () => {
    const g = game();
    dualForm(g, "V1", "df");
    g.engine.sendToTorpor("df");
    expect(has(g.state, "df")).toBe(true); // in torpor, but...
    expect(find(g.state, "df").inTorpor).toBe(true);
    expect(has(g.state, "V1")).toBe(false); // the other is burned
    // positive control on a vampire that survives: reduction is on the record
    const h = game();
    dualForm(h, "V1", "df");
    const rec = find(h.state, "V1");
    expect(rec.permanentCapacityDelta).toBe(-1);
    rec.inUncontrolledRegion = true;
    expect(capacityOf(rec)).toBe(4);
  });

  it("basic [pro]: unlocks the actor, and a second Dual Form may unlock the vampire AGAIN in the same minion phase", () => {
    const g = game({ disciplines: { pro: "basic" } });
    g.state.seats[0]!.hand.push({ id: "dfa", name: "Dual Form" }, { id: "dfb", name: "Dual Form" });
    const first = ids(g.engine).find((o) => o.startsWith("play:Dual Form:basic:V1:") && o.includes("dfa"));
    expect(first).toBeDefined();
    runTrace(g.engine, [["Alice", first!]]);
    passUntil(g.engine, () => ids(g.engine).some((o) => o.startsWith("play:Dual Form:basic:V1:")), 60);
    expect(find(g.state, "V1").locked).toBe(false);
    // not unique: a second copy is playable straight away
    expect(ids(g.engine).some((o) => o.startsWith("play:Dual Form:basic:V1:") && o.includes("dfb"))).toBe(true);
  });

  it("negative space: the basic mode creates no copy and no pair", () => {
    const g = game({ disciplines: { pro: "basic" } });
    g.state.seats[0]!.hand.push({ id: "df", name: "Dual Form" });
    const opt = ids(g.engine).find((o) => o.startsWith("play:Dual Form:basic:V1:"));
    expect(opt).toBeDefined();
    expect(ids(g.engine).some((o) => o.startsWith("play:Dual Form:superior"))).toBe(false);
    runTrace(g.engine, [["Alice", opt!]]);
    passUntil(g.engine, () => !g.state.frames.some((f) => f.kind === "action"));
    expect(has(g.state, "df")).toBe(false);
    expect(find(g.state, "V1").dualGroup).toBeUndefined();
    expect(capacityOf(find(g.state, "V1"))).toBe(5);
  });

  it("\"You may move up to 2 blood\": 0, 1 or 2 is the controller's choice, capped by the actor's blood", () => {
    const offered = (blood: number) => {
      const g = game({ blood });
      g.state.seats[0]!.hand.push({ id: "df", name: "Dual Form" });
      return ids(g.engine).filter((o) => o.startsWith("play:Dual Form:superior:V1:")).map((o) => o.split(":").slice(-2, -1)[0]);
    };
    // the card costs 2 blood, paid before the move
    expect(offered(5)).toEqual(["0", "1", "2"]);
    expect(offered(3)).toEqual(["0", "1"]);
    expect(offered(2)).toEqual(["0"]);
    for (const n of [0, 1, 2]) {
      const g = game({ blood: 5 });
      dualForm(g, "V1", "df", n);
      expect(find(g.state, "df").blood).toBe(n);
      expect(find(g.state, "V1").blood).toBe(3 - n);
      
    }
  });

  it("LSJ 20050805: Dual Forms going to torpor at the same time — the controller chooses which one to keep, the rest burn", () => {
    for (const keep of ["V1", "df1", "df2"]) {
      const g = game();
      dualForm(g, "V1", "df1");
      Object.assign(find(g.state, "V1"), { locked: false, playedSinceUnlock: [] });
      find(g.state, "V1").blood = 4;
      dualForm(g, "V1", "df2");
      for (const id of ["V1", "df1", "df2"]) find(g.state, id).blood = 0;
      g.engine.torporTogether(() => {
        for (const id of ["V1", "df1", "df2"]) g.engine.applyEnvironmentalDamage(id, 1, false);
      });
      const d = g.engine.decision();
      expect(d?.seat).toBe("Alice");
      const offers = d!.options.map((o) => o.id).filter((o) => o.includes(":dualKeep:"));
      expect(offers.map((o) => o.split(":").pop()).sort()).toEqual(["V1", "df1", "df2"]);
      // nothing has arrived or burned before the answer
      expect(["V1", "df1", "df2"].every((id) => has(g.state, id) && !find(g.state, id).inTorpor)).toBe(true);
      runTrace(g.engine, [["Alice", offers.find((o) => o.endsWith(":" + keep))!]]);
      for (const id of ["V1", "df1", "df2"]) {
        expect(has(g.state, id), `${id} after keeping ${keep}`).toBe(id === keep);
      }
      expect(find(g.state, keep).inTorpor).toBe(true);
    }
  });

  it("LSJ 20050805: positive control — only one copy going to torpor needs no choice; the other burns at once", () => {
    const g = game();
    dualForm(g, "V1", "df");
    find(g.state, "V1").blood = 0;
    find(g.state, "df").blood = 0;
    g.engine.torporTogether(() => g.engine.applyEnvironmentalDamage("V1", 1, false));
    expect(g.engine.decision()?.options.some((o) => o.id.includes(":dualKeep:"))).toBe(false);
    expect(find(g.state, "V1").inTorpor).toBe(true);
    expect(has(g.state, "df")).toBe(false);
  });

  it("LSJ 20050805: negative space — an unrelated vampire hit together with a pair is not part of the choice and keeps going", () => {
    const g = game();
    dualForm(g, "V1", "df");
    const other = g.state.seats.flatMap((x) => x.minions).find((m) => m.id !== "V1" && m.id !== "df")!;
    for (const m of [find(g.state, "V1"), find(g.state, "df"), other]) m.blood = 0;
    g.engine.torporTogether(() => {
      for (const id of ["V1", "df", other.id]) g.engine.applyEnvironmentalDamage(id, 1, false);
    });
    const offers = g.engine.decision()!.options.map((o) => o.id).filter((o) => o.includes(":dualKeep:"));
    expect(offers.map((o) => o.split(":").pop()).sort()).toEqual(["V1", "df"]);
    runTrace(g.engine, [["Alice", offers[0]!]]);
    expect(find(g.state, other.id).inTorpor).toBe(true);
  });
});
