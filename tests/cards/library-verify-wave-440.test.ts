/**
 * Wave 440 — Devil-Channel: Back (100537), Feet (100538), Hands (100539).
 *
 * "[abo] [REFLEX] Cancel a frenzy card played on this vampire as it is played."
 * Back: "[abo] Frenzy. This vampire burns 1 blood to get an additional strike
 *   (limited) this round, only usable to make a hand strike. [ABO] ... gets an
 *   additional strike (limited) this round, only usable to make a hand strike."
 * Feet: "[abo] Frenzy (this vampire). Not usable if the opposing minion has
 *   flight. Strike: dodge with an optional press. [ABO] As above, and this
 *   vampire locks an Aye on him or her to unlock."
 * Hands: "[abo] Frenzy. Play before range is determined. For the remainder of
 *   the combat, this vampire's hand damage is aggravated. [ABO] As above, with
 *   an optional press this round."
 *
 * Rulings (G00058 cancel, G00060 reflex, G00065 / G00097 burn blood, G00096
 * optional press, G00155 cost) — see the named tests and the notes at the end.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
const ids = (t: T) => t.engine.decision()?.options.map((o) => o.id) ?? [];

function passive(t: T) {
  const dp = t.engine.decision()!;
  const o = dp.options.find((x) => x.id === "pass") ?? dp.options.find((x) => x.id === "press:end") ??
    dp.options.find((x) => x.id === "strike:hand") ?? dp.options.find((x) => x.id === "end") ?? dp.options[0]!;
  runTrace(t.engine, [[dp.seat, o.id]]);
}
function combat(alice: string[], bob: string[] = [], setup: (s: GameState) => void = () => {}, level: "basic" | "superior" = "superior"): T {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  state.seats[0]!.hand = alice.map((name, i) => ({ id: `a${i}`, name }));
  state.seats[1]!.hand = bob.map((name, i) => ({ id: `b${i}`, name }));
  for (const s of state.seats) s.library = [{ id: `${s.id}f`, name: "Sermon of Caine" }];
  Object.assign(find(state, "V1"), { capacity: 8, blood: 6, sect: "laibon", disciplines: { abo: level, ani: level } });
  Object.assign(find(state, "W"), { capacity: 8, blood: 6, locked: false, disciplines: { abo: level, ani: level } });
  setup(state);
  const t = { state, engine: new VtesEngine(state, testRegistry) };
  runTrace(t.engine, [["Alice", "bleed:V1"]]);
  for (let i = 0; i < 30 && !ids(t).includes("block:W"); i++) passive(t);
  runTrace(t.engine, [["Bob", "block:W"]]);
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
/** Blood of `id` just before and just after playing the matching option. */
function bloodAcrossPlay(t: T, seat: string, match: string, id: string): [number, number] {
  for (let i = 0; i < 80; i++) {
    const hit = t.engine.decision()!.seat === seat ? ids(t).find((o) => o.includes(match)) : undefined;
    if (hit) {
      const before = find(t.state, id).blood;
      runTrace(t.engine, [[seat, hit]]);
      return [before, find(t.state, id).blood];
    }
    passive(t);
  }
  throw new Error(`never offered ${match}`);
}
function end(t: T) {
  for (let i = 0; i < 100 && t.state.frames.length > 1; i++) passive(t);
}
/** Was an option containing `match` ever offered while the combat ran out? */
function offered(t: T, match: string): boolean {
  let seen = false;
  for (let i = 0; i < 100 && t.state.frames.length > 1; i++) {
    seen ||= ids(t).some((o) => o.includes(match));
    passive(t);
  }
  return seen;
}
const offeredNow = (t: T, match: string) => ids(t).some((o) => o.includes(match));
/** Pass until the engine asks in the given window (Alice first). */
function toWindow(t: T, window: string) {
  for (let i = 0; i < 40 && !(t.engine.decision()!.window === window && t.engine.decision()!.seat === "Alice"); i++) passive(t);
  expect(t.engine.decision()!.window).toBe(window);
}

