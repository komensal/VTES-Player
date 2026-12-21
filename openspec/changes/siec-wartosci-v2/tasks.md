# Tasks: value network v2

## 1. The planner never touches the live game (V0)
- [x] 1.1 `determinize` always clones; `simulateTurn` builds its world through one cloning function
- [x] 1.2 Test: a planner seat with a snapshot deck plans; the live state is byte-identical before and after
- [x] 1.3 `scripts/value/taint.ts`: list generation 2 games exposed to the defect; write `data/value/excluded-games.json`

## 2. The hot path (V1)
- [x] 2.1 Measure games/s before (generation-0 tables and planner tables), same seeds, one worker
- [x] 2.2 `viewFromMasked`; `viewFor` defined through it; loops compute `masked` once (`runGame`, `runGameAsync`, `playValueGame`, `simulateTurn`)
- [x] 2.3 `redactFor`: masked log prefix cache (copy on return); shared collator for canonical sorts
- [x] 2.4 `singleOptionPure` on `HeuristicAgent`, passed through by `SafeAgent` and `ExploringAgent`; loops skip the projection for it
- [x] 2.5 Parity test against the old functions on real games; identical command logs with and without the skip
- [x] 2.6 Measure after; record in `docs/value-network-design.md`

## 3. The replay buffer (V2)
- [x] 3.1 `replayWindow` / `--replay-window N` / `--no-replay`; earlier `gen-k/selfplay` folders with matching encoding and vocabulary
- [x] 3.2 Freeze the list in `state.json` (`trainData`); the report names it
- [x] 3.3 `train_value.py --exclude FILE`; the runner passes `data/value/excluded-games.json` when present
- [x] 3.4 Tests: default list, window, switched off, resume keeps the list, excluded games dropped

## 4. Engine fixes (V5)
- [x] 4.1 Replay each error class from its seed; classify (engine defect, or caused by V0)
- [x] 4.2 Duplicate option ids: Anarch Revolt, Marchesa Liliana (G6), Garibaldi-Meucci Museum, Eat the Rich, Revolutionary Council, Telepathic Vote Counting, Shroud of Decay, Vessel / Blood Doll
- [x] 4.3 Stale automatic unlock effect (`unlockDrain`), "no burnt vampire", "unknown minion", "is not a combatant"
- [x] 4.4 Each fix: card text and rulings checked, regression test with negative space

## 5. Card traits (V4)
- [x] 5.1 `src/ai/value/card-traits.ts` + `scripts/value/card-traits.mts`; tests (specials zero, deterministic, known cards)
- [x] 5.2 `train_value.py --traits`: `emb + T(traits)`, zero-initialised `emb` with its own L2, folded at export
- [x] 5.3 The runner writes the traits file and passes it; test: an unseen card gets a non-zero, trait-dependent embedding

## 6. Reacting opponents (V3)
- [x] 6.1 `src/ai/value/belief.ts`: deck-list worlds and the public-information belief; tests (only `masked` read; copies respected; seeded)
- [x] 6.2 `OpponentModel` reactive mode (reaction and combat windows); passive mode unchanged
- [x] 6.3 Worlds shared by candidates; successive halving (K1 = 2, K2 = 6, M = 3, budget 2,000); self-play settings
- [x] 6.4 `planner:<model>,opponents=passive|reactive` in the bench policies
- [x] 6.5 D12 tests: hidden-card swap with open deck lists off and on; positive control (bounce played in a world); world seed independent of the candidate
- [x] 6.6 Measure plan time per turn

## 7. Verification
- [x] 7.1 Version bump; `npm run typecheck`, `npm test` green
- [x] 7.2 When generation 2 self-play is complete: train on gen-1 + gen-2 (excluded games left out) with traits; parity Python against TypeScript ≤ 1e-4
- [x] 7.3 Bench, promotion set, 100 deals: new planner + new model against the champion with the old planner; new planner against old planner on the same model, open deck lists off and on
- [x] 7.4 Record plan time, validation RMSE, VP and blunders in `docs/value-network-design.md`; summary for the owner. (Owner, 2026-12-21: start generation 3 when the work is done.)
