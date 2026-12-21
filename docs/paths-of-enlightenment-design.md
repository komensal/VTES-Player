# Paths of Enlightenment — Basic Rules & Printed Library Path Icons

Status: **Implemented (v0.15.35).**
Supersedes the early assumption in `docs/path-cards-design.md` §2 that no rulebook section governs Paths or lets vampires join one during play.

---

## 1. Official rules and owner decisions

### VEKN online rulebook — §6 Vampire Sects → Sabbat → Paths of Enlightenment
Source: `docs/rules-reference/vekn/rulebook-online-2026-12-20.html` (lines 1420–1428; text extract lines 1033–1044), incorporating Black Chantry's *"New Sabbat rules, terms and errata"* (2025-06-12):

1. **Four Paths (Sabbat only):** Only Sabbat vampires can follow one of the four Paths of Enlightenment ("Path" for short):
   - Path of Caine (`"Caine"`)
   - Path of Cathari (`"Cathari"`)
   - Path of Death and the Soul (`"Death and the Soul"`)
   - Path of Power and the Inner Voice (`"Power and the Inner Voice"`)
2. **At most one Path:** A vampire can only follow one Path. If a vampire follows a new Path, they no longer follow their old Path but follow the new Path instead.
3. **Sabbat-only benefits:** *"A vampire must be Sabbat to receive the benefits of the above Paths. If a Sabbat vampire following a Sabbat Path changes their sect, they lose the benefit of the Path until they change their sect back to Sabbat."*
4. **Printed and joined Paths:** *"Some vampires have a Path already printed on them. During your influence phase, each of your Sabbat vampires not following a Path can burn 1 blood to follow a Sabbat Path from the above list."*
5. **Clan unchanged:** *"Following a Path does not change a vampire's clan, nor does it prevent that vampire from meeting the requirements for their clan's cards."*

### Owner decision (2026-12-20) — Printed Path icons on library cards
37 V5 Sabbat library cards carry a top-level `path` symbol on the attribute bar (32 Minion cards, 5 Master cards). Owner decision on record:

- A printed Path icon on a library card is a **play requirement**, enforced like a printed clan icon (rulebook "Requirements for Playing Cards", p. 7/8/10):
  - **Minion card** (Action, Action Modifier, Reaction, Combat, Ally, Retainer, Equipment): the **playing vampire** must follow that Path (including the non-acting vampire on `byOtherUnlockedVampire` modifiers such as *Gifts From Hereafter* and *Hedonism*, and the recruiting/employing vampire on Path-icon Allies/Retainers). Once an Ally or Retainer is in play, its own actions and abilities are not `playCard` plays and operate normally.
  - **Master card**: the playing Methuselah must control a **ready** vampire following that Path (`controllerMeetsRequirements`). Once the Master is in play, its in-play abilities do not re-check the play-time icon requirement (only abilities whose own text filters on a Path do so).
- The requirement is satisfied by the vampire's **current** Path — whether printed on the crypt card or joined during the game — and only while the vampire is Sabbat (per the Sabbat-only benefit rule above).

---

## 2. Influence-phase joining (`followPath` / `inf:path:<minion>:<path>`)

### Eligibility
*"During your influence phase, each of your Sabbat vampires not following a Path can burn 1 blood to follow a Sabbat Path from the above list."*

- **Controlled region (ready and torpor):** Under the rulebook (Play Area, Control, Torpor, Glossary "Torpor Region"; cf. `LSJ 20091203`, `LSJ 20031209`), `"your vampires"` refers to controlled vampires in play — both ready vampires and vampires in torpor (`seat.minions` with `m.kind === "vampire"`). Torpor restricts only actions other than leave-torpor, blocking, playing reactions, and casting votes/ballots, and the rule says `"each of your Sabbat vampires"` (unlike `"each ready bishop"` four lines earlier). Uncontrolled vampires (`seat.uncontrolled`) and contested vampires are not controlled and hold counters rather than blood, so they are excluded.
- **Conditions:** `m.kind === "vampire" && m.sect === "sabbat" && !m.path && m.blood >= 1`.
- **Cost:** **0 transfers** and **1 blood**. Offered even when `transfersLeft === 0`.
- **Events:** Emits `BloodBurned` (`amount: 1`, so withdrawal checks and fuzz blood conservation account for it automatically) followed by `VampireJoinedPath` (`seat`, `minion`, `path`), which sets `minion.path = ev.path` without touching `minion.clan`. Once `minion.path` is set, `!m.path` becomes false, so the vampire cannot join a second Path.

