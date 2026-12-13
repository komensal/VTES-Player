/**
 * Rötschreck: played against a DECLARED strike, before resolution; and
 * Spirit Claws' three modes. docs/declared-strike-window-design.md
 *
 * Every ruling of the two cards (plus Blood Fury 7171 and Soul Burn 8354,
 * which name Rötschreck) has a test starting with its id.
 */
import { describe, expect, it } from "vitest";
import type { GameState, MinionState } from "../../src/engine/index.ts";
import { VtesEngine } from "../../src/engine/index.ts";
import { currentStealth } from "../../src/engine/derived.ts";
import type { CombatFrame, PermanentInPlay } from "../../src/engine/state.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type Game = { state: GameState; engine: VtesEngine; windows: string[]; played: string[] };

const entry = (id: string, name: string, over: Partial<PermanentInPlay> = {}): PermanentInPlay =>
  ({ card: { id, name }, locked: false, usedThisPhase: false, statics: {}, tags: [], ...over });
/** A test-only source of "this minion's hand strikes are aggravated". */
const claws = () => entry("claws", "Test Claws", { statics: { handStrikesAlwaysAggravated: true } });
const weapon = (name: string, tags: string[] = ["weapon"]) => entry("gear1", name, { tags: ["equipment", ...tags] });

function find(state: GameState, id: string): MinionState {
  const m = state.seats.flatMap((s) => s.minions).find((x) => x.id === id);
  if (!m) throw new Error(`no minion ${id}`);
  return m;
}
const combat = (state: GameState): CombatFrame | undefined => {
  const f = state.frames.find((x) => x.kind === "combat");
  return f?.kind === "combat" ? f : undefined;
};
const inPlay = (state: GameState, name: string) =>
  state.seats.flatMap((s) => s.minions.flatMap((m) => m.attached.filter((p) => p.card.name === name).map(() => m.id)));
const ids = (g: Game): string[] => g.engine.decision()?.options.map((o) => o.id) ?? [];
const offers = (g: Game, frag: string) => ids(g).some((i) => i.includes(frag));

function act(g: Game, id: string) {
  const dp = g.engine.decision()!;
  g.windows.push(dp.window);
  g.played.push(id);
  runTrace(g.engine, [[dp.seat, id]]);
}
function passive(g: Game) {
  const dp = g.engine.decision()!;
  const o = ["pass", "press:end", "strike:hand", "strike:decline", "end"]
    .map((id) => dp.options.find((x) => x.id === id)).find(Boolean) ?? dp.options[0]!;
  act(g, o.id);
}
function take(g: Game, frag: string, limit = 60) {
  for (let i = 0; i < limit; i++) {
    const hit = ids(g).find((x) => x.includes(frag));
    if (hit) return act(g, hit);
    passive(g);
  }
  throw new Error(`never offered ${frag}; now ${g.engine.decision()?.seat}: ${ids(g).join(" ")}`);
}
/** Walk the rest of this combat, reporting whether an option ever appears. */
function ever(g: Game, frag: string, limit = 60): boolean {
  for (let i = 0; i < limit && combat(g.state); i++) {
    if (offers(g, frag)) return true;
    passive(g);
  }
  return false;
}
const settle = (g: Game) => { for (let i = 0; i < 80 && g.state.frames.length > 1; i++) passive(g); };

type Setup = {
  alice?: string[];
  bob?: string[];
  carol?: string[];
  v1?: Partial<MinionState>;
  w?: Partial<MinionState>;
};

