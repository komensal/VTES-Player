# Stored cards: owner's ash heap, Erciyes removal, slave table (v0.13.85)

- `CardStored` records the pile's seat as the card's `owner`; when a holder
  leaves play each stored card goes to ITS owner's ash heap (LSJ 20021128,
  p. 16), falling back to the holder's owner when none is recorded.
- `storePlay.removeWhenBurned` (from spec `removeFromGameWhenBurned`, The
  Erciyes Fragments): a card on it that is burned — holder leaves play,
  `burnStoredCard`, or played from it and filed — is removed from the game.
  `afterPlayedCardFiled` removes only a card actually in the ash heap.
- `slaves.ts` lists every Gargoyle printing "Tremere [antitribu] slave";
  `tests/cards/library-verify-wave-186.test.ts` derives the table from
  `data/vtes-raw.json` so it cannot drift.