---

## 3. Single derived Sabbat-gated Path reader (`vampirePath`)

`MinionState.path` stores the vampire's printed or joined Path so it is remembered across temporary sect changes (*Fall of the Sabbat*, sect-override cards, or round-trip sect changes). Every gameplay reader funnels through one helper in `src/engine/state.ts`:

```ts
export function vampirePath(
  m: Pick<MinionState, "kind" | "sect" | "path"> | null | undefined,
): string | null {
  return m && m.kind === "vampire" && m.sect === "sabbat" && m.path ? m.path : null;
}
```

All Path reads in the engine and card compiler go through `vampirePath`:
- `meetsRequirements` (`CardSpec.requiresPath`, covering all 32 Path-icon minion cards and `modesPlayableBy`)
- `controllerMeetsRequirements` (`CardSpec.requiresControlledPath`, covering *Privileged Position* and all 5 Path-icon Master cards)
- `attachTargets` (`attach.path`, *Terrifying Visage*)
- `huntingGround` (`huntingGround.path`, *Burial Site Hunting Ground*)
- `pathBleedCounters` & `pathUnlockForCounters` (*Forward Momentum*, plus `ActionFrame.actingPath` snapshots in `engine.ts`)
- `vampireVotes` (`exceptPath`, *Absolute Tyranny*)
- UI table badge (`minionTile` in `src/ui/render.ts`)

When a Sabbat vampire on a Path changes sect (e.g., under *Fall of the Sabbat* or via `MinionSectChanged`), `vampirePath(m)` immediately returns `null`: they lose all Path benefits and cannot satisfy Path requirements. When they return to Sabbat, `m.path` is still intact, so `vampirePath(m)` restores their Path immediately without burning blood again.

---

## 4. Library Path-icon wiring (mirroring printed clan icons)

In `src/cards/effects/cards.ts`:
- `minionPathRequirements` + `withPrintedPath(spec)` (applied in `buildHandlerRegistry` and `specByName`, beside `withPrintedClan`) populates `spec.requiresPath` and `spec.requiresVampire = true` on all 32 non-Master library cards carrying a printed `path`. `compileSpec` exposes `handler.requiresPaths = () => spec.requiresPath ?? []`, and `backfillCentralQueries` defaults missing handlers to `() => []`.
- `masterPathRequirements` (applied in `buildHandlerRegistry`, beside `masterClanRequirements`) wraps the 5 Master cards carrying a printed `path` (`Burial Site Hunting Ground`, `Cursed Abattoir`, `Forward Momentum`, `Privileged Position`, `Terrifying Visage`) to expose `requiresPaths: () => [path]` and filter `option.kind !== "playCard"` whenever `controllerMeetsRequirements(ctx.state, ctx.seat, { requiresControlledPath: { path, count: 1 } })` is false.

---

## 5. AI & UI coverage

- `followPath` options carry `unlocksCards`: how many cards currently in the seat's hand (minion cards via `playableFromHand` plus Path-icon Master cards if no ready controlled vampire already follows that Path) would newly become playable if the vampire joins that Path.
- `HeuristicAgent` avoids burning blood for an irrelevant Path (`w.pass - 0.1`), and scores `w.pass + 1 + unlocks` (below transfers/graduation, above passing) when the Path unlocks cards in hand or matches an existing Sabbat Path vampire on board (avoiding dropping a ready vampire to 0 blood when `unlocks <= 0`).
- `ML_FEATURE_SIZE` (96) is left unchanged so saved MLP weights remain compatible (`encodeMlOption` ignores unlisted option kinds safely).
- `src/ui/render.ts` badges active Paths on minion tiles and attaches `followPath` options to the vampire's card; `src/ui/narrate.ts` narrates `VampireJoinedPath`; `src/ui/rules.ts` reflects the live Path rules.
