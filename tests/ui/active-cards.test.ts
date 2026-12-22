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
import { VtesEngine } from "../../src/engine/index.ts";
import {
  actionStepLabel,
  activeCards,
  combatStepLabel,
  minionRoles,
} from "../../src/ui/activecards.ts";
import type { RenderInput } from "../../src/ui/render.ts";
import { render } from "../../src/ui/render.ts";
import { runTrace, testRegistry, threeSeatGame } from "../engine/fixtures.ts";

function screen(state: unknown): string {
  return render({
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
  });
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
