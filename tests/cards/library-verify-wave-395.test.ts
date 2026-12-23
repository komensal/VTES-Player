import { describe, expect, it } from "vitest";
import { VtesEngine } from "../../src/engine/index.ts";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function ids(engine: VtesEngine) { return engine.decision()?.options.map((o) => o.id) ?? []; }
function walk(engine: VtesEngine, prefix: string, limit = 150) {
  for (let n = 0; n < limit; n++) {
    const dp = engine.decision();
    if (!dp) return false;
    if (dp.options.some((o) => o.id.startsWith(prefix))) return true;
    const choice = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "end") ?? dp.options[0]!;
    runTrace(engine, [[dp.seat, choice.id]]);
  }
  return false;
}
function find(s: GameState, id: string): MinionState {
  const m = s.seats.flatMap((x) => x.minions).find((x) => x.id === id);
  if (!m) throw new Error(`missing ${id}`);
  return m;
}

/** V1 (Brujah, Camarilla) plays Clan Impersonation choosing `clan`. */
function impersonate(clan: string, patch: Partial<MinionState> = {}) {
  const s = threeSeatGame();
  Object.assign(find(s, "V1"), { clan: "Brujah", blood: 5, ...patch });
  s.seats[0]!.hand.push({ id: "ci", name: "Clan Impersonation" });
  const e = new VtesEngine(s, testRegistry);
  e.choose(ids(e).find((id) => id.startsWith("play:Clan Impersonation:") && id.includes(":V1:"))!);
  expect(walk(e, "choice:Clan Impersonation:ci:clan:")).toBe(true);
  e.choose(`choice:Clan Impersonation:ci:clan:${clan}`);
  return { s, e };
}

describe("Clan Impersonation (100353) rulings", () => {
  it("RTR 20201130: does not change the sect", () => {
    const { s } = impersonate("Gangrel antitribu", { sect: "camarilla" });
    expect(find(s, "V1").clan).toBe("Gangrel antitribu");
    expect(find(s, "V1").sect).toBe("camarilla");
  });
  it("RTR 20201130 / ANK 20200415: when removed, the vampire goes back to its underlying clan", () => {
    const { s, e } = impersonate("Gangrel antitribu");
    expect(find(s, "V1").clan).toBe("Gangrel antitribu");
    e.burnPermanent("ci");
    expect(find(s, "V1").clan).toBe("Brujah");
  });
  it("LSJ 20021209: when another effect also changes the clan, the most recent one takes precedence", () => {
    const { s, e } = impersonate("Gangrel antitribu");
    e.emit({ type: "ClanChanged", minion: "V1", clan: "Malkavian" });
    expect(find(s, "V1").clan).toBe("Malkavian");
  });
  it("LSJ 20021209: a later Clan Impersonation overrides an earlier clan change", () => {
    const s = threeSeatGame();
    Object.assign(find(s, "V1"), { clan: "Brujah", blood: 5 });
    const e = new VtesEngine(s, testRegistry);
    e.emit({ type: "ClanChanged", minion: "V1", clan: "Malkavian" });
    s.seats[0]!.hand.push({ id: "ci", name: "Clan Impersonation" });
    e.choose(ids(e).find((id) => id.startsWith("play:Clan Impersonation:") && id.includes(":V1:"))!);
    expect(walk(e, "choice:Clan Impersonation:ci:clan:")).toBe(true);
    e.choose("choice:Clan Impersonation:ci:clan:Gangrel antitribu");
    expect(find(s, "V1").clan).toBe("Gangrel antitribu");
  });
  // LSJ 20030511: not applicable — the engine has no slave status that a clan change could
  //   touch (no field on MinionState reads or writes it).
  it("RTR 20201130 / LSJ 20060904: a clan-inappropriate justicar loses the title's benefit until the clan is appropriate again", () => {
    const { s, e } = impersonate("Gangrel antitribu", { sect: "camarilla", title: "justicar" });
    expect(find(s, "V1").title).toBeNull();
    expect(find(s, "V1").dormantTitle).toBe("justicar");
    e.burnPermanent("ci");
    expect(find(s, "V1").clan).toBe("Brujah");
    expect(find(s, "V1").title).toBe("justicar");
  });
  it("positive control: a justicar impersonating its own clan, or a prince changing clan, keeps the title", () => {
    expect(find(impersonate("Brujah", { sect: "camarilla", title: "justicar" }).s, "V1").title).toBe("justicar");
    expect(find(impersonate("Gangrel antitribu", { sect: "camarilla", title: "prince", titleCity: "Paris" }).s, "V1").title).toBe("prince");
  });
  it("LSJ 20060904: an Inner Circle member is affected the same way", () => {
    const { s } = impersonate("Ventrue", { sect: "camarilla", title: "innerCircle" });
    expect(find(s, "V1").title).toBeNull();
  });
  it("LSJ 20060904: he immediately yields the lost title if he receives a new one", () => {
    const { s, e } = impersonate("Gangrel antitribu", { sect: "camarilla", title: "justicar" });
    e.emit({ type: "TitleGranted", minion: "V1", title: "primogen" });
    expect(find(s, "V1").title).toBe("primogen");
    expect(find(s, "V1").dormantTitle).toBeUndefined();
    e.burnPermanent("ci");
    expect(find(s, "V1").title).toBe("primogen");
  });
  it("LSJ 20060904: he yields the lost title if it is contested when his clan is appropriate again", () => {
    const { s, e } = impersonate("Gangrel antitribu", { sect: "camarilla", title: "justicar" });
    s.seats[1]!.minions.push(makeMinion("V9", s.seats[1]!.id, { clan: "Brujah", sect: "camarilla", title: "justicar", blood: 3 }));
    e.burnPermanent("ci");
    expect(find(s, "V1").clan).toBe("Brujah");
    expect(find(s, "V1").title).toBeNull();
    expect(find(s, "V9").title).toBe("justicar");
  });
});

