/**
 * HOT SEAT — several people at one screen, alongside bots
 * (docs/hotseat-design.md).
 *
 * What these pin:
 *  - setup: a table can seat more than one local human, and says which
 *    seats are humans and which are bots; hot seat cannot mix with online;
 *  - the hand-over: between two different humans' decisions the view shows
 *    NOBODY's hand, the authority refuses an answer, and after the reveal
 *    the view is exactly what a peer in that seat would be sent — never the
 *    previous person's hand. Asserted at every decision of a walk, with a
 *    count of the hand-overs met (out-of-turn reactions included), because
 *    an invariant that was never exercised holds vacuously;
 *  - the pass clock does not run behind the curtain;
 *  - a solo table never asks for a hand-over (negative control);
 *  - save/load keeps the humans human.
 */

import { afterEach, describe, expect, it } from "vitest";
import { HeuristicAgent } from "../../src/ai/heuristic.ts";
import type { DecisionPoint, GameState } from "../../src/engine/index.ts";
import { turnSeatOf } from "../../src/engine/index.ts";
import { FACE_DOWN } from "../../src/engine/agent.ts";
import type { GameSetup } from "../../src/ui/decks.ts";
import { isSavedGame } from "../../src/ui/history.ts";
import type { SavedGame } from "../../src/ui/history.ts";
import { handOverScreen } from "../../src/ui/hotseat.ts";
import type { TableConfig } from "../../src/ui/newgame.ts";
import {
  botSeats,
  buildTable,
  defaultTable,
  hotseatSeats,
  isHotseatTable,
} from "../../src/ui/newgame.ts";
import { botSeatsFor, seatsFor } from "../../src/ui/savedgames.ts";
import { LocalTransport } from "../../src/ui/transport.ts";

/** Ann (the host) and Bea share the screen; two bots fill the table. */
function hotseatTable(): TableConfig {
  const table = defaultTable("Ann", (i) => `Bot ${i}`);
  table.seed = 7;
  table.seats[1]!.kind = "local";
  table.seats[1]!.name = "Bea";
  return table;
}

function dealt(table: TableConfig): GameSetup {
  const build = buildTable(table);
  expect(build.problems).toEqual([]);
  return { ...build.setup!, maxTurns: 30 };
}

const open: LocalTransport[] = [];
afterEach(() => {
  for (const t of open.splice(0)) t.stop();
});

function hotseatTransport(
  table: TableConfig,
  extra: { passTimeoutMs?: number; commands?: SavedGame["commands"] } = {},
): LocalTransport {
  const t = new LocalTransport({
    setup: dealt(table),
    ...(extra.commands ? { commands: extra.commands } : {}),
    ...(extra.passTimeoutMs ? { passTimeoutMs: extra.passTimeoutMs } : {}),
  });
  open.push(t);
  botSeats(table).forEach((seat, i) => t.setAgent(seat, new HeuristicAgent({ seed: 11 + i })));
  t.setHotseat(hotseatSeats(table));
  return t;
}

/** Every card in `seat`'s hand, as `view` shows it. */
function handNames(view: GameState, seat: string): string[] {
  return view.seats.find((s) => s.id === seat)!.hand.map((c) => c.name);
}

/** Bleed, block, pass, end the phase — in that order. A walker that only
 *  passes never opens anybody's reaction window. */
function nextMove(dp: DecisionPoint): string {
  return (
    dp.options.find((o) => o.id.startsWith("block:")) ??
    dp.options.find((o) => o.id.startsWith("bleed:")) ??
    dp.options.find((o) => o.kind === "pass") ??
    dp.options.find((o) => o.kind === "endMinionPhase") ??
    dp.options[0]!
  ).id;
}

describe("setting up a hot-seat table", () => {
  it("seats two local humans and two bots, and says which is which", () => {
    const table = hotseatTable();
    expect(isHotseatTable(table)).toBe(true);
    expect(buildTable(table).problems).toEqual([]);
    expect(hotseatSeats(table)).toEqual(["Ann", "Bea"]);
    expect(botSeats(table)).toEqual(["Bot 2", "Bot 3"]);
    // No seat is both, and no seat is neither.
    const all = table.seats.map((s) => s.name).sort();
    expect([...hotseatSeats(table), ...botSeats(table)].sort()).toEqual(all);
  });

  it("is NOT a hot-seat table with one human (negative control)", () => {
    const solo = defaultTable("Ann");
    expect(isHotseatTable(solo)).toBe(false);
    expect(hotseatSeats(solo)).toEqual([]);
  });

  it("refuses to mix players at this screen with online seats", () => {
    const table = hotseatTable();
    table.seats[2]!.kind = "open";
    table.privateGame = false;
    const problems = buildTable(table).problems.map((p) => p.problem);
    expect(problems).toContain("players sharing this screen cannot be mixed with online seats");
    // …and that sentence is caused by the MIX, not by the open seat.
    const online = defaultTable("Ann");
    online.seats[2]!.kind = "open";
    online.privateGame = false;
    expect(buildTable(online).problems.map((p) => p.problem)).not.toContain(
      "players sharing this screen cannot be mixed with online seats",
    );
  });
});

