# Curmudgeon (100482) — design note

Card: "During your prey's unlock phase, you may choose a minion controlled by
your prey. If that minion is blocked this turn, you may lock this card to move
1 blood from the blood bank to this vampire." No rulings in the snapshot.

- Unlock phase of the card controller's prey: optional choice frame
  (`curmudgeonPick`) listing the prey's minions; the answer is written on the
  entry (`chosenMinion`, event `ChosenMinionSet`), and any earlier pick is
  cleared first (the pick lasts one turn).
- New handler hook `onBlockSucceeded(entry, owner, {actionId, blocker, acting,
  actingSeat})`, fired right after `BlockSucceeded`. If `acting` is the chosen
  minion, the controller gets an optional `curmudgeonLock` choice. The frame is
  pushed under the combat the block starts, so it is put after that combat.
- "Blocked" = that minion's action was blocked (a block that succeeds).
- The old `blockedSinceUnlock` minion flag (retrospective, no minion chosen) is
  removed; it had no other reader.
