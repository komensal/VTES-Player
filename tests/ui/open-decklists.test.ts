/**
 * The open-decklists table rule (openspec boty-2-liga, task 7.1 and 7.2):
 * the setup field, the lobby switch and its memory, the state it deals, what
 * a saved game keeps, the panel at the table, and what a network peer is
 * sent. The information boundary itself, over whole games and with positive
 * controls, is `tests/ai/information-boundary.test.ts`.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { HeuristicAgent } from "../../src/ai/heuristic.ts";
import { redactFor, VtesEngine, viewFor } from "../../src/engine/index.ts";
import { buildHandlerRegistry } from "../../src/cards/effects/cards.ts";
import { HostSession } from "../../src/net/host.ts";
import { PeerTransport } from "../../src/net/peer.ts";
import { loopback } from "../../src/net/protocol.ts";
import { buildGame } from "../../src/ui/decks.ts";
import type { GameSetup } from "../../src/ui/decks.ts";
import { preconDeck, supportedPrecons } from "../../src/ui/deckimport.ts";
import { isSavedGame, replay, toSave } from "../../src/ui/history.ts";
import { buildTable, defaultTable } from "../../src/ui/newgame.ts";
import { render } from "../../src/ui/render.ts";
import type { RenderInput } from "../../src/ui/render.ts";
import { DEFAULT_SETTINGS, loadSettings, saveSettings } from "../../src/ui/settings.ts";
import { LocalTransport } from "../../src/ui/transport.ts";

const precon = supportedPrecons().filter((p) => p.playable)[0]!;
const SEATS = ["Alice", "Bob", "Carol"];
const decks = SEATS.map((s) => preconDeck(precon.set, precon.name, s)!);
const dealt = (open?: boolean): GameSetup => ({
  decks,
  seed: 7,
  maxTurns: 40,
  ...(open === undefined ? {} : { openDecklists: open }),
});

function fakeStorage(): Map<string, string> {
  const map = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  });
  return map;
}

describe("the lobby switch's memory", () => {
  beforeEach(() => fakeStorage());

  it("is off by default, and a fresh store reads off", () => {
    expect(DEFAULT_SETTINGS.openDecklists).toBe(false);
    expect(loadSettings().openDecklists).toBe(false);
  });

  it("remembers the last choice", () => {
    saveSettings({ ...loadSettings(), openDecklists: true });
    expect(loadSettings().openDecklists).toBe(true);
    saveSettings({ ...loadSettings(), openDecklists: false });
    expect(loadSettings().openDecklists).toBe(false);
  });

  it("reads settings stored before the switch existed as off, and a stray value as off", () => {
    const store = fakeStorage();
    saveSettings(loadSettings());
    const [key] = [...store.keys()];
    const blob = JSON.parse(store.get(key!)!) as Record<string, unknown>;
    delete blob["openDecklists"];
    store.set(key!, JSON.stringify(blob));
    expect(loadSettings().openDecklists).toBe(false);
    store.set(key!, JSON.stringify({ ...blob, openDecklists: "yes" }));
    expect(loadSettings().openDecklists).toBe(false);
  });
});

describe("the rule travels from the lobby into the setup and the state", () => {
  it("is carried by the table config into the setup, and absent when off", () => {
    const on = buildTable({ ...defaultTable("Aaron"), seed: 1, openDecklists: true });
    expect(on.problems).toEqual([]);
    expect(on.setup?.openDecklists).toBe(true);
    const off = buildTable({ ...defaultTable("Aaron"), seed: 1 });
    expect(off.setup).not.toBeNull();
    expect("openDecklists" in off.setup!).toBe(false);
  });

  it("is copied into the dealt state only when on", () => {
    expect(buildGame(dealt(true)).openDecklists).toBe(true);
    // ABSENT, not false: a game dealt without the rule is the game of old.
    for (const s of [dealt(), dealt(false)]) {
      expect("openDecklists" in buildGame(s)).toBe(false);
    }
    expect(JSON.stringify(buildGame(dealt(false)))).toBe(JSON.stringify(buildGame(dealt())));
  });
});

describe("saved games", () => {
  /** Play some decisions on a bare engine; the log is the state's own. */
  function played(setup: GameSetup, decisions: number): VtesEngine {
    const engine = new VtesEngine(buildGame(setup), buildHandlerRegistry());
    for (let i = 0; i < decisions; i++) {
      const dp = engine.decision();
      if (!dp) break;
      engine.choose((dp.options.find((o) => o.kind === "pass") ?? dp.options[0]!).id);
    }
    return engine;
  }

  it("keeps the rule through a save, a JSON round trip and a replay", () => {
    const live = played(dealt(true), 60);
    const file: unknown = JSON.parse(JSON.stringify(toSave(dealt(true), live.state.commandLog)));
    expect(isSavedGame(file)).toBe(true);
    const saved = file as ReturnType<typeof toSave>;
    expect(saved.setup.openDecklists).toBe(true);
    const back = replay(saved.setup, saved.commands);
    expect(back.state.openDecklists).toBe(true);
    expect(JSON.stringify(back.state)).toBe(JSON.stringify(live.state));
    expect(redactFor(back.state, "Alice").seats.every((s) => s.deckList !== undefined)).toBe(true);
  });

  it("replays a save made before the rule existed exactly as before", () => {
    const live = played(dealt(), 60);
    expect(live.state.commandLog.length).toBeGreaterThan(10);
    const old = JSON.parse(JSON.stringify(toSave(dealt(), live.state.commandLog))) as ReturnType<typeof toSave>;
    // An old save has no such field at all, and the replay is the same game.
    expect("openDecklists" in old.setup).toBe(false);
    const back = replay(old.setup, old.commands);
    expect(JSON.stringify(back.state)).toBe(JSON.stringify(live.state));
    expect("openDecklists" in back.state).toBe(false);
    // And with the rule off every other seat's list is still hidden.
    const masked = redactFor(back.state, "Alice");
    expect(masked.seats.filter((s) => s.deckList !== undefined).map((s) => s.id)).toEqual(["Alice"]);
  });
});

