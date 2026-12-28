/**
 * The active-cards zone and the role tags (src/ui/activecards.ts).
 *
 * Owner request, 2026-12-22: at a real table the player who acts points at
 * the vampire acting, the blocker points at theirs, and every card played
 * into the action or the fight stays face up until it is over. On screen
 * all of that lived in the log. These tests pin the reads, and the markup
 * that shows them — and that nothing is drawn when nothing is going on.
 */

import { describe, expect, it } from "vitest";
import type { DecisionPoint, VtesEngine as Engine } from "../../src/engine/index.ts";
import { VtesEngine, combatStrikeStrength } from "../../src/engine/index.ts";
import {
  actionStepLabel,
  activeCards,
  activeEffects,
  highlightsFor,
  combatStepLabel,
  minionRoles,
  scope,
} from "../../src/ui/activecards.ts";
import type { RenderInput } from "../../src/ui/render.ts";
import { pathBadge, render } from "../../src/ui/render.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";
import { actionIcon, badgeSeats, seatAlias, seatEmblem } from "../../src/ui/seatmark.ts";

function screenInput(state: unknown): RenderInput {
  return ({
    state: state as RenderInput["state"],
    dp: null as DecisionPoint | null,
    eventFilter: "",
    canUndo: false,
    canRewind: true,
    omniscient: true,
    selectedCard: null,
    handOrder: [],
    settingsOpen: false,
    helpOpen: false,
    helpOpenSections: [],
    helpQuery: "",
    autoPass: {},
    aiSeats: {},
    thinking: false,
    waitingFor: null,
    notices: [],
    finished: null,
    aiDelayMs: 0,
    cardTextPx: 15,
    seatFaces: {},
    localSeat: "Alice",
    ashOpen: null,
    canLeave: false,
    canChat: false,
    canModerate: false,
    moderation: null,
    chatColor: "#c9a227",
    chatSettingsOpen: false,
    emojiOpen: false,
    emojiCategory: "vtes",
  }) as RenderInput;
}

function screen(state: unknown): string {
  return render(screenInput(state));
}

/** Alice's V1 bleeds Bob; stop at the announcement window. */
function announced(): { engine: Engine; state: ReturnType<typeof threeSeatGame> } {
  const state = threeSeatGame();
  const engine = new VtesEngine(state, testRegistry);
  runTrace(engine, [["Alice", "bleed:V1"]]);
  return { engine, state };
}

/** …and Bob's M blocks it: a combat, V1 acting, M fighting. */
function inCombat(): { engine: Engine; state: ReturnType<typeof threeSeatGame> } {
  const { engine, state } = announced();
  runTrace(engine, [
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
    ["Alice", "pass"], ["Bob", "block:M"],
    ["Alice", "pass"], ["Bob", "pass"], ["Carol", "pass"],
  ]);
  return { engine, state };
}

describe("minionRoles: who is doing what right now", () => {
  it("is empty when nothing is going on", () => {
    const state = threeSeatGame();
    state.frames = state.frames.filter((f) => f.kind === "turn");
    expect(minionRoles(state).size).toBe(0);
  });

  it("marks the acting minion the moment the action is announced", () => {
    const { state } = announced();
    const roles = minionRoles(state);
    expect(roles.get("V1")).toBe("acting");
    // Nobody else yet — no block has been attempted.
    expect([...roles.keys()]).toEqual(["V1"]);
  });

  it("marks the blocker once a block is declared, and the fighter once combat starts", () => {
    const { state } = inCombat();
    expect(state.frames.some((f) => f.kind === "combat")).toBe(true);
    const roles = minionRoles(state);
    expect(roles.get("V1")).toBe("acting");
    // A blocked action's opposing minion is the one who blocked.
    expect(roles.get("M")).toBe("blocking");
    // Negative space: a bystander wears nothing.
    expect(roles.has("W")).toBe(false);
  });
});

