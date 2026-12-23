/**
 * Verification wave 372 — Baltimore Purge (3.128, ruling ids 100128.*).
 *
 * Printed: "Requires a vampire. If this vampire is Ravnos, this is a +1 stealth
 * action. Put this card on this vampire. During your unlock phase, burn this
 * card and each other Methuselah chooses a ready vampire they control who is
 * not older than this vampire; if you control a ready Lasombra, you choose
 * the vampires instead; this vampire and the chosen vampires go to torpor."
 *
 * Rulings: LSJ 20050111 (no time between the choosing and the torpor),
 * PIB 20121028 (not an action: Secure Haven does not protect),
 * ANK 20210529 (with a ready Lasombra the chosen may not be older than the
 * acting vampire).
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine, currentStealth } from "../../src/engine/index.ts";
import { makeMinion, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (s: GameState, id: string): MinionState => s.seats.flatMap((x) => x.minions).find((m) => m.id === id)!;
type Entry = MinionState["attached"][number];
const purge = (id: string): Entry =>
  ({ card: { id, name: "Baltimore Purge" }, locked: false, usedThisPhase: false, statics: {}, tags: [] }) as Entry;
const last = (id: string) => id.split(":").pop();

// ---------------------------------------------------------------------------
// The action: +1 stealth only for a Ravnos; puts the card on the actor.
// ---------------------------------------------------------------------------
function played(clan: string | null) {
  const state = threeSeatGame();
  const turn = state.frames.find((f) => f.kind === "turn")!;
  if (turn.kind !== "turn") throw new Error("no turn");
  turn.phase = "minion";
  turn.unlockDone = true;
  turn.edgeDone = true;
  turn.unlockAbilitiesDone = true;
  Object.assign(find(state, "V1"), { clan, locked: false, blood: 3 });
  state.seats[0]!.hand = [{ id: "bp", name: "Baltimore Purge" }];
  const engine = new VtesEngine(state, testRegistry);
  const o = engine.decision()!.options.find((x) => x.id.startsWith("play:Baltimore Purge:"));
  expect(o, "Baltimore Purge offered").toBeDefined();
  engine.choose(o!.id);
  for (let i = 0; i < 8 && !state.frames.some((f) => f.kind === "action"); i++) {
    const dp = engine.decision();
    if (!dp) break;
    engine.choose(dp.options.find((x) => x.id === "pass")?.id ?? dp.options[0]!.id);
  }
  const af = state.frames.find((f) => f.kind === "action");
  if (!af || af.kind !== "action") throw new Error("no action frame");
  return { state, engine, stealth: currentStealth(state, af.actionId) };
}

describe("Baltimore Purge (100128) — the action", () => {
  it("printed: a Ravnos performs it at +1 stealth", () => {
    expect(played("Ravnos").stealth).toBe(1);
  });
  it("printed: a non-Ravnos gets no stealth (positive control above)", () => {
    expect(played("Brujah").stealth).toBe(0);
  });
  it("printed 'put this card on this vampire': it ends up attached to the actor", () => {
    const { state, engine } = played("Ravnos");
    for (let i = 0; i < 12 && state.frames.some((f) => f.kind === "action"); i++) {
      const dp = engine.decision();
      if (!dp) break;
      engine.choose(dp.options.find((x) => x.id === "pass")?.id ?? dp.options[0]!.id);
    }
    expect(find(state, "V1").attached.some((p) => p.card.name === "Baltimore Purge")).toBe(true);
    expect(find(state, "W").attached.some((p) => p.card.name === "Baltimore Purge")).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// The unlock-phase effect.
// ---------------------------------------------------------------------------
function scan(
  state: GameState,
  engine: VtesEngine,
  pick: (ids: string[], seat: string) => string | null = (ids) => ids[0] ?? null,
) {
  const seen: Array<{ seat: string; ids: string[] }> = [];
  for (let i = 0; i < 300; i++) {
    const dp = engine.decision();
    if (!dp) break;
    const ids = dp.options.map((o) => o.id).filter((id) => id.includes(":purgeChoose:"));
    if (ids.length > 0) {
      seen.push({ seat: dp.seat as string, ids });
      const answer = pick(ids, dp.seat as string);
      if (!answer) break;
      engine.choose(answer);
      continue;
    }
    if (state.eventLog.some((e) => e.type === "WentToTorpor") || state.eventLog.some((e) => e.type === "PermanentBurned")) {
      // settled once the effect has run to completion
      if (!state.frames.some((f) => f.kind === "choice")) break;
    }
    const p = dp.options.find((o) => o.id === "pass") ?? dp.options.find((o) => o.id === "end") ?? dp.options[0]!;
    engine.choose(p.id);
  }
  return seen;
}

function game(arrange: (s: GameState) => void = () => {}) {
  const state = threeSeatGame();
  find(state, "V1").attached.push(purge("pc"));
  find(state, "V1").capacity = 5;
  arrange(state);
  return { state, engine: new VtesEngine(state, testRegistry) };
}
const inTorpor = (s: GameState, id: string) => find(s, id).inTorpor;
const ready = (s: GameState, id: string, cap: number, extra: Partial<MinionState> = {}) => {
  Object.assign(find(s, id), { capacity: cap, inTorpor: false, ...extra });
};

describe("Baltimore Purge (100128) — unlock phase", () => {
  it("printed: each other Methuselah chooses their own ready not-older vampire; all go to torpor, the card burns", () => {
    const { state, engine } = game((s) => {
      ready(s, "W", 4); ready(s, "M", 5); ready(s, "N", 3);
    });
    const seen = scan(state, engine);
    expect(seen.map((x) => x.seat)).toEqual(["Bob", "Carol"]);
    expect(seen[0]!.ids.map(last).sort()).toEqual(["M", "W"]);
    expect(seen[1]!.ids.map(last)).toEqual(["N"]);
    expect(inTorpor(state, "V1")).toBe(true);
    expect(inTorpor(state, "N")).toBe(true);
    expect(["W", "M"].filter((id) => inTorpor(state, id))).toHaveLength(1);
    expect(find(state, "V1").attached.some((p) => p.card.name === "Baltimore Purge")).toBe(false);
  });

  it("LSJ 20050111: nothing goes to torpor while a choice is still open (and the torpor does arrive)", () => {
    const { state, engine } = game((s) => { ready(s, "W", 4); ready(s, "M", 5); ready(s, "N", 3); });
    let tornBeforeLast = false;
    scan(state, engine, (ids, seat) => {
      if (seat === "Carol" && (inTorpor(state, "W") || inTorpor(state, "M") || inTorpor(state, "V1"))) tornBeforeLast = true;
      return ids[0]!;
    });
    expect(tornBeforeLast).toBe(false);
    expect(inTorpor(state, "N")).toBe(true);
    expect(inTorpor(state, "V1")).toBe(true);
  });

  it("printed 'not older than this vampire': an older vampire is not a choice, an equal one is", () => {
    const { state, engine } = game((s) => {
      find(s, "V1").capacity = 4;
      ready(s, "W", 5); ready(s, "M", 4); ready(s, "N", 3);
    });
    const seen = scan(state, engine);
    expect(seen[0]!.ids.map(last)).toEqual(["M"]);
    expect(inTorpor(state, "M")).toBe(true);
    expect(inTorpor(state, "W")).toBe(false);
  });

  it("printed 'ready': a torpid vampire is not a choice; a seat with none ready chooses nothing", () => {
    const { state, engine } = game((s) => {
      ready(s, "W", 4, { inTorpor: true }); ready(s, "M", 4, { inTorpor: true }); ready(s, "N", 3);
    });
    const seen = scan(state, engine);
    expect(seen.map((x) => x.seat)).toEqual(["Carol"]);
    expect(inTorpor(state, "N")).toBe(true);
    expect(inTorpor(state, "V1")).toBe(true);
  });

  it("PIB 20121028: ready includes a LOCKED vampire (not an action, nothing to protect him)", () => {
    const { state, engine } = game((s) => {
      ready(s, "W", 4, { locked: true }); ready(s, "M", 4, { inTorpor: true }); ready(s, "N", 3, { inTorpor: true });
    });
    const seen = scan(state, engine);
    expect(seen[0]!.ids.map(last)).toEqual(["W"]);
  });

  it("PIB 20121028: not an action, so a vampire with a Secure Haven on him can still be chosen", () => {
    const { state, engine } = game((s) => {
      ready(s, "W", 4); ready(s, "M", 4, { inTorpor: true }); ready(s, "N", 3, { inTorpor: true });
      find(s, "W").attached.push({
        card: { id: "sh", name: "Secure Haven" }, locked: false, usedThisPhase: false,
        statics: { untargetableByOthers: true }, tags: ["Secure Haven", "location"],
      } as Entry);
    });
    const seen = scan(state, engine, (ids) => ids[0]!);
    expect(seen[0]!.ids.map(last)).toEqual(["W"]);
    expect(inTorpor(state, "W")).toBe(true);
  });

  it("ANK 20210529: with a ready Lasombra the CONTROLLER chooses, still not older than the bearer", () => {
    const { state, engine } = game((s) => {
      s.seats[0]!.minions.push(makeMinion("L", "Alice", { clan: "Lasombra", capacity: 6 }));
      find(s, "V1").capacity = 4;
      ready(s, "W", 5); ready(s, "M", 4); ready(s, "N", 3);
    });
    const seen = scan(state, engine);
    expect(seen.map((x) => x.seat)).toEqual(["Alice", "Alice"]);
    expect(seen[0]!.ids.map(last)).toEqual(["M"]);
    expect(seen[1]!.ids.map(last)).toEqual(["N"]);
  });

  it("printed 'ready Lasombra': a torpid Lasombra leaves the choice to the others (positive control above)", () => {
    const { state, engine } = game((s) => {
      s.seats[0]!.minions.push(makeMinion("L", "Alice", { clan: "Lasombra", capacity: 6, inTorpor: true }));
      ready(s, "W", 4); ready(s, "M", 4); ready(s, "N", 3);
    });
    const seen = scan(state, engine);
    expect(seen.map((x) => x.seat)).toEqual(["Bob", "Carol"]);
  });

  it("printed 'During YOUR unlock phase': Carol's copy does not fire in Bob's unlock phase, only in Carol's", () => {
    const { state, engine } = game((s) => {
      s.seats[0]!.minions[0]!.attached = [];
      find(s, "N").attached.push(purge("pc2"));
      ready(s, "W", 4); ready(s, "M", 4); ready(s, "N", 4);
    });
    let firedInTurnOf: string | null = null;
    for (let i = 0; i < 40 && firedInTurnOf === null; i++) {
      const dp = engine.decision();
      if (!dp) break;
      if (dp.options.some((o) => o.id.includes(":purgeChoose:"))) {
        const turn = state.frames.find((f) => f.kind === "turn");
        firedInTurnOf = turn?.kind === "turn" ? turn.seat : null;
        break;
      }
      engine.choose(dp.options.find((o) => o.id === "pass")?.id ?? dp.options.find((o) => o.id === "end")?.id ?? dp.options[0]!.id);
    }
    expect(firedInTurnOf).toBe("Carol");
  });

  it("an unasked seat: a Methuselah whose ready vampires are all older than the bearer is not asked at all", () => {
    const { state, engine } = game((s) => {
      find(s, "V1").capacity = 3;
      ready(s, "W", 5); ready(s, "M", 5); ready(s, "N", 3);
    });
    const seen = scan(state, engine);
    expect(seen.map((x) => x.seat)).toEqual(["Carol"]);
    expect(inTorpor(state, "W")).toBe(false);
    expect(inTorpor(state, "N")).toBe(true);
  });
});
