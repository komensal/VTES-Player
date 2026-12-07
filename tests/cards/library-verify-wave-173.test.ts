/**
 * Wave 173 — Conscripted Statue (100412) and Blood Brother Ambush (100195)
 * ruling assertions: environmental / dodge-proof damage (RTR 19970630,
 * RTR 19941109), "combat ends" before damage, burn credit (LSJ 20090922,
 * ANK 20220916), no modifier after Ambush (LSJ 20010806-2), 2R strike,
 * usable press.
 */
import { describe, expect, it } from "vitest";
import type { CombatFrame, GameState, MinionState, PermanentInPlay } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

const find = (s: GameState, id: string): MinionState | undefined =>
  s.seats.flatMap((x) => x.minions).find((m) => m.id === id);
const combat = (s: GameState): CombatFrame | undefined => {
  const f = s.frames.find((x) => x.kind === "combat");
  return f?.kind === "combat" ? f : undefined;
};
const ids = (e: VtesEngine) => e.decision()?.options.map((o) => o.id) ?? [];

function equip(state: GameState, minion: string, id: string, name: string): void {
  const h = testRegistry[name]!;
  const p: PermanentInPlay = {
    card: { id, name }, locked: false, usedThisPhase: false,
    statics: h.permanentStatics ?? {}, tags: h.permanentTags ?? [],
  };
  find(state, minion)!.attached.push(p);
}

interface Opts {
  card: string;
  disc?: "basic" | "superior";
  bobHand?: string[];
  aliceHand?: string[];
  wStrength?: number;
  wAbo?: boolean;
  grenade?: boolean;
}
function board(o: Opts) {
  const state = threeSeatGame();
  Object.assign(find(state, "V1")!, {
    blood: 8, capacity: 10, clan: "Brujah antitribu",
    disciplines: { pot: "basic", ...(o.disc ? { vis: o.disc } : {}), ...(o.wAbo ? { abo: "basic" } : {}) },
  });
  Object.assign(find(state, "W")!, {
    blood: 6, capacity: 10, strength: o.wStrength ?? 1,
    disciplines: { dom: "superior", ...(o.wAbo ? { abo: "basic" } : {}) },
  });
  state.seats[0]!.hand = [{ id: "wave", name: o.card }, ...(o.aliceHand ?? []).map((n, i) => ({ id: `ah${i}`, name: n }))];
  state.seats[1]!.hand = (o.bobHand ?? []).map((n, i) => ({ id: `bh${i}`, name: n }));
  if (o.grenade) equip(state, "W", "fg", "Flash Grenade");
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [
    ["Alice", "bleed:V1"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:W"],
  ]);
  return { state, engine };
}

/** Drive to the end of the combat. `want(seat, id)` ranks an option high. */
function drive(
  t: { state: GameState; engine: VtesEngine },
  want: (seat: string, id: string) => boolean,
  watch: (seat: string, opts: string[]) => void = () => {},
  limit = 120,
): void {
  for (let i = 0; i < limit && t.engine.decision(); i++) {
    const dp = t.engine.decision()!;
    watch(dp.seat, dp.options.map((o) => o.id));
    const pick =
      dp.options.find((o) => want(dp.seat, o.id)) ??
      dp.options.find((o) => o.id === "pass") ??
      dp.options.find((o) => o.id.startsWith("press:end")) ??
      dp.options[0]!;
    runTrace(t.engine, [[dp.seat, pick.id]]);
    if (!combat(t.state) && i > 3 && t.state.frames.length <= 1) break;
  }
}
const play = (card: string, mode?: string) => (seat: string, id: string) =>
  seat === "Alice" && id.startsWith(`play:${card}`) && (!mode || id.includes(mode));
const envOn = (s: GameState, m: string) =>
  s.eventLog.filter((e) => e.type === "DamageInflicted" && e.minion === m && e.source === null);