/** Alice's V1 bleeds, Bob's W blocks. */
function fight(o: Setup = {}): Game {
  const state = threeSeatGame();
  Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
  for (const s of state.seats) {
    s.pool = 20;
    s.library = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ id: `${s.id}f${n}`, name: "Sermon of Caine" }));
  }
  [o.alice, o.bob, o.carol].forEach((hand, seat) => {
    state.seats[seat]!.hand = (hand ?? []).map((name, i) => ({ id: `${"abc"[seat]}${i}`, name }));
  });
  Object.assign(find(state, "V1"), { capacity: 8, blood: 6, disciplines: {}, ...o.v1 });
  Object.assign(find(state, "W"), { capacity: 8, blood: 6, locked: false, disciplines: {}, ...o.w });
  const g: Game = { state, engine: new VtesEngine(state, testRegistry), windows: [], played: [] };
  take(g, "bleed:V1");
  take(g, "block:W");
  for (let i = 0; i < 20 && !combat(g.state); i++) passive(g);
  return g;
}
/** Walk to the given seat's strike choice. */
function toStrikeChoice(g: Game, seat: string) {
  for (let i = 0; i < 40; i++) {
    const dp = g.engine.decision()!;
    if (dp.window === "combat.chooseStrike" && dp.seat === seat) return;
    passive(g);
  }
  throw new Error("never reached the strike choice");
}
const PLAY = "play:Rötschreck:";

