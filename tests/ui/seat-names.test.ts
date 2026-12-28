/**
 * Bot seats are "Bot N" to the engine and "Madame Voss" on the table
 * (`seatAlias`). Every place the screen prints a seat — or text the engine
 * built from a seat id — must print the table name (owner report
 * 2026-12-28: the Kine Resources dialog listed "Bot 3, Bot 4, Bot 1").
 */
import { describe, expect, it } from "vitest";
import type { DecisionPoint, LegalOption } from "../../src/engine/index.ts";
import type { RenderInput } from "../../src/ui/render.ts";
import { render } from "../../src/ui/render.ts";
import { aliasSeatsIn, seatAlias } from "../../src/ui/seatmark.ts";
import { threeSeatGame } from "../engine/fixtures.ts";

/** The three-seat fixture with Bob and Carol sitting as default bots. */
function botTable(): ReturnType<typeof threeSeatGame> {
  const json = JSON.stringify(threeSeatGame())
    .replace(/Bob/g, "Bot 2")
    .replace(/Carol/g, "Bot 3");
  return JSON.parse(json) as ReturnType<typeof threeSeatGame>;
}

function screen(state: unknown, over: Partial<RenderInput> = {}): string {
  return render({
    state: state as RenderInput["state"],
    dp: null,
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
    ...over,
  });
}

/** Text outside tags only — data-* attributes keep the id on purpose. */
const visible = (html: string): string => html.replace(/<[^>]*>/g, " ");

describe("aliasSeatsIn", () => {
  it("names every default bot seat in a piece of text", () => {
    expect(aliasSeatsIn("Allocate: Bot 2=3,Bot 4=1")).toBe(
      `Allocate: ${seatAlias("Bot 2")}=3,${seatAlias("Bot 4")}=1`,
    );
    expect(aliasSeatsIn("Bot 3-c6")).toBe(`${seatAlias("Bot 3")}-c6`);
  });

  it("leaves people's names, and words that only look alike, alone", () => {
    expect(aliasSeatsIn("Alice bleeds Istvan")).toBe("Alice bleeds Istvan");
    expect(aliasSeatsIn("Robot 2")).toBe("Robot 2");
    // A seat with no default name keeps its id rather than vanishing.
    expect(aliasSeatsIn("Bot 9")).toBe("Bot 9");
  });
});

describe("table names on the screen", () => {
  it("the allocation dialog lists recipients by their table names", () => {
    const spelled = "Bot 2=3,Bot 3=1";
    const dp = {
      seat: "Alice",
      window: "referendum.terms",
      seq: 7,
      options: [
        { id: `terms:${spelled}`, kind: "chooseTerms", label: `Allocate: ${spelled}`, params: { alloc: spelled } },
        { id: "pass", kind: "pass", label: "Pass" },
      ] as LegalOption[],
    } as DecisionPoint;
    const html = screen(botTable(), { dp, allocOpen: true, allocDraft: {} });
    expect(html).toContain(`<span class="allocwho">${seatAlias("Bot 2")}</span>`);
    expect(html).toContain(`<span class="allocwho">${seatAlias("Bot 3")}</span>`);
    // The box still answers with the id the engine offered.
    expect(html).toContain(`data-who="Bot 2"`);
  });

  it("the vote tally names each seat's pill", () => {
    const state = botTable();
    state.frames.push({
      kind: "referendum",
      actionId: "a1",
      caller: "Bot 2",
      cardName: "Kine Resources Contested",
      variant: "political",
      bloodHuntTarget: null,
      callingMinion: null,
      voteGrants: {},
      step: "polling",
      terms: {},
      votes: [],
      usedSources: [],
      cycle: { seats: [], index: 0, passes: 0 } as never,
    } as never);
    const html = screen(state);
    expect(html).toContain(`title="${seatAlias("Bot 2")}: 0 for, 0 against"`);
    expect(html).toContain(`called by ${seatAlias("Bot 2")}`);
  });

  it("no visible text anywhere on the table says 'Bot N'", () => {
    // The negative space, over the whole screen: mats, instance ids, the
    // turn readout, the option bar. Attributes are excluded — the engine
    // ids live there and must.
    const state = botTable();
    const dp = {
      seat: "Bot 2",
      window: "turn.master",
      seq: 3,
      options: [{ id: "bleed:x:Bot 3", kind: "pass", label: "Bleed Bot 3" }] as LegalOption[],
    } as DecisionPoint;
    const text = visible(screen(state, { dp }));
    expect(text).toContain(seatAlias("Bot 2"));
    expect(text).not.toMatch(/\bBot \d\b/);
  });
});
