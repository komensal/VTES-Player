/**
 * "Only usable by a locked vampire who has blocked, after block resolution"
 * (Cats' Guidance, Forced Vigilance) asked in EVERY window, not only the one
 * it belongs to: the mode used to fall through to the ordinary reaction
 * enumeration, which offered it to any unlocked vampire while blocks were
 * still being declared. Minor Irritation shares the rule and the leak.
 */
import { describe, expect, it } from "vitest";
import { VtesEngine, type GameState, type MinionState } from "../../src/engine/index.ts";
import { testRegistry, threeSeatGame } from "../engine/fixtures.ts";

type Who = { locked: boolean; awake?: boolean };
interface Offer { window: string; locked: boolean; minion: string }

const bob = (s: GameState, id: string): MinionState => s.seats[1]!.minions.find((m) => m.id === id)!;

function setup(name: string, w: Who, m: Who) {
  const state = threeSeatGame();
  state.seats[0]!.minions[0]!.strength = 0;
  state.seats[0]!.hand = [];
  state.seats[1]!.hand = [{ id: "r", name }];
  // Older than the acting vampire, so Minor Irritation's own condition holds.
  for (const [id, who] of [["W", w], ["M", m]] as const) {
    Object.assign(bob(state, id), {
      disciplines: { ani: "superior", for: "superior" }, capacity: 8, blood: 5, strength: 0, ...who,
    });
  }
  return { state, engine: new VtesEngine(state, testRegistry) };
}

/** Plays the whole action out, declining the card, and records every offer
 *  of `prefix` along with every window in which Bob was asked anything. */
function sweep(engine: VtesEngine, start: string, prefix: string, blocker?: string) {
  const { state } = engine;
  const offers: Offer[] = [];
  const asked = new Set<string>();
  engine.choose(start);
  // An action CARD is first offered as played, before its action frame exists.
  const underWay = () => state.frames.some((f) => f.kind !== "turn");
  for (let i = 0; i < 200 && underWay(); i++) {
    const dp = engine.decision()!;
    if (dp.seat === "Bob") asked.add(dp.window);
    for (const o of dp.options) {
      if (!o.id.startsWith(prefix)) continue;
      const minion = o.id.slice(prefix.length).split(":")[0]!;
      offers.push({ window: dp.window, minion, locked: bob(state, minion).locked });
    }
    const ids = dp.options.map((o) => o.id);
    const pick = [`block:${blocker}`, "pass", "strike:hand"].find((id) => ids.includes(id));
    if (!pick) throw new Error(`cannot continue ${dp.window}: ${ids.join(", ")}`);
    engine.choose(pick);
  }
  expect(underWay()).toBe(false);
  return { offers, asked };
}

describe.each([
  ["Cats' Guidance", "action.afterResolution"],
  ["Forced Vigilance", "action.afterResolution"],
  ["Minor Irritation", "combat.beforeRange"],
])("%s: the post-block mode", (name, home) => {
  const prefix = `play:${name}:basic:`;

  it("is never offered when nobody blocks, to an unlocked or a locked vampire", () => {
    const { engine } = setup(name, { locked: false }, { locked: true });
    const { offers, asked } = sweep(engine, "bleed:V1", prefix);
    expect(asked).toContain("action.effects");
    expect(offers).toEqual([]);
  });

  it("is never offered to a woken locked vampire who has not blocked", () => {
    const { engine } = setup(name, { locked: true, awake: true }, { locked: true, awake: true });
    const { offers, asked } = sweep(engine, "bleed:V1", prefix);
    expect(asked).toContain("action.effects");
    expect(offers).toEqual([]);
  });

  it("is offered only to the locked blocker, only after block resolution", () => {
    const { engine } = setup(name, { locked: true }, { locked: false });
    const { offers } = sweep(engine, "bleed:V1", prefix, "M");
    expect(offers).toEqual([{ window: home, minion: "M", locked: true }]);
  });

  it("skips an unlocked stablemate of the blocker", () => {
    const { engine } = setup(name, { locked: false }, { locked: false });
    const { offers } = sweep(engine, "bleed:V1", prefix, "M");
    expect(offers).toEqual([{ window: home, minion: "M", locked: true }]);
  });
});

describe("Forced Vigilance superior: a locked vampire, an action directed at you", () => {
  const prefix = "play:Forced Vigilance:superior:";
  const offeredTo = (offers: Offer[]) => [...new Set(offers.map((o) => `${o.minion}:${o.window}`))];

  it("is offered to the locked vampire only, against a bleed", () => {
    const { engine } = setup("Forced Vigilance", { locked: false }, { locked: true });
    expect(offeredTo(sweep(engine, "bleed:V1", prefix).offers)).toEqual(["M:action.effects"]);
  });

  it("is not offered during an undirected action", () => {
    const { engine } = setup("Forced Vigilance", { locked: false }, { locked: true });
    const { offers, asked } = sweep(engine, "hunt:V1", prefix);
    expect(asked).toContain("action.effects");
    expect(offers).toEqual([]);
  });

  it("is not offered during an action directed at somebody else", () => {
    const { state, engine } = setup("Forced Vigilance", { locked: false }, { locked: true });
    // An unlocked Bob is still asked; the target is Carol's vampire.
    state.seats[0]!.hand = [{ id: "br", name: "Bum's Rush" }];
    const { offers, asked } = sweep(engine, rush(engine, "N"), prefix);
    expect(asked).toContain("action.effects");
    expect(state.eventLog.some((e) => e.type === "ActionAnnounced" && e.targetMinion === "N")).toBe(true);
    expect(offers).toEqual([]);
  });

  it("is offered when the action is directed at a minion you control", () => {
    const { state, engine } = setup("Forced Vigilance", { locked: false }, { locked: true });
    state.seats[0]!.hand = [{ id: "br", name: "Bum's Rush" }];
    expect(offeredTo(sweep(engine, rush(engine, "W"), prefix).offers)).toContain("M:action.effects");
  });

  it("is offered when the action is directed at a location you control", () => {
    const { state, engine } = setup("Forced Vigilance", { locked: false }, { locked: true });
    state.seats[0]!.hand = [{ id: "ar", name: "Arson" }];
    state.seats[1]!.permanents.push({ card: { id: "ws", name: "Warsaw Station" },
      locked: false, usedThisPhase: false, tags: ["location"], statics: {} });
    const arson = engine.decision()!.options.find((o) => o.id.startsWith("play:Arson:"));
    expect(arson).toBeDefined();
    expect(offeredTo(sweep(engine, arson!.id, prefix).offers)).toContain("M:action.effects");
  });
});

function rush(engine: VtesEngine, target: string): string {
  const o = engine.decision()!.options.find(
    (x) => x.id.startsWith("play:Bum's Rush:") && x.id.split(":").includes(target));
  expect(o).toBeDefined();
  return o!.id;
}