describe("Rötschreck: only between a declared aggravated strike and its resolution", () => {
  it("8220 8220.101654: is played on the vampire that would receive the damage, not on the striker", () => {
    const g = fight({ bob: ["Rötschreck"], v1: { attached: [claws()] } });
    toStrikeChoice(g, "Bob");
    expect(offers(g, `${PLAY}-:W:`)).toBe(true);
    expect(offers(g, `${PLAY}-:V1:`)).toBe(false);
  });

  it("8221 8221.101654: offered before the other strike is announced", () => {
    const g = fight({ bob: ["Rötschreck"], v1: { attached: [claws()] } });
    toStrikeChoice(g, "Bob");
    expect(combat(g.state)!.strikes.acting).not.toBeNull();
    expect(combat(g.state)!.strikes.opposing).toBeNull();
    expect(offers(g, PLAY)).toBe(true);
  });

  it("8221.101654: offered after both strikes, before resolution, and nowhere else", () => {
    // Bob's W is the aggravated striker and Bob's own Rötschreck goes on V1,
    // so there is no earlier chance than the before-resolution window.
    const g = fight({ bob: ["Rötschreck"], w: { attached: [claws()] } });
    const seen: string[] = [];
    for (let i = 0; i < 30 && combat(g.state) && combat(g.state)!.step !== "damageResolution"; i++) {
      if (offers(g, PLAY)) seen.push(g.engine.decision()!.window);
      passive(g);
    }
    expect(seen).toEqual(["combat.beforeResolution"]);
  });

  it("8222 8222.101654: not offered when a non-strike effect would inflict aggravated damage", () => {
    const g = fight({ bob: ["Rötschreck"] });
    const cf = combat(g.state)!;
    cf.pendingDamage.push({ minion: "W", amount: 2, source: "V1", aggravated: true });
    cf.step = "damageResolution";
    g.engine = new VtesEngine(g.state, testRegistry);
    expect(g.engine.decision()!.window).toBe("combat.damageResolution");
    expect(offers(g, PLAY)).toBe(false);
  });

  it("8221.101654: offered once a card played before resolution makes the strike aggravated", () => {
    const g = fight({ alice: ["Spirit Claws"], bob: ["Rötschreck"], v1: { disciplines: { pro: "basic" } } });
    for (let i = 0; i < 40 && combat(g.state)!.step !== "beforeResolution"; i++) passive(g);
    expect(offers(g, PLAY)).toBe(false);
    take(g, "play:Spirit Claws:basic", 2);
    expect(ever(g, `${PLAY}-:W:`)).toBe(true);
  });

  it("is offered beside a forced strike too", () => {
    const g = fight({ bob: ["Rötschreck"], v1: { attached: [claws()] } });
    combat(g.state)!.forcedHandStrike = { acting: null, opposing: 0 };
    toStrikeChoice(g, "Bob");
    expect(offers(g, PLAY)).toBe(true);
  });

  it("out-of-turn and Frenzy: not on your own turn, not on a vampire immune to frenzy", () => {
    const own = fight({ alice: ["Rötschreck"], v1: { attached: [claws()] } });
    expect(ever(own, PLAY)).toBe(false);
    const calm = entry("calm", "Test Calm", { statics: { frenzyImmune: true } });
    const immune = fight({ bob: ["Rötschreck"], v1: { attached: [claws()] }, w: { attached: [calm] } });
    expect(ever(immune, PLAY)).toBe(false);
  });

  it("goes on a vampire only, never on an ally", () => {
    const g = fight({ bob: ["Rötschreck"], v1: { attached: [claws()] }, w: { kind: "ally" } });
    expect(ever(g, PLAY)).toBe(false);
  });

  it("is not offered against ordinary strikes", () => {
    const g = fight({ bob: ["Rötschreck"] });
    expect(ever(g, PLAY)).toBe(false);
  });

  it("a striker who dodges instead attempts no damage", () => {
    const g = fight({ bob: ["Rötschreck"], v1: { attached: [claws()] } });
    combat(g.state)!.grantedStrikes = { acting: [{ kind: "dodge" }], opposing: [] };
    take(g, "strike:dodge");
    expect(ever(g, PLAY)).toBe(false);
  });

  it("needs damage aimed at the minion: none for a strength-0 strike or one aimed at a retainer", () => {
    // Positive control: the same fixture with neither is offered above (8220).
    const weak = fight({ bob: ["Rötschreck"], v1: { attached: [claws()], strength: 0 } });
    expect(ever(weak, PLAY)).toBe(false);

    const aimed = fight({ bob: ["Rötschreck"], v1: { attached: [claws()] } });
    combat(aimed.state)!.retainerAim = { acting: "R1" };
    expect(ever(aimed, PLAY)).toBe(false);
  });

  it("8223 8223.101654: not offered when the damage is not effective at this range", () => {
    const hand = fight({ bob: ["Rötschreck"], v1: { attached: [claws()] } });
    combat(hand.state)!.range = "long";
    expect(ever(hand, PLAY)).toBe(false);

    const bow = fight({ bob: ["Rötschreck"], v1: { attached: [weapon("Ivory Bow")] } });
    combat(bow.state)!.range = "long";
    take(bow, "ability:Ivory Bow");
    expect(ever(bow, `${PLAY}-:W:`)).toBe(true);
  });

  it("8224 8224.101654: offered and effective although the victim announced a dodge", () => {
    const g = fight({ bob: ["Rötschreck"], v1: { attached: [claws()] } });
    combat(g.state)!.grantedStrikes = { acting: [], opposing: [{ kind: "dodge" }] };
    take(g, "strike:dodge");
    take(g, `${PLAY}-:W:`);
    settle(g);
    expect(find(g.state, "W").inTorpor).toBe(true);
  });

  it("8224.101654: offered and effective although the victim announced combat ends", () => {
    const g = fight({ bob: ["Rötschreck"], v1: { attached: [claws()] } });
    combat(g.state)!.grantedCombatEnds.opposing = true;
    take(g, "strike:combatEnds");
    take(g, `${PLAY}-:W:`);
    settle(g);
    expect(find(g.state, "W").inTorpor).toBe(true);
  });

  it("8225 8225.101654: effective although the victim treats aggravated damage as normal", () => {
    const tough = entry("tough", "Test Toughness", { statics: { treatsAggravatedAsNormalInCombat: true } });
    const g = fight({ bob: ["Rötschreck"], v1: { attached: [claws()] }, w: { attached: [tough] } });
    take(g, `${PLAY}-:W:`);
    settle(g);
    expect(find(g.state, "W").inTorpor).toBe(true);
  });

  it("8226 8226.101654: ends combat at once — no strike resolves, no prevention, no second copy", () => {
    const g = fight({ bob: ["Rötschreck"], carol: ["Rötschreck"], v1: { attached: [claws()] } });
    toStrikeChoice(g, "Bob");
    const blood = [find(g.state, "V1").blood, find(g.state, "W").blood];
    take(g, `${PLAY}-:W:`);
    const from = g.windows.length;
    expect(ever(g, PLAY)).toBe(false);
    settle(g);
    expect(g.windows.slice(from)).not.toContain("combat.damageResolution");
    expect(g.windows.slice(from)).not.toContain("combat.chooseStrike");
    expect([find(g.state, "V1").blood, find(g.state, "W").blood]).toEqual(blood);
    expect(inPlay(g.state, "Rötschreck")).toEqual(["W"]);
  });

  it("8227 8227.101654: combat ends with both ready; torpor only afterwards", () => {
    const g = fight({ bob: ["Rötschreck"], v1: { attached: [claws()] } });
    take(g, `${PLAY}-:W:`);
    for (let i = 0; i < 30 && combat(g.state); i++) {
      expect(find(g.state, "W").inTorpor).toBe(false);
      expect(find(g.state, "V1").inTorpor).toBe(false);
      passive(g);
    }
    expect(g.windows).not.toContain("combat.wouldGoTorpor");
    settle(g);
    expect(find(g.state, "W").inTorpor).toBe(true);
    expect(find(g.state, "W").locked).toBe(true);
    expect(find(g.state, "V1").inTorpor).toBe(false);
  });

  it("8228 8228.101654: a NEW combat begins — the card stays, no lock-and-torpor", () => {
    const g = fight({ bob: ["Rötschreck", "Psyche!"], v1: { attached: [claws()] }, w: { disciplines: { cel: "superior" } } });
    take(g, `${PLAY}-:W:`);
    take(g, "play:Psyche!:superior");
    let second = false;
    for (let i = 0; i < 40 && g.state.frames.length > 1; i++) {
      if (combat(g.state)?.round === 1 && combat(g.state)?.step === "chooseStrike") {
        second = true;
        break;
      }
      passive(g);
    }
    expect(second).toBe(true);
    expect(find(g.state, "W").inTorpor).toBe(false);
    expect(inPlay(g.state, "Rötschreck")).toEqual(["W"]);
  });

  it("8228.101654: the combat CONTINUES — the card stays, no lock-and-torpor, still no normal unlock", () => {
    const g = fight({ bob: ["Rötschreck", "Telepathic Tracking"], v1: { attached: [claws()] }, w: { disciplines: { aus: "superior" } } });
    take(g, `${PLAY}-:W:`);
    take(g, "play:Telepathic Tracking:superior");
    delete find(g.state, "V1").attached[0];
    find(g.state, "V1").attached.length = 0;
    settle(g);
    expect(find(g.state, "W").inTorpor).toBe(false);
    expect(inPlay(g.state, "Rötschreck")).toEqual(["W"]);
    expect(find(g.state, "W").attached.find((p) => p.card.name === "Rötschreck")!.statics.bearerDoesNotUnlock).toBe(true);
  });

  /** A settled Rötschreck on `victim`, then the unlock phase of `seat`. */
  function unlockPhase(g: Game, seat: string) {
    Object.assign(g.state.frames[0]!, { seat, phase: "unlock", unlockDone: false, skipAsked: false, unlockAbilitiesDone: false });
    g.engine = new VtesEngine(g.state, testRegistry);
  }
  /** Walk out of the current unlock phase (and no further). */
  const endUnlock = (g: Game) => {
    for (let i = 0; i < 10 && (g.state.frames[0] as { phase: string }).phase === "unlock"; i++) passive(g);
  };
  const frighten = (o: Setup = {}) => {
    const g = fight({ bob: ["Rötschreck"], v1: { attached: [claws()] }, ...o });
    take(g, `${PLAY}-:W:`);
    settle(g);
    return g;
  };
  it("burns in the VAMPIRE's next unlock phase, which it does not unlock in", () => {
    const g = frighten();
    unlockPhase(g, "Alice");
    endUnlock(g);
    expect(inPlay(g.state, "Rötschreck")).toEqual(["W"]);
    unlockPhase(g, "Bob");
    endUnlock(g);
    expect(inPlay(g.state, "Rötschreck")).toEqual([]);
    expect(find(g.state, "W").locked).toBe(true);
  });

  it("8229 8229.101654: once burned by something else, the vampire unlocks as normal", () => {
    const kept = frighten();
    unlockPhase(kept, "Bob");
    endUnlock(kept);
    expect(find(kept.state, "W").locked).toBe(true);

    const gone = frighten();
    find(gone.state, "W").attached = [];
    unlockPhase(gone, "Bob");
    endUnlock(gone);
    expect(find(gone.state, "W").locked).toBe(false);
  });

  it("LSJ 20050114: an infernal vampire's controller can still pay a pool to unlock it", () => {
    const g = frighten({ w: { infernal: true } });
    unlockPhase(g, "Bob");
    take(g, "infernal:unlock:W", 4);
    expect(find(g.state, "W").locked).toBe(false);
  });
});

