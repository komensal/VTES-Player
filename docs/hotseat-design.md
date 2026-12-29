# Hot seat — several people at one screen

**Owner question, 2026-12-28:** is there a hot-seat mode "like in Heroes",
so several people can sit at one table? There was not: the main shell
seated one local player plus bots, open seats and remote (PeerJS) seats.
Built in **0.17.68**.

The old debug UI already knew the idea (`docs/debug-ui-design.md` §6.2:
`LocalTransport` with no local seat masks the view to whoever is being
asked). What it never had is the thing that makes a hot seat *fair*: a
**hand-over screen**, so the next person never sees the previous one's
hand on the way to their own.

---

## 0. Rules it has to live beside

- **The information boundary stays where it is.** Every human sees the
  table through `redactFor(state, seat)` — exactly what a PeerJS guest in
  that seat is sent (`stateFor`). Bots still see only `redactFor` /
  `viewFor` for their own seat; nothing here touches the agent path.
- **Never auto-skip a player** (CLAUDE.md, `pass-timeout-design.md` §0).
  Per-seat auto-pass keeps its rule (only a LONE pass, off by default,
  per seat) — **except for the shared-screen humans** (owner request
  2026-12-29): a hot-seat seat whose whole option list is Pass is passed
  in the background, with no curtain, because handing the screen over
  only to press that one button flicked the table between players all
  game. A decision with anything besides Pass still gets the curtain. The pass clock keeps
  its four conditions and gains a fifth: **it does not run while the
  screen is waiting to be handed over** — a player cannot be timed out on
  a decision they have not been shown.
- **Cards and the engine are untouched.** Hot seat is a client concern,
  like auto-pass and the AI pacing; nothing reaches the command log, so a
  hot-seat save replays identically whoever holds the seats later.

## 1. Setup: a new seat kind, `local`

`SeatKind` gains **`"local"`** — "a person at this screen". The host's own
seat stays `"you"`. A table is a **hot-seat table** when it has at least
one `local` seat; `hotseatSeats(config)` lists its humans (the `you` seat
first, then every `local` seat) and is the one place that question is
answered.

- The seat box's kind select offers **Player (this screen)** beside Bot
  and Open. Every non-host seat already has a name box, so "a name per
  seat" needs nothing new; names are seat ids and `buildTable` already
  refuses duplicates.
- **Hot seat and online do not mix.** A remote seat is answered by a peer;
  a host whose screen followed "whoever is asked" would show that peer's
  hand to the room. `buildTable` refuses the mix with a sentence, and the
  select does not offer `local` on an online table or `open` on a
  hot-seat one, so the refusal is a backstop rather than the interface.
- `LobbySeat.kind` (the net protocol) gains `"local"` so a table being
  edited while a room is open still type-checks; such a table cannot be
  started, by the rule above.

## 2. The authority holds the screen: `LocalTransport.setHotseat`

The shell hands the transport the list of hot-seat humans
(`setHotseat(seats)`). The transport then keeps **which human currently
has the screen** (`screenSeat`). One place, the same place masking
already lives — `view()` is the information boundary, and putting the
curtain anywhere else would make a second one.

- `handOverTo()` — the seat the screen must be passed to, or null. It is
  the deciding seat when that seat is a hot-seat human, no AI move is on
  the timer, and it is **not** the seat that has the screen. The very
  first human decision of the game is a hand-over too (nobody has the
  screen yet).
- `revealHandOver()` — the person has the screen: `screenSeat` becomes the
  deciding seat, the pass clock is synced (it starts now, not when the
  decision was raised), and the table repaints.
- `view()` in hot-seat mode masks to **`screenSeat` while it is that
  seat's decision or an AI is thinking**, and to **nobody (`NO_SEAT`)
  while a hand-over is pending**. The pause after an AI move is drawn
  through the eyes of the human who has the screen, never through the
  bot's (§10.3 of the debug-UI doc), and never through a human who has
  not yet taken it — the old `humanSeat` rule set that seat the moment
  the decision was RAISED, which in hot seat is before the hand-over.
- `choose()` **refuses** while a hand-over is pending. The UI does not
  draw options then, but the authority does not trust that.
- Out-of-turn reactions need nothing special: a reaction window asks a
  different seat, so `handOverTo()` names it, and handing back to the
  acting player is just the next hand-over.

`setLocalSeat` (one human here) and `setHotseat` are exclusive: a hot-seat
table has no single local seat, and `mySeat()` in the shell returns null
for it.

## 3. The table: a curtain, not an overlay

`DebugApp.repaint()` asks `handOverTo()` first. When it names a seat, the
**whole table is replaced** by a curtain: "Pass the screen to **Bea**",
the seat's face, and one button, "I am Bea — show my cards". Nothing of
the board is rendered underneath — an opaque overlay over a rendered hand
is still the hand in the DOM, one inspector away. Keyboard shortcuts do
nothing there (they need `#decision`, which the curtain does not have),
so the previous player cannot reveal it by pressing Space out of habit.

While a human has the screen the hand strip, the seat rotation and the
"(you)" labels are drawn for **`screenSeat`** — the table becomes, for
that stretch, exactly the solo table that seat's player would see.

## 4. Saves: `SavedGame.hotseatSeats`

The transport's `snapshot()` records `hotseatSeats` when it is set
(optional field, `version` stays 1 — older saves simply lack it).
`isSavedGame` checks it is a string array. On load:

- `seatsFor(game, yourName)` (beside `botSeatsFor`) returns humans, bots
  and whether the table was hot seat. A save WITH `hotseatSeats` but
  without `botSeats` derives the bots as every other seat — no guess, so
  no "this will hand X to the AI" prompt.
- `loadSavedGame` rebuilds the table with the first hot-seat human as
  `you` and the rest as `local`, and calls `setHotseat` — a loaded hot-seat
  game comes back as a hot-seat game, with no seat handed to a bot.

## 5. Tests (`tests/ui/hotseat.test.ts`)

- setup: two local humans plus two bots build a table; `hotseatSeats`
  names exactly the humans; `botSeats` names exactly the bots; mixing
  `local` with `open` is refused (negative space).
- the hand-over: the deciding human's hand is NOT in `view()` until
  `revealHandOver()`, the previous human's hand is never in the next
  human's view, `choose()` is refused behind the curtain, and the pass
  clock does not run behind it but does after the reveal.
- a solo table (one `you`) never asks for a hand-over (negative control).
- save/load: a snapshot carries `hotseatSeats`; `seatsFor` restores both
  humans and hands only the bots to the AI; a save without the field
  behaves exactly as before.
