# Antigravity trial on TWDA archetype decks (2026-12-31)

Paste the section **"Instructions for the agent"** into Antigravity. Purpose: real games on proven tournament decks,
to find **engine/rules bugs** on cards the verification loop has not finished yet, and to give the bots a strong
player's decisions to compare with (`scripts/value/llm-exam.mts`). Ten games are far too few to measure strength
(±0.4 VP); nobody should read the score as a verdict on the bots.

## The tables (`config/trial-tables-archetypes.json`)

| Table | Wall | Masters / builder | Stealth bleed | Rush / combat | Votes |
|---|---|---|---|---|---|
| 1 | Gangrel Death Star (33 wins) | Girls (21) | The Return of the Queen (14) | Anson Gun with Brujah (11) | legacy of pander (5) |
| 2 | Goratrix High Tower (21) | Nephandus (10) | Weenie DEM (10) | Organized Bleed Resistance (10, combat wall) | Dmitra Calls the Shots (3) |

Each table is played five times; the agent sits in every seat once, so it plays every deck. The other four seats are
the live "learned" bot (value search with `models/value/search.json`, tree of 48). Before the agent's first game the
runner plays the same ten deals with Balanced in all five seats (the reference); that takes a while and needs nothing
from the agent.

## Before you paste: start the runner yourself

In your own PowerShell window (not in Antigravity), and leave that window open:

```powershell
cd C:\Users\piotr\VTES-Player
```

```powershell
npx tsx scripts/agent-trial.mts run --models antigravity --tables 2 --seed 31 --dir trials-antigravity-archetypes --table-pool config/trial-tables-archetypes.json --opponents "value-search:models/value/search.json,replies=model,tree=48"
```

It first plays the ten reference games on its own. If it stops, run the same command again: it resumes.

**Model and conversations (so the results compare with the earlier trial, 2026-12-25..27):**
- In Antigravity pick the model by hand in the model selector of the conversation:
  - **table 1** (games 1-5, done 2026-12-31): Neon medium (games 1-2), Helium xhigh (games 3-5): 5 wins of 5;
  - **table 2** (games 6-10): **Gemini Helium, effort medium** — xhigh won every game, so a cheaper player is
    enough to beat the bots and to find bugs. Note the model per game: results are compared per model.
  Check what actually ran in `~/.gemini/antigravity/brain/*/.system_generated/logs/transcript.jsonl`.
  Do not rely on a subagent's `model:` field: a subagent set to Carbon once ran on Helium.
- **One game per conversation.** Paste the instructions into a NEW conversation for every game; the runner keeps the
  game and the agent keeps its notes in the file, so nothing is lost. One long conversation re-reads its whole history
  at every decision and burns the quota about three times faster.

## Instructions for the agent

You are playing Vampire: The Eternal Struggle against four bots, in a project whose engine is still being verified.
You have two jobs: play every game to WIN, and report anything the engine does that the cards or the rules do not
allow. The game runner is already running in another window; never start or stop it.

1. Play:

   ```powershell
   npx tsx scripts/agent-trial.mts next
   ```

   shows the decision waiting for you (it waits until there is one). `agent-io/rules.md` holds the rules digest and
   the fixed part of every prompt: read it once at the start.

   ```powershell
   npx tsx scripts/agent-trial.mts answer 3
   ```

   answers with option number 3 and shows the next decision. Repeat until `agent-io/finished.txt` appears.

2. Play like a strong tournament player with that deck: know what the deck wants to do (the deck name says its
   style), manage pool, count your predator's bleed, block when it matters, do not waste cards. You see only what
   your seat may see; never open other files to look at hidden cards.

3. **Report bugs as you go**, in `reports/antigravity-archetypes/notes.md` (create the folder), one entry per issue:
   - the game (table and seat) and the decision number shown by `next`;
   - the card(s) and their printed text (`npm run rules:lookup -- "card name"` prints the text and the rulings);
   - what the engine offered or did, and what the card/rules say should happen.
   Typical things to look for: an option that should be there and is not (a card you cannot play though you
   meet its requirements), an option that should not be there, wrong blood/pool amounts, a step skipped.
   If you are not sure it is a bug, write it anyway and say you are not sure.

4. After each game, add 3-5 lines to the same file: who won, which bot decisions looked bad and why.

5. **Play ONE game, then stop.** When the game you are playing ends (`next` shows the next game starting, or
   `agent-io/finished.txt` appears) and its summary is written, stop and say so; do not answer the next game's
   decisions. The owner opens a new conversation for it.

6. Keep each bug entry to 2-4 lines (decision, card, what happened, what should happen).

7. Do NOT edit any code, config or test, do not commit, do not run other npm scripts. Only `next`, `answer`
   and `rules:lookup`.

## What the reports of table 1 found (checked 2026-12-31)

Each entry in `reports/antigravity-archetypes/notes.md` was checked against the rulebook and the rulings. Fixed,
with tests in `tests/cards/antigravity-trial-fixes.test.ts` (each fails on the old code):

