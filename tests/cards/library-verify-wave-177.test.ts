/**
 * Wave 177 — Blissful Agony (100190): ruling assertions that waves 157/162
 * did not name. RTR 19970630, RTR 19941109, TOM 19951216, PIB 20140324,
 * ANK 20200422, LSJ 20100604-1, TOM 19960225, RTR 20020501, LSJ 19971003.
 */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type T = { state: GameState; engine: VtesEngine };

const find = (s: GameState, id: string): MinionState => {
  const m = s.seats.flatMap((x) => x.minions).find((y) => y.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
};
const combat = (s: GameState): CombatFrame | undefined => {
  const f = s.frames.find((x) => x.kind === "combat");
  return f?.kind === "combat" ? f : undefined;
};
const ids = (t: T) => t.engine.decision()?.options.map((o) => o.id) ?? [];

function equip(state: GameState, minion: string, id: string, name: string): void {
  const h = testRegistry[name]!;
  const p: PermanentInPlay = {
    card: { id, name }, locked: false, usedThisPhase: false,
    statics: h.permanentStatics ?? {}, tags: h.permanentTags ?? [],
  };
  find(state, minion).attached.push(p);
}

interface Opts {
  aliceHand?: string[];
  bobHand?: string[];
  v1?: Partial<MinionState>;
  w?: Partial<MinionState>;
  grenade?: boolean;
}
/** Alice's V1 bleeds, Bob's W blocks: the combat starts at its first window. */
function board(o: Opts = {}): T {
  const state = threeSeatGame();
  Object.assign(find(state, "V1"), {
    blood: 8, capacity: 10, disciplines: { val: "superior", ani: "basic", cel: "superior" }, ...o.v1,
  });
  Object.assign(find(state, "W"), {
    blood: 6, capacity: 10, strength: 1, locked: false, disciplines: { aus: "superior" }, ...o.w,
  });
  state.seats[0]!.hand = (o.aliceHand ?? ["Blissful Agony"]).map((name, i) => ({ id: `a${i}`, name }));
  state.seats[1]!.hand = (o.bobHand ?? []).map((name, i) => ({ id: `b${i}`, name }));
  if (o.grenade) equip(state, "W", "fg", "Flash Grenade");
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:W"],
  ]);
  for (let i = 0; i < 20 && !combat(state); i++) {
    const dp = engine.decision()!;
    runTrace(engine, [[dp.seat, "pass"]]);
  }
  return { state, engine };
}

/** Drive on; `want(seat, id)` ranks an option first; `watch` sees every offer. */
function drive(
  t: T,
  want: (seat: string, id: string) => boolean,
  watch: (seat: string, opts: string[]) => void = () => {},
  limit = 120,
): void {
  for (let i = 0; i < limit && t.engine.decision(); i++) {
    const dp = t.engine.decision()!;
    watch(dp.seat, dp.options.map((x) => x.id));
    const pick =
      dp.options.find((x) => want(dp.seat, x.id)) ??
      dp.options.find((x) => x.id === "pass") ??
      dp.options.find((x) => x.id.startsWith("press:end")) ??
      dp.options[0]!;
    runTrace(t.engine, [[dp.seat, pick.id]]);
    if (!combat(t.state) && i > 3 && t.state.frames.length <= 1) break;
  }
}
const baVal = (seat: string, id: string) => seat === "Alice" && id.startsWith("play:Blissful Agony:basic:V1:val");
const baSup = (seat: string, id: string) => seat === "Alice" && id.startsWith("play:Blissful Agony:superior:V1:N:");
const baAni = (seat: string, id: string) => seat === "Alice" && id.startsWith("play:Blissful Agony:basic:V1:a0");
const env = (s: GameState, m: string) =>
  s.eventLog.filter((e) => e.type === "DamageInflicted" && e.minion === m && e.source === null);

describe("Blissful Agony [val] — environmental, dodge-proof damage", () => {
  it("RTR 19970630: the damage is environmental (no source), on the opposing minion only", () => {
    const t = board();
    drive(t, baVal);
    expect(env(t.state, "W").length).toBeGreaterThanOrEqual(1);
    expect(env(t.state, "V1")).toHaveLength(0);
  });
  it("RTR 19941109 / TOM 19951216: inflicted even against a dodge", () => {
    const t = board({ bobHand: ["Dodge"] });
    let dodged = false;
    drive(t, (seat, id) => {
      if (baVal(seat, id)) return true;
      if (seat === "Bob" && id.startsWith("play:Dodge")) { dodged = true; return true; }
      return false;
    });
    expect(dodged).toBe(true); // control: a dodge really was played
    expect(env(t.state, "W").length).toBeGreaterThanOrEqual(1);
  });
  it("PIB 20140324 / RTR 19941109: a 'combat ends' strike ends combat before the damage is applied", () => {
    const t = board({ grenade: true });
    let ended = false;
    drive(t, (seat, id) => {
      if (baVal(seat, id)) return true;
      if (seat === "Bob" && id.startsWith("ability:Flash Grenade:fg:strike")) { ended = true; return true; }
      return false;
    });
    expect(ended).toBe(true);
    expect(combat(t.state)).toBeUndefined();
    expect(env(t.state, "W")).toHaveLength(0);
    // Control: without the grenade strike the same board takes the damage.
    const c = board({ grenade: true });
    drive(c, baVal);
    expect(env(c.state, "W").length).toBeGreaterThanOrEqual(1);
  });
  it("ANK 20200422: a combatant going to torpor during first strike ends combat before the damage", () => {
    const t = board({ bobHand: ["Quick Jab"], aliceHand: ["Blissful Agony"] });
    find(t.state, "V1").blood = 0; // blood 0 is not torpor (p. 21); the next damage is
    let jabbed = false;
    drive(t, (seat, id) => {
      if (baVal(seat, id)) return true;
      if (seat === "Bob" && id.startsWith("play:Quick Jab")) { jabbed = true; return true; }
      return false;
    });
    expect(jabbed).toBe(true);
    expect(find(t.state, "V1").inTorpor).toBe(true);
    expect(combat(t.state)).toBeUndefined();
    expect(env(t.state, "W")).toHaveLength(0);
  });
});