describe("the hand-over", () => {
  it("shows nobody's hand until the person asked takes the screen", () => {
    const t = hotseatTransport(hotseatTable());
    const dp = t.decision()!;
    expect(["Ann", "Bea"]).toContain(dp.seat);
    // Nobody holds the screen at the start, so even the first human
    // decision is a hand-over.
    expect(t.screenSeat).toBeNull();
    expect(t.handOverTo()).toBe(dp.seat);
    const curtain = t.view();
    for (const human of ["Ann", "Bea"]) {
      const hand = handNames(curtain, human);
      expect(hand.length).toBeGreaterThan(0);
      expect(hand.every((n) => n === FACE_DOWN)).toBe(true);
    }
    expect(curtain).toEqual(t.spectatorState());
    // The authority refuses an answer from behind the curtain.
    return expect(t.choose(dp.options[0]!.id)).rejects.toThrow(/Pass the screen/);
  });

  it("after the reveal shows ONLY that person's hand", () => {
    const t = hotseatTransport(hotseatTable());
    const asked = t.decision()!.seat;
    const other = asked === "Ann" ? "Bea" : "Ann";
    t.revealHandOver();
    expect(t.screenSeat).toBe(asked);
    expect(t.handOverTo()).toBeNull();
    const view = t.view();
    expect(handNames(view, asked).every((n) => n !== FACE_DOWN)).toBe(true);
    expect(handNames(view, other).every((n) => n === FACE_DOWN)).toBe(true);
    expect(view).toEqual(t.stateFor(asked));
  });

  it("never shows one human's hand to the next, at any decision of a game", async () => {
    const table = hotseatTable();
    // Seed 5: a deal where a shared-screen human gets a REAL off-turn choice (a block). Since lone
    // Passes go by in the background (2026-12-29), the default deal (7) gives them none off-turn.
    table.seed = 5;
    const t = hotseatTransport(table, { passTimeoutMs: 60_000 });
    let handOvers = 0;
    let offTurnHandOvers = 0;
    let decisions = 0;
    let previous: string | null = null;
    for (let step = 0; step < 4000; step++) {
      const dp = t.decision();
      if (!dp) break;
      const to = t.handOverTo();
      if (to !== null) {
        handOvers++;
        expect(to).toBe(dp.seat);
        // Behind the curtain: the table as a spectator sees it.
        expect(t.view()).toEqual(t.spectatorState());
        if (previous !== null && previous !== to) {
          expect(handNames(t.view(), previous).every((n) => n === FACE_DOWN)).toBe(true);
        }
        const offTurn = turnSeatOf(t.view()) !== dp.seat;
        if (offTurn) {
          offTurnHandOvers++;
          // The clock never runs on a decision nobody has been shown…
          expect(t.passClockMs()).toBeNull();
        }
        t.revealHandOver();
        // …and does once the screen is taken, where the clock applies.
        if (offTurn && dp.options.some((o) => o.kind === "pass")) {
          expect(t.passClockMs()).not.toBeNull();
        }
        previous = to;
      }
      // Whoever is asked, the screen is drawn through the holder's eyes
      // and nobody else's — exactly what a peer in that seat is sent.
      expect(t.screenSeat).toBe(dp.seat);
      expect(t.view()).toEqual(t.stateFor(dp.seat));
      decisions++;
      await t.choose(nextMove(dp));
    }
    // The invariant was exercised, not merely never contradicted.
    expect(decisions).toBeGreaterThan(50);
    expect(handOvers).toBeGreaterThan(4);
    expect(offTurnHandOvers).toBeGreaterThan(0);
  });

  it("passes a shared-screen human's lone Pass in the background, never behind a curtain (owner 2026-12-29)", async () => {
    const t = hotseatTransport(hotseatTable());
    let curtains = 0;
    for (let step = 0; step < 3000; step++) {
      const dp = t.decision();
      if (!dp) break;
      // Nobody is ever asked a Pass-only question: the transport answered it.
      expect(dp.options.length === 1 && dp.options[0]!.kind === "pass").toBe(false);
      if (t.handOverTo() !== null) {
        curtains++;
        expect(dp.options.some((o) => o.kind !== "pass")).toBe(true);
        t.revealHandOver();
      }
      await t.choose(nextMove(dp));
    }
    // Still a hot-seat game: a real choice is still handed over.
    expect(curtains).toBeGreaterThan(2);
  });

  it("a solo table never asks for a hand-over (negative control)", async () => {
    const table = defaultTable("Ann");
    table.seed = 7;
    const t = new LocalTransport({ setup: dealt(table) });
    open.push(t);
    botSeats(table).forEach((seat, i) => t.setAgent(seat, new HeuristicAgent({ seed: 11 + i })));
    t.setLocalSeat("Ann");
    for (let step = 0; step < 200; step++) {
      const dp = t.decision();
      if (!dp) break;
      expect(t.handOverTo()).toBeNull();
      expect(t.screenSeat).toBeNull();
      await t.choose(nextMove(dp));
    }
  });

  it("the curtain calls a default bot-named seat by the alias the table uses (owner report 2026-12-29)", () => {
    const html = handOverScreen("Bot 4", undefined);
    expect(html).toContain("Sister Vesper");
    expect(html).not.toContain(">Bot 4<");
    expect(html).toContain('data-seat="Bot 4"'); // the id the reveal sends is unchanged
  });

  it("the curtain names the seat and draws nothing of the table", () => {
    const html = handOverScreen("Bea", { avatar: null, bot: false });
    expect(html).toContain("Pass the screen to <strong>Bea</strong>");
    expect(html).toContain('id="handover-reveal"');
    // Every card the table draws carries `data-zoom`; a hand slot is
    // `handslot`. The curtain has neither.
    expect(html).not.toContain("data-zoom");
    expect(html).not.toContain("handslot");
    // A name is text, never markup.
    expect(handOverScreen("<b>x</b>", undefined)).not.toContain("<b>x</b>");
  });
});

