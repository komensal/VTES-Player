# Ensconced [100648] — design

Action/Reaction. "[vis] [ACTION] +1 stealth action. Put this card on a
location and unlock this vampire. While this vampire is ready, their
controller can burn this card during an action directed at the attached
location to have the action fail, and the acting minion and this vampire
enter combat. [VIS] [REACTION] Only usable during an action directed at a
location. This vampire unlocks, the action fails, and the acting minion and
this vampire enter combat."

Built from the Consecration Rites machinery (docs/consecration-rites-design.md):

- Action half: `putInPlayOnTarget { target: "location", anyLocation: true,
  linkActor: true, unlockActor: true }`. `anyLocation` offers every
  Methuselah's location (the card says "a location", not "you control") and
  skips the control check at resolution (`onLocationAny`); the location still
  has to be in play at resolution (ANK 20210124 fizzle). The card sits at seat
  level tagged `onCard:<location>` and linked to the acting vampire.
- Burn ability (bespoke `ensconced` overlay in `cards.ts`): offered to the
  card's controller during an action directed at the attached location, only
  while the linked vampire is READY (in the ready region; a locked vampire is
  still ready), not during a block attempt or after a block (G00156). It burns
  the card, fails the action and queues a combat acting minion vs. linked
  vampire. The queued combat drains in the action's "blocked" step, so the
  action is still on the stack during combat (LSJ 20070217) and fails anyway
  (LSJ 20070214-2).
- Reaction half: new effect `failActionAndFight` — gate: action directed at a
  location (any controller), step A, no block attempt; effect: unlock the
  reactor, fail the action, queue the combat. A locked reactor can only play it
  when awake (`canReact`), which is the only case where "unlocks" does anything.

Judgement call (no ruling): the combat is queued even when the linked vampire
is locked (locked minions can fight); no card text asks for an unlocked one.