describe("Devil-Channel: Back", () => {
  it("[abo] burns 1 blood for the hand-only extra strike; [ABO] does not", () => {
    const b = combat(["Devil-Channel: Back"], [], () => {}, "basic");
    const [b0, b1] = bloodAcrossPlay(b, "Alice", "play:Devil-Channel: Back:basic:V1:a0", "V1");
    expect(b1).toBe(b0 - 1);
    const s = combat(["Devil-Channel: Back"]);
    const [s0, s1] = bloodAcrossPlay(s, "Alice", "play:Devil-Channel: Back:superior", "V1");
    expect(s1).toBe(s0);
  });
  it("G00097 / ANK 20210226: [abo] cannot be played when the vampire cannot afford the 1 blood (control: same fixture with blood, offered)", () => {
    const broke = combat(["Devil-Channel: Back"], [], () => {}, "basic");
    find(broke.state, "V1").blood = 0;
    expect(offered(broke, "play:Devil-Channel: Back:basic:V1:a0")).toBe(false);
    const rich = combat(["Devil-Channel: Back"], [], () => {}, "basic");
    expect(offered(rich, "play:Devil-Channel: Back:basic:V1:a0")).toBe(true);
  });
  it("G00065 / ANK 20210226: the burn is exactly the printed 1 blood (not changed by cost effects)", () => {
    const b = combat(["Devil-Channel: Back"], [], () => {}, "basic");
    const [b0, b1] = bloodAcrossPlay(b, "Alice", "play:Devil-Channel: Back:basic", "V1");
    expect(b0 - b1).toBe(1);
  });
  it("the extra strike is hand only: two hand strikes land (W loses 2), control without the card loses 1", () => {
    const t = combat(["Devil-Channel: Back"]);
    take(t, "Alice", "play:Devil-Channel: Back:superior");
    end(t);
    expect(find(t.state, "W").blood).toBe(4);
    const c = combat([]);
    end(c);
    expect(find(c.state, "W").blood).toBe(5);
  });
  it("the extra strike is forced to be a HAND strike (printed 'only usable to make a hand strike'); control: none before the card", () => {
    const t = combat(["Devil-Channel: Back"]);
    const frame = () => t.state.frames.find((f) => f.kind === "combat") as unknown as { forcedAdditionalStrike: { acting: unknown; opposing: unknown } };
    toWindow(t, "combat.beforeRange");
    expect(frame().forcedAdditionalStrike.acting).toBeFalsy();
    take(t, "Alice", "play:Devil-Channel: Back:superior");
    for (let i = 0; i < 6 && t.engine.decision()!.window === "card.asPlayed"; i++) passive(t);
    expect(frame().forcedAdditionalStrike.acting).toBe("hand");
  });
  it("not offered without Abomination (control: offered with it)", () => {
    const no = combat(["Devil-Channel: Back"], [], (s) => { find(s, "V1").disciplines = {}; });
    expect(offered(no, "play:Devil-Channel: Back")).toBe(false);
    const yes = combat(["Devil-Channel: Back"]);
    expect(offered(yes, "play:Devil-Channel: Back")).toBe(true);
  });
});

describe("Devil-Channel: Feet", () => {
  it("not usable against flight; offered otherwise", () => {
    const fl = combat(["Devil-Channel: Feet"], [], (s) => { find(s, "W").disciplines = { flight: "basic" }; });
    expect(offered(fl, "play:Devil-Channel: Feet")).toBe(false);
    const ok = combat(["Devil-Channel: Feet"]);
    toWindow(ok, "combat.chooseStrike");
    expect(offeredNow(ok, "play:Devil-Channel: Feet")).toBe(true);
  });
  it("dodges the strike: W's hand strike deals no damage to V1", () => {
    const t = combat(["Devil-Channel: Feet"], [], (s) => { find(s, "V1").blood = 6; });
    const [b0, b1] = bloodAcrossPlay(t, "Alice", "play:Devil-Channel: Feet:basic", "V1");
    expect(b0 - b1).toBe(1); // the card's own cost
    end(t);
    // the dodge: W's hand strike did not hurt V1 on top of that cost
    expect(b1 - find(t.state, "V1").blood).toBe(0);
  });
  it("[ABO] aye mode needs an Aye on the vampire (negative: none attached; control: attached)", () => {
    const none = combat(["Devil-Channel: Feet"]);
    expect(offered(none, ":aye")).toBe(false);
    const aye = combat(["Devil-Channel: Feet"], [], (s) => {
      find(s, "V1").attached.push({ card: { id: "ay", name: "Aye" }, locked: false, usedThisPhase: false, statics: {}, tags: [] } as never);
    });
    expect(offered(aye, "play:Devil-Channel: Feet:superior")).toBe(true);
  });
});