describe("saving and loading a hot-seat game", () => {
  async function midGame(): Promise<{ t: LocalTransport; save: SavedGame }> {
    const t = hotseatTransport(hotseatTable());
    for (let step = 0; step < 60; step++) {
      const dp = t.decision();
      if (!dp) break;
      if (t.handOverTo() !== null) t.revealHandOver();
      await t.choose(nextMove(dp));
    }
    // Through JSON, as a slot or a file would carry it.
    const save = JSON.parse(JSON.stringify(t.history!.snapshot())) as SavedGame;
    return { t, save };
  }

  it("records who shared the screen and who the bots were", async () => {
    const { save } = await midGame();
    expect(isSavedGame(save)).toBe(true);
    expect(save.hotseatSeats).toEqual(["Ann", "Bea"]);
    expect([...save.botSeats!].sort()).toEqual(["Bot 2", "Bot 3"]);
  });

  it("loads with both humans human and only the bots handed to the AI", async () => {
    const { t, save } = await midGame();
    const who = seatsFor(save, "Ann");
    expect(who.assumed).toBe(false);
    expect(who.hotseat).toEqual(["Ann", "Bea"]);
    expect([...who.bots].sort()).toEqual(["Bot 2", "Bot 3"]);
    expect(who.bots).not.toContain("Bea");

    const loaded = new LocalTransport({ setup: save.setup, commands: save.commands });
    open.push(loaded);
    who.bots.forEach((seat, i) => loaded.setAgent(seat, new HeuristicAgent({ seed: 11 + i })));
    loaded.setHotseat(who.hotseat);
    // The same question is on the table, and it waits for a person.
    const dp = loaded.decision()!;
    expect(dp.seat).toBe(t.decision()!.seat);
    expect(["Ann", "Bea"]).toContain(dp.seat);
    expect(loaded.agentSeats[dp.seat]).toBeUndefined();
    // Nobody holds the screen after a load: it opens on the hand-over.
    expect(loaded.handOverTo()).toBe(dp.seat);
    expect(loaded.view()).toEqual(loaded.spectatorState());
  });

  it("a save that names its humans but not its bots is a fact, not a guess", async () => {
    const { save } = await midGame();
    const { botSeats: _dropped, ...older } = save;
    const bots = botSeatsFor(older, "Ann");
    expect(bots.assumed).toBe(false);
    expect([...bots.seats].sort()).toEqual(["Bot 2", "Bot 3"]);
  });

  it("a save without the field loads exactly as before (negative space)", async () => {
    const { save } = await midGame();
    const { hotseatSeats: _gone, ...solo } = save;
    expect(seatsFor(solo, "Ann").hotseat).toEqual([]);
    const { botSeats: _b, ...legacy } = solo;
    // The old guess: every seat but yours is a bot, and it is SAID.
    expect(seatsFor(legacy, "Ann").assumed).toBe(true);
    expect(seatsFor(legacy, "Ann").bots).toContain("Bea");
  });

  it("rejects a damaged hotseatSeats field", () => {
    const base = { version: 1, setup: { decks: [] }, commands: [] };
    expect(isSavedGame({ ...base, hotseatSeats: ["Ann"] })).toBe(true);
    expect(isSavedGame({ ...base, hotseatSeats: "Ann" })).toBe(false);
    expect(isSavedGame({ ...base, hotseatSeats: [1] })).toBe(false);
  });
});