describe("Rötschreck against a nullified weapon strike", () => {
  const cases: [string, string, Partial<MinionState>][] = [
    ["8354 8354.101829: Soul Burn", "Soul Burn", { disciplines: { tha: "superior" } }],
    ["7171 7171.100201: Blood Fury", "Blood Fury", { disciplines: { tha: "superior" } }],
  ];
  for (const [title, name, w] of cases) {
    it(`${title} nullifies the weapon only at resolution, so Rötschreck may still be played`, () => {
      const g = fight({ bob: ["Rötschreck", name], v1: { attached: [weapon("Femur of Toomler", ["weapon", "melee"])] }, w });
      take(g, "ability:Femur of Toomler");
      take(g, `play:${name}:superior`);
      expect(ever(g, `${PLAY}-:W:`)).toBe(true);
    });
  }
});

describe("Spirit Claws", () => {
  const SC = "play:Spirit Claws:";
  const pro = { pro: "basic" } as const;
  const both = { pro: "basic", spi: "basic" } as const;

  it("RTR 19960112: [pro] can be played after both strikes are chosen and affects this strike", () => {
    const g = fight({ alice: ["Spirit Claws"], v1: { disciplines: pro } });
    for (let i = 0; i < 40 && combat(g.state) && combat(g.state)!.step !== "beforeResolution"; i++) passive(g);
    expect(combat(g.state)?.step).toBe("beforeResolution");
    expect(combat(g.state)!.strikes.acting).not.toBeNull();
    expect(combat(g.state)!.strikes.opposing).not.toBeNull();
    take(g, `${SC}basic`, 3);
    for (let i = 0; i < 6 && combat(g.state)!.handStrikesAggravated.acting !== true; i++) passive(g);
    expect(combat(g.state)!.handStrikesAggravated.acting).toBe(true);
  });

  it("[pro] makes hand strikes aggravated and is no maneuver", () => {
    const g = fight({ alice: ["Spirit Claws"], v1: { disciplines: pro } });
    for (let i = 0; i < 20 && combat(g.state)!.step !== "range"; i++) passive(g);
    // Offered in the range step for its aggravation only: it moves nothing.
    take(g, `${SC}basic`);
    for (let i = 0; i < 6 && combat(g.state)!.handStrikesAggravated.acting !== true; i++) passive(g);
    expect(combat(g.state)!.range).toBe("close");
    expect(combat(g.state)!.handStrikesAggravated.acting).toBe(true);
    expect(find(g.state, "V1").blood).toBe(5);
  });

  it("[pro] alone does not get the [pro][spi] mode", () => {
    const g = fight({ alice: ["Spirit Claws"], v1: { disciplines: pro } });
    for (let i = 0; i < 20 && combat(g.state)!.step !== "range"; i++) passive(g);
    expect(ids(g).filter((x) => x.startsWith(SC))).toHaveLength(1);
    const none = fight({ alice: ["Spirit Claws"], v1: { disciplines: { spi: "superior" } } });
    expect(ever(none, SC)).toBe(false);
  });

  it("[pro][spi] maneuvers and makes hand strikes aggravated", () => {
    const g = fight({ alice: ["Spirit Claws"], v1: { disciplines: both } });
    for (let i = 0; i < 20 && combat(g.state)!.step !== "range"; i++) passive(g);
    const options = ids(g).filter((x) => x.startsWith(SC));
    expect(options).toHaveLength(2);
    act(g, options[1]!);
    for (let i = 0; i < 6 && combat(g.state)!.handStrikesAggravated.acting !== true; i++) passive(g);
    expect(combat(g.state)!.handStrikesAggravated.acting).toBe(true);
    for (let i = 0; i < 10 && combat(g.state)!.step === "range"; i++) passive(g);
    expect(combat(g.state)!.range).toBe("long");
  });

  function actionBoard(v1: Partial<MinionState>, hand = ["Spirit Claws", "Spirit Claws"]): Game {
    const state = threeSeatGame();
    Object.assign(state.frames[0]!, { phase: "minion", unlockDone: true });
    state.seats[0]!.hand = hand.map((name, i) => ({ id: `a${i}`, name }));
    Object.assign(find(state, "V1"), { capacity: 8, blood: 6, disciplines: {}, ...v1 });
    return { state, engine: new VtesEngine(state, testRegistry), windows: [], played: [] };
  }
  const acts = (g: Game) => ids(g).some((x) => x.startsWith(`${SC}superior`));

  it("[PRO][SPI] puts itself on the vampire with +1 stealth and aggravates its hand strikes", () => {
    const g = actionBoard({ disciplines: { pro: "superior", spi: "superior" } });
    take(g, `${SC}superior`, 1);
    for (let i = 0; i < 4 && !g.state.frames.some((x) => x.kind === "action"); i++) passive(g);
    const af = g.state.frames.find((x) => x.kind === "action");
    expect(af?.kind === "action" && currentStealth(g.state, af.actionId)).toBe(1);
    settle(g);
    expect(inPlay(g.state, "Spirit Claws")).toEqual(["V1"]);
    const put = find(g.state, "V1").attached.find((p) => p.card.name === "Spirit Claws")!;
    expect(put.statics.handStrikesAlwaysAggravated).toBe(true);
    expect(find(g.state, "V1").blood).toBe(5);
  });

  it("needs BOTH disciplines at superior for the action", () => {
    expect(acts(actionBoard({ disciplines: { pro: "superior", spi: "basic" } }))).toBe(false);
    expect(acts(actionBoard({ disciplines: { pro: "basic", spi: "superior" } }))).toBe(false);
  });

  it("is unique in play: no second copy by the same Methuselah", () => {
    const g = actionBoard({ disciplines: { pro: "superior", spi: "superior" } });
    // Held by the seat, not by V1, so only uniqueness can bar the play.
    g.state.seats[0]!.permanents.push(entry("sc", "Spirit Claws", { tags: ["Spirit Claws"] }));
    g.engine = new VtesEngine(g.state, testRegistry);
    expect(acts(g)).toBe(false);
  });

  it("8371 8371.101847: the combat versions do not contest with the one in play [ANK 20180629]", () => {
    const g = fight({
      alice: ["Spirit Claws"],
      v1: { disciplines: pro },
      w: { attached: [entry("sc", "Spirit Claws", { tags: ["Spirit Claws"] })] },
    });
    take(g, `${SC}basic`);
    settle(g);
    expect(inPlay(g.state, "Spirit Claws")).toEqual(["W"]);
  });
});
