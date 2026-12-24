# Field Training (100725) — design note

Print: "Unlock this vampire, choose a Discipline they have at superior, and put
this card on another ready non-titled vampire you control. The attached
vampire is considered Anarch and gets +1 level of the chosen Discipline. If
the attached vampire changes sect, burn this card. A vampire can have only
one Field Training." Rulings LSJ 20100811 (actual sect change; a temporary
override wins and the card burns), ANK 20180731-2 (actor needs a superior).

Built on `attachSelf` with `target: "ownMinion"`:
- `targetFilter.untitledOnly` / `notActor`: another, non-titled vampire.
- `chooseActorSuperior`: one option per (target, superior Discipline of the
  actor), param `discipline`; becomes the bearer's `disciplineBoost`.
- `bearerBecomesAnarch`: engine emits a plain (non-override) `MinionSectChanged`
  after the card lands. `burnUnlessBearerAnarch` then burns the card on any
  later sect change, including a winning temporary override (Writ of Acceptance).
- Resolution re-derives the target (`bearerReadyUntitledOther`): a bearer that
  went to torpor or gained a title since announcement means no attachment.
- Tests: tests/cards/library-verify-wave-482.test.ts.
