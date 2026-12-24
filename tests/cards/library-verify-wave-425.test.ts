// Wave 425: ruling-id coverage for Cryptic Rider (3.478) and Disarming Presence (3.550).
// Cryptic Rider: LSJ 19980107 / PIB 20150105. Disarming Presence: RTR 19941109,
// RTR 19970425, PIB 20150105 / LSJ 19980107.
import { describe, expect, it } from "vitest";
import type { GameState, ReferendumFrame } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { makeMinion, runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const pass3: Array<[string, string]> = [["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"]];

function ref(state: GameState): ReferendumFrame {
  const f = state.frames.find((x) => x.kind === "referendum");
  if (!f || f.kind !== "referendum") throw new Error("no referendum");
  return f;
}

/** Alice's V1 calls Anarchist Uprising; `grantSeat` (if any) holds a Cryptic Rider grant. */
function callGame(grantSeat?: number, tweak?: (s: GameState) => void) {
  const state = threeSeatGame();
  state.seats[0]!.minions[0]!.title = "prince";
  state.seats[0]!.minions[0]!.disciplines = { pre: "superior" };
  state.seats[0]!.hand.push({ id: "au1", name: "Anarchist Uprising" }, { id: "dp1", name: "Disarming Presence" }, { id: "cb", name: "Cheval de Bataille" });
  Object.assign(state.seats[0]!.minions[0]!, { sect: "sabbat" });
  state.seats[1]!.minions[0]!.title = "prince";
  if (grantSeat !== undefined) state.seats[grantSeat]!.autoPassReferendum = { thisTurnOnly: true };
  tweak?.(state);
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [["Alice", "play:Anarchist Uprising"], ...pass3, ...pass3, ...pass3, ...pass3]);
  return { state, engine };
}
const offers = (e: VtesEngine, prefix: string) =>
  (e.decision()?.options ?? []).some((o) => o.id.startsWith(prefix));

describe("Cryptic Rider (100478): 'a vampire you control calls'", () => {
  it("positive control: the caller's own seat holding the grant makes the referendum pass automatically", () => {
    const { state } = callGame(0);
    // an automatically passing referendum is never polled: it resolves as passed at once
    expect(state.frames.some((f) => f.kind === "referendum" && f.autoPass !== true)).toBe(false);
    expect(state.eventLog.some((e) => e.type === "ReferendumResolved" && e.passed)).toBe(true);
    expect(state.seats[0]!.autoPassReferendum).toBeUndefined(); // consumed: only the NEXT referendum
  });
  it("negative: another Methuselah's grant does not make Alice's referendum automatic, and stays unspent", () => {
    const { state } = callGame(1);
    expect(ref(state).autoPass).toBeFalsy(); // polled normally
    expect(state.eventLog.some((e) => e.type === "ReferendumResolved")).toBe(false);
    expect(state.seats[1]!.autoPassReferendum).toEqual({ thisTurnOnly: true });
  });
  it("PIB 20150105: Cryptic Rider is still playable after a referendum that is automatically passing", () => {
    const state = threeSeatGame();
    state.seats[0]!.minions[0]!.title = "prince";
    state.seats[0]!.hand.push({ id: "au1", name: "Anarchist Uprising" }, { id: "cr", name: "Cryptic Rider" });
    state.seats[0]!.autoPassReferendum = { thisTurnOnly: true };
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "play:Anarchist Uprising"], ...pass3, ...pass3, ...pass3, ...pass3]);
    let seen = false;
    for (let i = 0; i < 12 && engine.decision(); i++) {
      if (offers(engine, "play:Cryptic Rider")) { seen = true; break; }
      const dp = engine.decision()!;
      engine.choose(dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id);
    }
    expect(seen).toBe(true);
  });
  // LSJ 19980107: a vote-count / "during a referendum" effect in an auto-passing referendum does nothing — the
  // withheld-offer half is pinned for Cheval de Bataille (wave-389) and Disarming Presence below.
});