describe("activeCards: what has been played into this action", () => {
  it("lists only cards played AFTER the action was announced", () => {
    const { state } = announced();
    // A card from before the action must not appear in this action's zone.
    const at = state.eventLog.findIndex((e) => e.type === "ActionAnnounced");
    state.eventLog.splice(at, 0, {
      type: "CardPlayed", cardId: "old", name: "Earlier Card", seat: "Alice",
      minion: "V1", mode: null,
    } as never);
    state.eventLog.push({
      type: "CardPlayed", cardId: "c9", name: "Conditioning", seat: "Alice",
      minion: "V1", mode: "basic", discipline: "dom",
    } as never);
    const cards = activeCards(state);
    expect(cards.map((c) => c.name)).toEqual(["Conditioning"]);
    expect(cards[0]).toMatchObject({ mode: "basic", discipline: "dom", seat: "Alice", cancelled: false });
  });

  it("keeps a cancelled card in the list, marked", () => {
    const { state } = announced();
    state.eventLog.push(
      { type: "CardPlayed", cardId: "c9", name: "Deflection", seat: "Bob", minion: "M", mode: null } as never,
      { type: "CardCanceled", cardId: "c9", name: "Deflection" } as never,
    );
    expect(activeCards(state).map((c) => [c.name, c.cancelled])).toEqual([["Deflection", true]]);
  });

  it("is empty once nothing is in progress", () => {
    const state = threeSeatGame();
    state.frames = state.frames.filter((f) => f.kind === "turn");
    state.eventLog.push({
      type: "CardPlayed", cardId: "c9", name: "Conditioning", seat: "Alice", minion: "V1", mode: null,
    } as never);
    expect(activeCards(state)).toEqual([]);
  });
});