describe("the panel at the table", () => {
  function input(t: LocalTransport, decklistOpen: string | null, localSeat: string | null = "Alice"): RenderInput {
    t.setLocalSeat(localSeat);
    return inputOf(t.view(), t.decision(), decklistOpen, localSeat);
  }
  function inputOf(
    state: RenderInput["state"],
    dp: RenderInput["dp"],
    decklistOpen: string | null,
    localSeat: string | null,
  ): RenderInput {
    return {
      state,
      dp,
      eventFilter: "",
      canUndo: false,
      canRewind: true,
      omniscient: false,
      selectedCard: null,
      handOrder: [],
      settingsOpen: false,
      autoPass: {},
      aiSeats: {},
      thinking: false,
      waitingFor: null,
      notices: [],
      finished: null,
      aiDelayMs: 0,
      passTimeoutMs: 0,
      passClockMs: null,
      helpQuery: "",
      helpOpen: false,
      helpOpenSections: [],
      cardTextPx: 15,
      seatFaces: {},
      localSeat,
      ashOpen: null,
      decklistOpen,
      canLeave: false,
      canChat: false,
      canModerate: true,
      moderation: null,
      chatColor: "#c9a227",
      chatSettingsOpen: false,
      emojiOpen: false,
      emojiCategory: "vtes",
    };
  }
  const panelOf = (html: string): string => /id="decklistview"[\s\S]*?<\/section>/.exec(html)?.[0] ?? "";
  const buttons = (html: string): string[] =>
    [...html.matchAll(/data-decklist="([^"]+)"/g)].map((m) => m[1]!);

  it("offers a control on every seat with the rule on, and none with it off", () => {
    expect(buttons(render(input(new LocalTransport({ setup: dealt(true) }), null))).sort()).toEqual([...SEATS].sort());
    // Off: not even the viewer's OWN list gets a control (it is not a table rule then).
    expect(buttons(render(input(new LocalTransport({ setup: dealt(false) }), null)))).toEqual([]);
    expect(buttons(render(input(new LocalTransport({ setup: dealt() }), null)))).toEqual([]);
  });

  it("opens another seat's list: crypt and library grouped, with counts", () => {
    const t = new LocalTransport({ setup: dealt(true) });
    const panel = panelOf(render(input(t, "Bob")));
    expect(panel).toContain("Bob");
    const bob = t.view().seats.find((s) => s.id === "Bob")!;
    const list = bob.deckList!;
    expect(panel).toContain(`Crypt (${list.crypt.length})`);
    expect(panel).toContain(`Library (${list.library.length})`);
    // Grouped by type: at least two library sections, each headed with its total.
    const heads = [...panel.matchAll(/<h4 class="decksec-head">([^<]+) \((\d+)\)<\/h4>/g)];
    const sections = heads.filter((m) => m[1] !== "Crypt" && m[1] !== "Library");
    expect(sections.length).toBeGreaterThan(1);
    expect(sections.reduce((n, m) => n + Number(m[2]), 0)).toBe(list.library.length);
    // Counts: every row's quantity, summed, is the library plus the crypt.
    const qty = [...panel.matchAll(/<span class="dqty">(\d+)×<\/span>/g)].reduce((n, m) => n + Number(m[1]), 0);
    expect(qty).toBe(list.library.length + list.crypt.length);
  });

  it("opens nothing for a seat whose list the view does not hold", () => {
    const t = new LocalTransport({ setup: dealt(false) });
    expect(panelOf(render(input(t, "Bob")))).toBe("");
  });

  it("shows what the deck STARTED with: it does not shrink as cards are drawn", () => {
    const engine = new VtesEngine(buildGame(dealt(true)), buildHandlerRegistry());
    const view = (id: string): string =>
      panelOf(render(inputOf(redactFor(engine.state, "Alice"), engine.decision(), id, "Alice")));
    const before = SEATS.map(view);
    const libraries = (): number[] => engine.state.seats.map((s) => s.library.length);
    const start = libraries();
    const agents = new Map(SEATS.map((id, i) => [id, new HeuristicAgent({ seed: 5 + i })]));
    for (let i = 0; i < 1500; i++) {
      const dp = engine.decision();
      if (!dp) break;
      engine.choose(agents.get(dp.seat)!.decide(dp, dp.options, viewFor(engine.state, dp.seat)));
    }
    // Not vacuous: cards really left a library, and the table really played.
    expect(libraries().some((n, i) => n < start[i]!)).toBe(true);
    expect(SEATS.map(view)).toEqual(before);
    expect(before.every((p) => p.length > 500)).toBe(true);
  });

  it("does not name which vampires are face down: the crypt half is sorted, not in dealt order", () => {
    // The real list is written in dealt order (the first names ARE the
    // uncontrolled region), so the view must sort it.
    let unsortedSomewhere = false;
    for (let seed = 1; seed <= 6; seed++) {
      const state = buildGame({ ...dealt(true), seed });
      for (const s of state.seats) {
        const real = s.deckList!.crypt;
        if (real.join("|") !== [...real].sort((a, b) => a.localeCompare(b)).join("|")) unsortedSomewhere = true;
        for (const viewer of SEATS) {
          const seen = redactFor(state, viewer).seats.find((x) => x.id === s.id)!.deckList!.crypt;
          expect(seen).toEqual([...seen].sort((a, b) => a.localeCompare(b)));
        }
      }
    }
    // Positive control: the raw lists really are unsorted, so the check above has teeth.
    expect(unsortedSomewhere).toBe(true);
  });
});

describe("a network peer", () => {
  const settle = async (): Promise<void> => {
    for (let i = 0; i < 8; i++) await Promise.resolve();
  };
  async function peerAt(open: boolean): Promise<PeerTransport> {
    const host = new LocalTransport({ setup: dealt(open) });
    const session = new HostSession(host);
    const { host: hostSide, peer: peerSide } = loopback();
    session.accept(hostSide);
    const peer = new PeerTransport(peerSide, "Bob", "Bob");
    await settle();
    return peer;
  }

  it("is sent the other seats' lists when the rule is on", async () => {
    const peer = await peerAt(true);
    const view = peer.view();
    expect(view.openDecklists).toBe(true);
    for (const s of view.seats) expect(s.deckList?.library.length, s.id).toBeGreaterThan(50);
    // …and still not their hands.
    for (const s of view.seats.filter((x) => x.id !== "Bob")) {
      expect(s.hand.every((c) => c.name === "")).toBe(true);
    }
  });

  it("is sent only its own list when the rule is off", async () => {
    const peer = await peerAt(false);
    const view = peer.view();
    expect(view.openDecklists).toBeUndefined();
    expect(view.seats.filter((s) => s.deckList !== undefined).map((s) => s.id)).toEqual(["Bob"]);
  });
});