describe("Disarming Presence (100550): automatic passing and timing rulings", () => {
  it("positive control: offered in a normal poll before any vote", () => {
    const { engine } = callGame();
    expect(engine.decision()!.window).toBe("referendum.polling");
    expect(offers(engine, "play:Disarming Presence")).toBe(true);
  });
  it("PIB 20150105 / LSJ 19980107: an automatically passing referendum skips polling, so it is never offered", () => {
    const { state, engine } = callGame(0);
    expect(state.eventLog.some((e) => e.type === "ReferendumResolved" && e.passed)).toBe(true);
    const windows: string[] = [];
    for (let i = 0; i < 8 && engine.decision(); i++) {
      const dp = engine.decision()!;
      windows.push(dp.window);
      expect(offers(engine, "play:Disarming Presence")).toBe(false);
      engine.choose(dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id);
    }
    expect(windows).not.toContain("referendum.polling");
  });
  it("RTR 19970425: the vampire is locked when it casts its votes (not before, not at the tally)", () => {
    const { state, engine } = callGame();
    runTrace(engine, [["Alice", "play:Disarming Presence:basic"], ...pass3]);
    const bobW = state.seats[1]!.minions[0]!;
    expect(bobW.locked).toBe(false);
    for (let i = 0; i < 6 && engine.decision()!.seat !== "Bob"; i++) {
      const dp = engine.decision()!;
      engine.choose(dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id);
    }
    expect(bobW.locked).toBe(false); // not locked merely by the card being in play
    runTrace(engine, [["Bob", "vote:W:against"]]);
    expect(bobW.locked).toBe(true);
  });
  // RTR 19941109: not applicable here — locking is a side effect, so a locked vampire still votes; pinned with
  // positive and negative assertions in vampire-votes.test.ts ("[PRE] spares the player's own vampires, and a locked vampire still votes").
});

describe("Cheval de Bataille (100337): automatically passing referendum (PIB 20150105 / LSJ 19980107)", () => {
  it("positive control: offered in a normal poll", () => {
    const { engine } = callGame();
    expect(offers(engine, "play:Cheval de Bataille")).toBe(true);
  });
  it("never offered when the referendum passes automatically (polling is skipped)", () => {
    const { state, engine } = callGame(0);
    expect(state.eventLog.some((e) => e.type === "ReferendumResolved" && e.passed)).toBe(true);
    for (let i = 0; i < 8 && engine.decision(); i++) {
      expect(offers(engine, "play:Cheval de Bataille")).toBe(false);
      const dp = engine.decision()!;
      engine.choose(dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id);
    }
  });
});

describe("Cheval de Bataille (100337): 'Requires a ready titled Sabbat vampire'", () => {
  const cheval = (tweak: (s: GameState) => void) => offers(callGame(undefined, tweak).engine, "play:Cheval de Bataille");
  it("positive control: a ready titled Sabbat vampire (the default fixture)", () => {
    expect(cheval(() => {})).toBe(true);
  });
  it("negative: an untitled Sabbat vampire is not enough", () => {
    expect(cheval((s) => { Object.assign(s.seats[0]!.minions[0]!, { title: null }); })).toBe(false);
  });
  it("negative: a titled non-Sabbat vampire is not enough", () => {
    expect(cheval((s) => { Object.assign(s.seats[0]!.minions[0]!, { sect: "camarilla" }); })).toBe(false);
  });
  it("rules-judge (opus) SURE: 'ready' means not in torpor — the locked acting caller qualifies", () => {
    const { state } = callGame();
    expect(state.seats[0]!.minions[0]!.locked).toBe(true);
    expect(cheval(() => {})).toBe(true);
  });
  it("only the acting minion plays action modifiers: a titled Sabbat non-acting vampire does not qualify an untitled caller", () => {
    expect(
      cheval((s) => {
        Object.assign(s.seats[0]!.minions[0]!, { title: null });
        s.seats[0]!.minions.push(makeMinion("V2", "Alice", { title: "bishop", sect: "sabbat" }));
      }),
    ).toBe(false);
  });
});