describe("Conscripted Statue [vis] damage (RTR 19970630, RTR 19941109)", () => {
  const withStatue = (extra: Partial<Opts>) => {
    const t = board({ card: "Conscripted Statue", disc: "basic", ...extra });
    return t;
  };
  it("is environmental (source null) and inflicted even against a dodge", () => {
    const t = withStatue({ bobHand: ["Dodge"] });
    let dodged = false;
    drive(t, (seat, id) => {
      if (seat === "Alice" && id.startsWith("play:Conscripted Statue")) return true;
      if (seat === "Bob" && id.startsWith("play:Dodge")) { dodged = true; return true; }
      return false;
    });
    expect(dodged).toBe(true); // control: a dodge really was played
    expect(envOn(t.state, "W").length).toBeGreaterThanOrEqual(1);
    expect(envOn(t.state, "V1")).toHaveLength(0); // only the opposing minion
  });
  it("a 'combat ends' strike stops it before it is applied", () => {
    const t = withStatue({ grenade: true });
    let ended = false;
    drive(t, (seat, id) => {
      if (seat === "Alice" && id.startsWith("play:Conscripted Statue")) return true;
      if (seat === "Bob" && id.startsWith("ability:Flash Grenade:fg:strike")) { ended = true; return true; }
      return false;
    });
    expect(ended).toBe(true);
    expect(combat(t.state)).toBeUndefined();
    expect(envOn(t.state, "W")).toHaveLength(0);
    // Control: without the grenade strike the same board does take it.
    const c = withStatue({ grenade: true });
    drive(c, play("Conscripted Statue"));
    expect(envOn(c.state, "W").length).toBeGreaterThanOrEqual(1);
  });
});

for (const [card, mode, life, killer] of [
  ["Conscripted Statue", "superior", 2, 3],
  ["Blood Brother Ambush", undefined, 3, 4],
] as const) {
  describe(`${card} — burn credit (LSJ 20090922, ANK 20220916)`, () => {
    const mk = (wStrength: number) =>
      board({
        card, ...(mode ? { disc: mode } : {}), wStrength, wAbo: true,
        bobHand: ["Taking the Skin: Minion"], aliceHand: ["Taking the Skin: Minion"],
      });
    it("the opponent is credited when the ally dies in combat; the player is not", () => {
      const t = mk(killer);
      const offers: Record<string, boolean> = { Alice: false, Bob: false };
      let credited: unknown[] = [];
      drive(
        t,
        (seat, id) => play(card, mode)(seat, id) || (seat === "Bob" && id.startsWith("strike:hand")),
        (seat, opts) => {
          if (opts.some((o) => o.startsWith("play:Taking the Skin: Minion"))) offers[seat] = true;
          const cf = combat(t.state);
          if (cf?.burns?.length) credited = [...cf.burns];
        },
      );
      expect(find(t.state, "wave")).toBeUndefined();
      expect(credited).toContainEqual(expect.objectContaining({ burner: "W", victim: "wave" }));
      expect(credited.some((b) => (b as { burner: string }).burner === "V1")).toBe(false);
      expect(offers["Bob"]).toBe(true);
      expect(offers["Alice"]).toBe(false);
    });
    it("burned at the end of combat (side effect): credited to nobody", () => {
      const t = mk(0);
      const offers: Record<string, boolean> = { Alice: false, Bob: false };
      let seen = false;
      drive(t, play(card, mode), (seat, opts) => {
        if (opts.some((o) => o.startsWith("play:Taking the Skin: Minion"))) offers[seat] = true;
        const cf = combat(t.state);
        if (cf?.burns?.some((b) => b.victim === "wave")) seen = true;
      });
      expect(find(t.state, "wave")).toBeUndefined(); // control: it did burn
      expect(seen).toBe(false);
      expect(offers["Bob"]).toBe(false);
      expect(offers["Alice"]).toBe(false);
      void life;
    });
  });
}