describe("the screen", () => {
  it("draws no active-cards row and no role tags with nothing going on", () => {
    const state = threeSeatGame();
    state.frames = state.frames.filter((f) => f.kind === "turn");
    const html = screen(state);
    expect(html).not.toContain(`class="activestrip"`);
    expect(html).not.toContain("rolebadge");
  });

  it("tags the acting vampire on its own card, and the row says nothing is in play yet", () => {
    const { state } = announced();
    const html = screen(state);
    expect(html).toContain(`class="activestrip"`);
    expect(html).toContain("no cards played into this yet");
    expect(html).toMatch(/rolebadge acting">ACTING</);
    expect(html).not.toContain("BLOCKING");
  });

  it("shows a played card, who played it, and at what level", () => {
    const { state } = announced();
    state.eventLog.push({
      type: "CardPlayed", cardId: "c9", name: "Conditioning", seat: "Alice",
      minion: "V1", mode: "superior", discipline: "dom",
    } as never);
    const html = screen(state);
    expect(html).toContain("Conditioning");
    expect(html).toContain("superior [dom]");
    expect(html).not.toContain("no cards played into this yet");
  });

  it("in a combat: tags the blocker, shows strength and blood on both fighters, and spells out the step", () => {
    const { state } = inCombat();
    const html = screen(state);
    expect(html).toMatch(/rolebadge blocking">BLOCKING</);
    expect(html).toContain(`class="combat"`);
    // Both sides carry their numbers — the very thing the old strip left out.
    expect(html.match(/STR <b>\d+<\/b>/g)?.length).toBe(2);
    expect(html.match(/BLOOD <b>\d+<\/b>/g)?.length).toBe(2);
    // The engine's step name is never the visible text.
    const cf = state.frames.find((f) => f.kind === "combat");
    if (cf?.kind !== "combat") throw new Error("expected a combat frame");
    expect(html).toContain(combatStepLabel(cf.step));
  });

  it("names minions, not ids, in the pending damage", () => {
    const { state } = inCombat();
    const cf = state.frames.find((f) => f.kind === "combat");
    if (cf?.kind !== "combat") throw new Error("expected a combat frame");
    cf.pendingDamage.push({ minion: "M", amount: 2, aggravated: false, source: "V1" } as never);
    const html = screen(state);
    expect(html).toContain("damage about to land");
    expect(html).toMatch(/damage about to land: <b>M −2<\/b>/);
  });
});

describe("step labels", () => {
  it("spells the action steps in words and falls back to the raw name", () => {
    expect(actionStepLabel("A")).toBe("blocks may be declared");
    expect(actionStepLabel("blocked")).toBe("blocked");
    expect(actionStepLabel("somethingNew")).toBe("somethingNew");
  });
  it("spells the combat steps in words", () => {
    expect(combatStepLabel("chooseStrike")).toBe("choosing strikes");
    expect(combatStepLabel("damageResolution")).toBe("damage and prevention");
  });
});

describe("effects and the last action (owner screenshot, 2026-12-22)", () => {
  /** A fight with a prevention in it, then the action ends. */
  function afterFight(): ReturnType<typeof threeSeatGame> {
    const { state } = inCombat();
    state.eventLog.push(
      { type: "DamageInflicted", minion: "V1", amount: 2, source: "M" } as never,
      { type: "DamagePrevented", minion: "M", amount: 2 } as never,
      { type: "BloodBurned", minion: "W", amount: 1 } as never,
    );
    return state;
  }

  it("lists damage, prevention and burned blood as sentences, in order", () => {
    const state = afterFight();
    const effects = activeEffects(state);
    const at = (needle: string): number => effects.findIndex((l) => l.includes(needle));
    expect(at("takes 2 damage")).toBeGreaterThanOrEqual(0);
    expect(at("prevents 2 damage")).toBeGreaterThan(at("takes 2 damage"));
    expect(at("burns 1 blood")).toBeGreaterThan(at("prevents 2 damage"));
    // Negative space: bookkeeping that is not an effect is not listed.
    expect(effects.some((l) => /announce/i.test(l))).toBe(false);
  });

  it("names the card, not its id, when counters change on a card in play", () => {
    const state = afterFight();
    state.seats[1]!.minions[0]!.attached.push({
      card: { id: "stick-1", name: "Weighted Walking Stick" },
      controller: "Bob",
      statics: {},
      tags: [],
    } as never);
    state.eventLog.push({ type: "CountersChanged", cardId: "stick-1", delta: -2 } as never);
    const effects = activeEffects(state);
    expect(effects.some((l) => l.includes("Weighted Walking Stick") && l.includes("−2 counters"))).toBe(true);
    expect(effects.some((l) => l.includes("stick-1"))).toBe(false);
  });

  it("shows the effects on screen", () => {
    const html = screen(afterFight());
    expect(html).toContain(`class="effect"`);
    expect(html).toContain("prevents 2 damage");
  });

  it("keeps the last action on screen after it ends, marked as over", () => {
    const state = afterFight();
    // The action and its combat are done: no action or combat frame left.
    state.frames = state.frames.filter((f) => f.kind === "turn");
    state.eventLog.push({ type: "ActionResolved", actionId: "x", success: true } as never);
    expect(scope(state)).toMatchObject({ live: false });
    const html = screen(state);
    expect(html).toContain("LAST ACTION");
    expect(html).toContain("prevents 2 damage");
    // …but the role tags go with the action.
    expect(html).not.toContain("rolebadge");
  });

  it("drops the last action when a new turn begins", () => {
    const state = afterFight();
    state.frames = state.frames.filter((f) => f.kind === "turn");
    state.eventLog.push({ type: "TurnBegan", seat: "Bob", turnNumber: 2 } as never);
    expect(scope(state)).toBeNull();
    expect(screen(state)).not.toContain("LAST ACTION");
  });
});

describe("strength shown in the combat strip (owner question, 2026-12-22)", () => {
  it("shows the strength a strike is dealt with, not the printed one", () => {
    const { state } = inCombat();
    const cf = state.frames.find((f) => f.kind === "combat");
    if (cf?.kind !== "combat") throw new Error("expected a combat frame");
    // Control: printed strength 1 for both, nothing added yet.
    const before = screen(state).match(/STR <b>(\d+)<\/b>/g);
    expect(before).toEqual(["STR <b>1</b>", "STR <b>1</b>"]);
    // +2 strength on the acting side from cards played, +1 from a card on
    // the opposing minion: what the engine reads is what the screen shows.
    cf.strengthBonus.acting += 2;
    state.seats.flatMap((x) => x.minions).find((x) => x.id === "M")!.attached.push({
      card: { id: "club", name: "Club" }, controller: "Bob", owner: "Bob",
      locked: false, usedThisPhase: false, statics: { strength: 1 }, tags: [],
    } as never);
    expect(combatStrikeStrength(state, cf, "acting")).toBe(3);
    expect(combatStrikeStrength(state, cf, "opposing")).toBe(2);
    const after = screen(state).match(/STR <b>(\d+)<\/b>/g);
    expect(after).toEqual(["STR <b>3</b>", "STR <b>2</b>"]);
  });
});

describe("the log: levels, turns, pictures (owner request, 2026-12-22)", () => {
  const withLevels = (state: unknown, logLevels: { standard: boolean; detail: boolean; debug: boolean }, open = false): string =>
    render({ ...(JSON.parse("{}") as object), ...screenInput(state), logLevels, logMenuOpen: open } as RenderInput);

  it("standard shows what happened and hides the bookkeeping", () => {
    const { state } = announced();
    const html = withLevels(state, { standard: true, detail: false, debug: false });
    expect(html).toContain("bleeds");
    // Negative space: locks are DETAIL, and the frame stack is DEBUG.
    expect(html).not.toMatch(/class="ev minor/);
    expect(html).not.toContain("Frame stack");
    expect(html).not.toContain(`class="evtype"`);
  });

  it("details adds the minor lines; debug adds the frame stack and engine names", () => {
    const { state } = announced();
    const detail = withLevels(state, { standard: true, detail: true, debug: false });
    expect(detail).toMatch(/class="ev minor/);
    expect(detail).not.toContain("Frame stack");
    const debug = withLevels(state, { standard: true, detail: false, debug: true });
    expect(debug).toContain("Frame stack");
    expect(debug).toContain(`class="evtype"`);
  });

  it("each box stands alone: details without standard hides the standard lines", () => {
    const { state } = announced();
    const html = withLevels(state, { standard: false, detail: true, debug: false });
    expect(html).not.toContain(`class="ev major`);
    expect(html).toMatch(/class="ev minor/);
  });

  it("groups lines under a heading per turn", () => {
    const { state } = announced();
    state.eventLog.push({ type: "TurnBegan", seat: "Bob", turnNumber: 99 } as never);
    state.eventLog.push({ type: "PoolGained", seat: "Bob", amount: 1 } as never);
    const html = withLevels(state, { standard: true, detail: false, debug: false });
    const heads = html.match(/class="turnhead">[^<]*/g) ?? [];
    expect(heads.length).toBeGreaterThanOrEqual(1);
    expect(heads.at(-1)).toContain("Turn 99 · Bob");
    // The line sits AFTER its heading.
    expect(html.indexOf("Turn 99 · Bob")).toBeLessThan(html.indexOf("gains 1 pool"));
  });

  it("draws the menu only when it is open, with all three boxes", () => {
    const { state } = announced();
    expect(withLevels(state, { standard: true, detail: false, debug: false }, false)).not.toContain("logmenu-pop");
    const open = withLevels(state, { standard: true, detail: false, debug: false }, true);
    for (const k of ["standard", "detail", "debug"]) expect(open).toContain(`data-loglevel="${k}"`);
    expect(open).toMatch(/data-loglevel="standard" checked/);
    expect(open).not.toMatch(/data-loglevel="debug" checked/);
  });
});

describe("highlightsFor: whom an option is about", () => {
  it("lights the acting vampire and a target named in the params, and nothing else", () => {
    const { state } = announced();
    const h = highlightsFor({ kind: "playCard", minion: "V1", params: { target: "M", mode: "superior", n: "2" } }, state);
    expect(h.actors).toEqual(["V1"]);
    expect(h.targets).toEqual(["M"]);
  });
  it("a block lights the blocker, and is aimed at the acting vampire", () => {
    const { state } = announced();
    const h = highlightsFor({ kind: "declareBlock", minion: "M" }, state);
    expect(h.actors).toEqual(["M"]);
    expect(h.targets).toEqual(["V1"]);
  });
  it("ignores values that are not minions on the table", () => {
    const { state } = announced();
    const h = highlightsFor({ kind: "answerChoice", params: { pick: "no-such-minion" } }, state);
    expect(h).toEqual({ actors: [], targets: [], seats: [] });
  });
  it("a Methuselah named in the params lights their whole mat (Redirection's new target), not a minion (owner 2026-12-28)", () => {
    const { state } = announced();
    const h = highlightsFor({ kind: "playCard", minion: "M", params: { to: "Carol", mode: "basic" } }, state);
    expect(h.seats).toEqual(["Carol"]);
    expect(h.targets).toEqual([]);
    // Negative space: a minion target is not a seat.
    expect(highlightsFor({ kind: "playCard", minion: "V1", params: { target: "M" } }, state).seats).toEqual([]);
  });
});

describe("seats and actions you can tell apart (owner request, 2026-12-22)", () => {
  it("themes the default bot names for display only, and leaves every other name alone", () => {
    expect(seatAlias("Bot 1")).toBe("Lord Ashcroft");
    expect(seatAlias("Bot 2")).toBe("Madame Voss");
    expect(seatAlias("Alice")).toBe("Alice");
    // Not a default name: a bot the player renamed, or a ninth bot.
    expect(seatAlias("Bot 9")).toBe("Bot 9");
    expect(seatAlias("Robot 1")).toBe("Robot 1");
  });

  it("gives each seat its own emblem and colour", () => {
    const state = threeSeatGame();
    const marks = state.seats.map((s) => `${seatEmblem(state, s.id).glyph}${seatEmblem(state, s.id).color}`);
    expect(new Set(marks).size).toBe(state.seats.length);
  });

  it("puts the emblem in front of a seat name in escaped text, and leaves tags alone", () => {
    const state = threeSeatGame();
    const out = badgeSeats(state, `<span data-name="Alice">Alice bleeds Bob</span>`);
    // Text is badged…
    expect((out.match(/class="sbadge"/g) ?? []).length).toBe(2);
    // …the attribute is not.
    expect(out).toContain(`data-name="Alice"`);
  });

  it("shows the action as the first thing in play, with its icon", () => {
    const { state } = announced();
    const html = screen(state);
    expect(html).toContain("actionchip");
    expect(html).toContain(actionIcon("bleed"));
  });

  it("an action taken WITH a card shows that card's scan, not the action emoji (owner report, 2026-12-28)", () => {
    const { state } = announced();
    const ev = [...state.eventLog].reverse().find((e) => e.type === "ActionAnnounced") as { cardName?: string };
    ev.cardName = "Kine Resources Contested";
    const chip = screen(state).split(`class="played actionchip"`)[1]!.split("</span>\n      </span>")[0]!;
    expect(chip).toContain("kineresourcescontested.jpg");
    expect(chip).not.toContain(actionIcon("bleed"));
  });

  it("a Sabbat path is drawn as its icon with the name in the tooltip; an unknown path keeps its name", () => {
    expect(pathBadge("Power and the Inner Voice")).toContain("static.krcg.org/svg/path/power.svg");
    expect(pathBadge("Power and the Inner Voice")).toContain(`title="Path of Power and the Inner Voice"`);
    expect(pathBadge("Death and the Soul")).toContain("path/death.svg");
    expect(pathBadge("Caine")).toContain("path/caine.svg");
    expect(pathBadge("Cathari")).toContain("path/cathari.svg");
    // Negative space: no spelled-out name on the badge, and no badge at all without a path.
    expect(pathBadge("Caine")).not.toContain(">Caine<");
    expect(pathBadge(null)).toBe("");
    expect(pathBadge("Night")).toContain(">Night<");
  });

  it("credits a strength bonus to the card that gave it, in play and in the log", () => {
    const { state } = inCombat();
    state.eventLog.push(
      { type: "CardPlayed", cardId: "c9", name: "Immortal Grapple", seat: "Alice", minion: "V1", mode: "superior" } as never,
      { type: "CombatStrengthChanged", minion: "V1", delta: 2, source: "Immortal Grapple" } as never,
    );
    const card = activeCards(state).find((c) => c.name === "Immortal Grapple");
    expect(card?.effects).toEqual(["+2 STR (V1)"]);
    const html = screen(state);
    expect(html).toContain(`class="ceffect">+2 STR`);
    // Negative space: a bonus from a source that played nothing here is not
    // pinned on an unrelated card.
    state.eventLog.push({ type: "CombatStrengthChanged", minion: "M", delta: 1, source: "Something Else" } as never);
    expect(activeCards(state).find((c) => c.name === "Immortal Grapple")?.effects).toEqual(["+2 STR (V1)"]);
  });
});

describe("abilities, maneuvers and presses stay on the strip (owner request, 2026-12-23)", () => {
  it("shows a card in play being USED, with what followed it, on its own entry", () => {
    const { state } = inCombat();
    state.eventLog.push(
      { type: "AbilityUsed", cardId: "opikun", name: "Opikun", seat: "Bob", minion: "M" } as never,
      { type: "BloodBurned", minion: "M", amount: 1 } as never,
      { type: "DamagePrevented", minion: "M", amount: 2 } as never,
    );
    const item = activeCards(state).find((c) => c.name === "Opikun");
    expect(item).toMatchObject({ kind: "ability", seat: "Bob", minion: "M" });
    expect(item?.effects.some((e) => e.includes("burns 1 blood"))).toBe(true);
    expect(item?.effects.some((e) => e.includes("prevents 2 damage"))).toBe(true);
    const html = screen(state);
    expect(html).toContain("Opikun");
    expect(html).toContain(`<span class="pmode">ability</span>`);
  });

  it("does not hang a later effect on a card played from the hand", () => {
    const { state } = inCombat();
    state.eventLog.push(
      { type: "CardPlayed", cardId: "c9", name: "Conditioning", seat: "Alice", minion: "V1", mode: "basic" } as never,
      { type: "DamagePrevented", minion: "M", amount: 2 } as never,
    );
    expect(activeCards(state).find((c) => c.name === "Conditioning")?.effects).toEqual([]);
  });

  it("shows a maneuver and a press as their own entries, each time they happen", () => {
    const { state } = inCombat();
    state.eventLog.push(
      { type: "ManeuverUsed", seat: "Bob", minion: "M" } as never,
      { type: "RangeSet", range: "long" } as never,
      { type: "ManeuverUsed", seat: "Alice", minion: "V1" } as never,
      { type: "RangeSet", range: "close" } as never,
      { type: "PressUsed", seat: "Alice", toContinue: true } as never,
    );
    const items = activeCards(state);
    expect(items.filter((c) => c.kind === "maneuver").length).toBe(2);
    expect(items.filter((c) => c.kind === "press").length).toBe(1);
    // Each maneuver keeps ITS range change.
    const maneuvers = items.filter((c) => c.kind === "maneuver");
    expect(maneuvers[0]!.effects).toEqual(["Range is now long"]);
    expect(maneuvers[1]!.effects).toEqual(["Range is now close"]);
  });
});