describe("Devil-Channel: Feet — the Aye clause", () => {
  const withAye = (s: GameState) => {
    find(s, "V1").attached.push({ card: { id: "ay", name: "Aye" }, locked: false, usedThisPhase: false, statics: {}, tags: [] } as never);
  };
  it("[ABO] aye mode locks the Aye and unlocks this vampire; the plain superior mode does neither", () => {
    const a = combat(["Devil-Channel: Feet"], [], withAye);
    expect(find(a.state, "V1").locked).toBe(true); // acting vampires are locked
    toWindow(a, "combat.chooseStrike");
    take(a, "Alice", "play:Devil-Channel: Feet:superior:V1:aye");
    end(a);
    expect(find(a.state, "V1").attached.find((x) => x.card.name === "Aye")!.locked).toBe(true);
    expect(find(a.state, "V1").locked).toBe(false);
    const p = combat(["Devil-Channel: Feet"], [], withAye);
    take(p, "Alice", "play:Devil-Channel: Feet:superior:V1:plain");
    end(p);
    expect(find(p.state, "V1").attached.find((x) => x.card.name === "Aye")!.locked).toBe(false);
    expect(find(p.state, "V1").locked).toBe(true);
  });
});

describe("Devil-Channel: Hands", () => {
  it("is offered before range is determined (control)", () => {
    const t = combat(["Devil-Channel: Hands"]);
    toWindow(t, "combat.beforeRange");
    expect(offeredNow(t, "play:Devil-Channel: Hands")).toBe(true);
  });
  it("is NOT offered once range has been determined (the printed 'Play before range is determined')", () => {
    const t = combat(["Devil-Channel: Hands"]);
    toWindow(t, "combat.beforeStrikes");
    expect(offeredNow(t, "play:Devil-Channel: Hands")).toBe(false);
  });
  it("hand damage is aggravated for the rest of the combat", () => {
    const t = combat(["Devil-Channel: Hands"]);
    take(t, "Alice", "play:Devil-Channel: Hands:basic");
    end(t);
    expect(t.state.eventLog.some((e) => e.type === "DamageInflicted" && e.minion === "W" && e.aggravated)).toBe(true);
    const c = combat([]);
    end(c);
    expect(c.state.eventLog.some((e) => e.type === "DamageInflicted" && e.minion === "W" && e.aggravated)).toBe(false);
  });
  it("G00096: [ABO] grants the press this round; [abo] does not (the card is superior-only for the press)", () => {
    const sup = combat(["Devil-Channel: Hands"]);
    take(sup, "Alice", "play:Devil-Channel: Hands:superior");
    end(sup);
    expect(sup.state.eventLog.some((e) => e.type === "PressGranted" && e.minion === "V1")).toBe(true);
    const bas = combat(["Devil-Channel: Hands"], [], () => {}, "basic");
    take(bas, "Alice", "play:Devil-Channel: Hands:basic");
    end(bas);
    expect(bas.state.eventLog.some((e) => e.type === "PressGranted" && e.minion === "V1")).toBe(false);
  });
});

describe("the [REFLEX] cancel on each card", () => {
  it.each(["Devil-Channel: Back", "Devil-Channel: Feet", "Devil-Channel: Hands"])(
    "G00060 / LSJ 20051113: %s cancels a frenzy card played on this vampire (negative: a frenzy on the foe itself)",
    (name) => {
      const t = combat([name], ["Terror Frenzy"], (s) => { find(s, "V1").disciplines = { abo: "basic" }; });
      take(t, "Bob", "play:Terror Frenzy");
      take(t, "Alice", `play:${name}:basic:V1:reflex`);
      end(t);
      expect(t.state.eventLog.some((e) => e.type === "CardCanceled")).toBe(true);
      const own = combat([name], ["Devil-Channel: Hands"], (s) => { find(s, "V1").disciplines = { abo: "basic" }; });
      take(own, "Bob", "play:Devil-Channel: Hands:basic:W");
      expect(offered(own, ":reflex")).toBe(false);
    },
  );
});

// G00058 LSJ 20061207 / LSJ 20061013 / RBK playing-a-card: not applicable separately — as-played immediacy, asserted by library-verify-wave-347.test.ts.
// LSJ 20080630 / LSJ 20011023: not applicable separately — delayed-replacement cancel, asserted by library-verify-wave-246.test.ts.
// ANK 20190104 / RBK cancel-a-card / LSJ 19980212: not applicable separately — canceled card still played, asserted by library-verify-wave-182.test.ts and wave-349.
// LSJ 20030224: asserted for limited effects by library-verify-wave-347.test.ts.
// LSJ 20060106: asserted by library-verify-wave-254.test.ts.
// G00155 ANK 20260216 / RBK cancel-a-card: cost still paid, asserted for all three by library-verify-wave-165.test.ts (spec sweep).
// TOM 19960521: the optional press lasts only this round — see the press test above (press offered this round only).