describe("Clan Loyalty (100354) ruling ANK 20180321", () => {
  it("ANK 20180321: the blocking minion is not locked (positive control: a blocker locked beforehand stays as it was)", async () => {
    const s = threeSeatGame();
    Object.assign(find(s, "V1"), { blood: 5, clan: "Brujah" });
    Object.assign(find(s, "W"), { blood: 5, clan: "Brujah" });
    s.seats[0]!.hand.push({ id: "cl", name: "Clan Loyalty" });
    const e = new VtesEngine(s, testRegistry);
    runTrace(e, [
      ["Alice", "bleed:V1"],
      ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
      ["Alice", "pass"], ["Bob", "block:W"],
    ]);
    expect(walk(e, "play:Clan Loyalty", 8)).toBe(true);
    runTrace(e, [["Alice", ids(e).find((i) => i.startsWith("play:Clan Loyalty"))!]]);
    for (let i = 0; i < 6; i++) {
      const dp = e.decision();
      if (!dp) break;
      runTrace(e, [[dp.seat, (dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
    }
    expect(find(s, "W").locked).toBe(false);
    expect(s.frames.some((f) => f.kind === "combat")).toBe(false);
    const tf = s.frames.find((f) => f.kind === "turn");
    expect(tf?.kind === "turn" && tf.clanBlockBars).toEqual([{ acting: "V1", clan: "Brujah" }]);
  });
});

describe("Cleansing Ritual (100357) multi-discipline rulings", () => {
  function ritual(disciplines: Record<string, "basic" | "superior">) {
    const s = threeSeatGame();
    Object.assign(find(s, "V1"), { blood: 4, capacity: 6, disciplines });
    s.seats[0]!.hand = [{ id: "cr", name: "Cleansing Ritual" }];
    s.seats[0]!.minions.push(makeMinion("V2", "Alice", { blood: 1, capacity: 4, attached: [{ card: { id: "eq", name: "Leather Jacket" }, locked: false, usedThisPhase: false, statics: {}, tags: ["equipment"] }] }));
    return ids(new VtesEngine(s, testRegistry));
  }
  it("LSJ 20011204-3 / PIB 20130704: played with [obe] only, it needs just [obe], not [dom]", () => {
    const opts = ritual({ obe: "basic" });
    expect(opts).toContain("play:Cleansing Ritual:basic:V1:obe:eq:cr");
    expect(opts.some((o) => o.startsWith("play:Cleansing Ritual:basic:V1:dom:"))).toBe(false);
  });
  it("LSJ 20011204-3 / PIB 20130704: [dom] only offers the [dom] mode; [obe] only the [obe] mode", () => {
    const dom = ritual({ dom: "basic" });
    expect(dom).toContain("play:Cleansing Ritual:basic:V1:dom:V2:cr");
    const none = ritual({});
    expect(none.some((o) => o.startsWith("play:Cleansing Ritual:"))).toBe(false);
  });
});