describe("Blood Brother Ambush — strike and modifiers", () => {
  it("ally strikes 2R; life instead of blood (3 life = blood field)", () => {
    const t = board({ card: "Blood Brother Ambush", bobHand: [] });
    let strikeLabel = "";
    let blood = -1;
    drive(
      t,
      (seat, id) => play("Blood Brother Ambush")(seat, id) || (seat === "Alice" && /^ability:Blood Brother Ambush:.*:strike$/.test(id)),
      (seat, opts) => {
        const cf = combat(t.state);
        const o = opts.find((x) => /^ability:Blood Brother Ambush:.*:strike$/.test(x));
        if (cf && seat === "Alice" && o) strikeLabel = o;
        const a = find(t.state, "wave");
        if (a && blood < 0) blood = a.blood;
      },
    );
    expect(strikeLabel).not.toBe("");
    expect(blood).toBe(3);
    const hits = t.state.eventLog.filter((e) => e.type === "DamageInflicted" && e.minion === "W");
    expect(hits.some((e) => e.type === "DamageInflicted" && e.amount === 2)).toBe(true);
  });
  it("no action modifier can be played afterwards; combat begins at once (LSJ 20010806-2)", () => {
    const t = board({ card: "Blood Brother Ambush", aliceHand: ["Forger's Hammer"], bobHand: [] });
    let beforeOffered = false;
    let afterOffered = false;
    let played = false;
    drive(t, play("Blood Brother Ambush"), (seat, opts) => {
      const cond = opts.some((o) => o.startsWith("play:Forger's Hammer"));
      if (opts.some((o) => o.startsWith("play:Blood Brother Ambush"))) played = true;
      if (cond && !played) beforeOffered = true;
      if (cond && played && seat === "Alice" && opts.every((o) => !o.startsWith("play:Blood Brother Ambush"))) afterOffered = true;
    });
    expect(played).toBe(true);
    expect(beforeOffered).toBe(true); // control: the modifier was playable earlier
    expect(afterOffered).toBe(false);
  });
});

describe("Conscripted Statue [vis] — torpor during first strike (ANK 20200422)", () => {
  it("a combatant going to torpor during first strike ends combat before the rider is applied", () => {
    const t = board({ card: "Conscripted Statue", disc: "basic", bobHand: ["Quick Jab"] });
    find(t.state, "V1")!.blood = 0; // blood 0 is not torpor (p. 21); the next point of damage is
    let jabbed = false;
    drive(t, (seat, id) => {
      if (seat === "Alice" && id.startsWith("play:Conscripted Statue")) return true;
      if (seat === "Bob" && id.startsWith("play:Quick Jab")) { jabbed = true; return true; }
      return false;
    });
    expect(jabbed).toBe(true);
    expect(find(t.state, "V1")?.inTorpor).toBe(true);
    expect(combat(t.state)).toBeUndefined();
    expect(envOn(t.state, "W")).toHaveLength(0);
  });
});

describe("Conscripted Statue [VIS] ally press", () => {
  it("the ally's optional press is really offered to its controller; plain hand-strike combat offers it too only via the card", () => {
    const t = board({ card: "Conscripted Statue", disc: "superior", bobHand: [] });
    let pressOffered = false;
    drive(t, play("Conscripted Statue", "superior"), (seat, opts) => {
      const cf = combat(t.state);
      if (cf && cf.acting === "wave" && seat === "Alice" && opts.some((o) => o.startsWith("press:"))) pressOffered = true;
    });
    expect(pressOffered).toBe(true);
    expect(find(t.state, "wave")).toBeUndefined(); // burned after combat
  });
});

describe("Predator's Transformation — replace the action card before playing it (ANK 20181208)", () => {
  it("the action card is already replaced when the as-announced modifier is offered", () => {
    const state = threeSeatGame();
    Object.assign(find(state, "V1")!, { blood: 8, capacity: 10, disciplines: { dom: "basic", abo: "basic" } });
    state.seats[0]!.hand = [
      { id: "act", name: "Govern the Unaligned" },
      { id: "pt", name: "Predator's Transformation" },
    ];
    state.seats[0]!.library = [{ id: "lib1", name: "Conditioning" }];
    const engine = new VtesEngine(state, testRegistry);
    runTrace(engine, [["Alice", "play:Govern the Unaligned:basic"]]);
    let seenPT = false;
    let replacedWhenOffered = false;
    for (let i = 0; i < 14 && engine.decision(); i++) {
      const dp = engine.decision()!;
      if (dp.seat === "Alice" && dp.options.some((o) => o.id.startsWith("play:Predator's Transformation"))) {
        seenPT = true;
        replacedWhenOffered = state.seats[0]!.hand.some((c) => c.id === "lib1") && !state.seats[0]!.hand.some((c) => c.id === "act");
        break;
      }
      runTrace(engine, [[dp.seat, (dp.options.find((o) => o.id === "pass") ?? dp.options[0]!).id]]);
    }
    expect(seenPT).toBe(true);
    expect(replacedWhenOffered).toBe(true);
  });
});