describe("Blissful Agony [ani] — TOM 19960225", () => {
  it("TOM 19960225: the +1 is part of the hand strike's own damage (one packet, the striker's source, not environmental)", () => {
    const t = board({ v1: { strength: 1 }, w: { blood: 8, strength: 1 } });
    const before = find(t.state, "W").blood;
    drive(t, (seat, id) => baAni(seat, id));
    const hits = t.state.eventLog.flatMap((e) => (e.type === "DamageInflicted" && e.minion === "W" ? [e] : []));
    expect(hits.length).toBeGreaterThanOrEqual(1);
    expect(hits[0]!.source).toBe("V1");
    expect(env(t.state, "W")).toHaveLength(0);
    // base strength 1 + 1 from the card = 2 in a single packet
    expect(hits[0]!.amount).toBe(2);
    expect(before - find(t.state, "W").blood).toBeGreaterThanOrEqual(2);
  });
});

describe("Blissful Agony [VAL] — queued combats", () => {
  it("LSJ 20100604-1: not offered when the opposing vampire is on his way to torpor", () => {
    const t = board();
    const dp0 = ids(t).some((o) => o.startsWith("play:Blissful Agony:superior:V1:N:"));
    // control: offered with a ready foe (first window may be a later one)
    let offered = dp0;
    for (let i = 0; i < 20 && !offered && t.state.frames.length > 1; i++) {
      const dp = t.engine.decision()!;
      runTrace(t.engine, [[dp.seat, dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id]]);
      offered = ids(t).some((o) => o.startsWith("play:Blissful Agony:superior:V1:N:"));
    }
    expect(offered).toBe(true);
    // W goes to torpor: rebuild the decision and the option is gone.
    find(t.state, "W").inTorpor = true;
    t.engine = new VtesEngine(t.state, testRegistry);
    expect(ids(t).some((o) => o.startsWith("play:Blissful Agony:superior:"))).toBe(false);
  });

  it("RTR 20020501: not offered when a combat is already queued (and offered without one)", () => {
    const hit = (t: T) => {
      let seen = false;
      for (let i = 0; i < 25 && t.state.frames.length > 1; i++) {
        if (ids(t).some((o) => o.startsWith("play:Blissful Agony:superior:V1:N:"))) seen = true;
        const dp = t.engine.decision()!;
        runTrace(t.engine, [[dp.seat, dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id]]);
      }
      return seen;
    };
    expect(hit(board())).toBe(true); // control
    const q = board();
    combat(q.state)!.queuedFollowupCombat = { acting: "W", opposing: "N", via: "psyche" };
    q.engine = new VtesEngine(q.state, testRegistry);
    expect(hit(q)).toBe(false);
  });

  const psycheOffered = (t: T) => {
    let seen = false;
    drive(t, (seat, id) => baSup(seat, id), (_s, opts) => {
      if (opts.some((o) => o.startsWith("play:Psyche!:superior"))) seen = true;
    });
    return seen;
  };
  it("LSJ 19971003: after Blissful Agony queued a combat, Psyche! [CEL] cannot be used", () => {
    // Control: the same board without Blissful Agony offers Psyche! at end of round.
    expect(psycheOffered(board({ aliceHand: ["Psyche!"] }))).toBe(true);
    expect(psycheOffered(board({ aliceHand: ["Blissful Agony", "Psyche!"] }))).toBe(false);
  });

  it("RTR 20020501 / ANK 20191219: Telepathic Tracking [AUS] continues the combat and Blissful Agony's new combat is lost", () => {
    const t = board({ bobHand: ["Telepathic Tracking"] });
    let tracked = false;
    let newCombat = false;
    drive(
      t,
      (seat, id) => {
        if (baSup(seat, id)) return true;
        if (seat === "Bob" && id.startsWith("play:Telepathic Tracking:superior")) { tracked = true; return true; }
        return false;
      },
      () => {
        const cf = combat(t.state);
        if (cf && cf.opposing === "N") newCombat = true;
      },
    );
    expect(tracked).toBe(true); // control: the continuation really was offered and played
    expect(newCombat).toBe(false);
  });
  it("control: without Tracking the same play does start the new combat (W acting, N opposing)", () => {
    const t = board();
    let seen = false;
    drive(t, baSup, () => {
      const cf = combat(t.state);
      if (cf && cf.acting === "W" && cf.opposing === "N") seen = true;
    });
    expect(seen).toBe(true);
  });
  it("ANK 20191219: Tracking cannot be played after Psyche! (negative; the bar is Psyche!-only)", () => {
    const run = (alice: string[]) => {
      let queued = false;
      const t = board({ aliceHand: alice, bobHand: ["Telepathic Tracking"] });
      let seen = false;
      drive(t, (seat, id) => seat === "Alice" && id.startsWith("play:Psyche!:superior"), (seat, opts) => {
        queued = !!combat(t.state)?.queuedFollowupCombat;
        const offered = seat === "Bob" && opts.some((o) => o.startsWith("play:Telepathic Tracking:superior"));
        if (offered && (alice.length === 0 || queued)) seen = true;
      });
      return seen;
    };
    expect(run([])).toBe(true); // control
    expect(run(["Psyche!"])).toBe(false);
  });
});