- the discard phase ended when its default action was spent, skipping Powerbase: Los Angeles' lock, Fiendish
  Tongue's unlock and Dreams of the Sphinx;
- four hand-written cards (Organized Resistance, Blade Clot, Lay Low, The Platinum Protocol) answered no Anarch
  requirement, so Powerbase: Los Angeles' discard rider skipped them;
- Ashur Tablets put a card in hand without the discard down of p. 7 (a hand stuck at 8);
- a vampire that called a referendum in its own turn could call none in another Methuselah's turn (Enkil Cog);
- the caller of a card-called referendum could also burn a political card from hand (p. 28: 1 vote at most);
- Parity Shift's term preview read the wrong key, so the bot saw no loser;
- the action that ousted the last rival still opened the after-resolution window;
- Delaying Tactics' discard down was asked under Telepathic Vote Counting's name;
- the LLM player was not told the texts of a search's candidates (Fortschritt Library).

Not bugs (the engine follows the card or the rulebook): Thing (Ángel Guerrero is Tzimisce), Villein at 0 blood,
Deep Ecology without being the target, Enkil Cog on a locked vampire, Instantaneous Transformation on an unlocked
one, Taste of Vitae at full capacity, the block re-offered after a failed attempt, Lutz hunting after his rescue,
Blood Weakens' timing and its end on an oust, Fortschritt Library's discard to 6, the political-card vote, Zillah's
Valley's cost, Mr. Winthrop.

Done afterwards (`docs/referendum-in-action-design.md`): a political action's referendum is now INSIDE the
action's resolution, its card in limbo until the tally [LSJ 20100112] [LSJ 20070927]; the after-resolution window
opens after the referendum. Still open: Neonate Breach's vote preview counts a floor, not the board.

## Table 2 reports (checked 2027-01-01)

- *Creeping Sabotage not offered to Goratrix* — not a bug: the card carries the Nosferatu clan icon (KRCG `clans: ["Nosferatu"]`), Goratrix is Tremere.
- *Cassandra Langely played Deny at [DEM]* — not a bug: basic [dem] plus one Dementation card is superior (the master's "+1 level"). The prompt showed the printed levels, so the model misread it; `ollamaPrompt` now shows the levels a minion plays at (`disciplinesOf`).
- Decision exam of the live bot on table 1 (1003 decisions, replayed on the trial's own engine 6a4fc88): 42.1% agreement; politics 27.1%, discard 26.9%. The largest group (88): the bot burns a political card from hand for a vote where the model votes with its vampires — the policy priced a hand-card or Edge vote as free. Switch `votecost` (bench spec) prices them; bench pending.
- *Confusion at [DEM] gave no stealth* (table 2 game 1) — not a bug: with no intercept on the table the superior mode is not offered ("stealth only when needed", p. 26); its bleed is the same as basic. Replayed: the bot's Confusion was the basic mode.
- *`turn.master` skipped* (table 2 games 1 and 2) — not a bug: the seat played an out-of-turn master the turn before (Direct Intervention, Sudden Reversal), which costs its next master phase action (p. 8). Replayed from the stored answers (tmp-dbg replay, VP match).
- *Dementation not reflected in `capacity`* — prompt only; `ollamaPrompt` now shows `capacityOf` (and the effective Discipline levels).
- *Discard down after the final oust* (table 2 game 3, The Bitter and Sweet Story leaving play with its ousted controller) — REAL, fixed: `reconcileHandSizeDown` asks nothing once one Methuselah stands. Test in library-verify-wave-532 (fails on the old code).
- *Fame offered while Lab 2's Fame is in play* — not a bug: bringing a second unique card of the same name into play contests it (rulebook p. 17, Contested Cards); the engine offers the contest.
- *Superior Mettle offered before range* (table 2 game 5) — REAL, fixed: immediate damage prevention (group G00154, "cannot be used if there is no damage to prevent" [LSJ 20001114]) is played in damage resolution; both modes now `preventAll`. Test in wave-542 (fails on the old code).
- *Liquidation preview +7 pool* — REAL (preview only), fixed: the summary reads `pool`, not the cards burned.
- *Dmitra Ilyanova's political action missing* — REAL, and eight more vampires with the same gap: logged OPEN in docs/partial-support.md as one wave.
- Not bugs: an event uses the discard phase action (p. 36); Wider View at 1 pool (its cost would oust); Magic of the Smith found no equipment (the deck's only one was in the ash heap).
- *Anarchist Uprising passed 7–4 but burned nothing* (table 2 game 5) — not a bug: replayed on the trial's engine, Lab 3 cast 7 against — three ready barons (Ángel Guerrero, Branimira, Adrino Manauara; locked vampires are ready, 2 votes each, p. 28) and the Edge. 7–7 is a tie, and a tie fails.
- Trial finished: 10/10 games, 8 wins, mean 3.60 VP (+2.90 ±0.85 vs Balanced), Helium medium on table 2.
