# Claiming the Body (100352) — design

Printed: "Requires a ready unlocked Blood Brother of the same circle as another
one who has just been blocked, before block resolution. [san] Lock the
blocking minion and end the action. [SAN] As above, and unlock the acting
Blood Brother." Blood cost 1.

- Played by a ready, unlocked Blood Brother OTHER than the acting minion
  (p. 12 exception for modifiers played by other minions):
  `requiresClan: ["Blood Brother"]` + usable `byOtherUnlockedVampire`.
- New usable rule `sameCircleAsActor` (spec.ts; checked per candidate in
  compile.ts next to the byOther gate): the acting minion must be a Blood
  Brother vampire and `vampireCircle` equal to the player's. A vampire with
  no printed circle is a circle of one (G00003, LSJ 20020609).
- Effects: `endAction { lockBlocker }` ([san]); `+ unlockActor` ([SAN]).
  The existing endAction gate needs an open block attempt, which is
  "before block resolution" (G00166, RTR 20180719, ANK 20200207).
- The old +1 stealth was not printed and is removed.
