# Clockwerx (100363)

"[san] Only usable before range is determined. Move an equipment from a ready
Blood Brother of the same circle to this Blood Brother in combat.
[SAN] As above, but usable any time during combat." Ruling G00003 [LSJ 20020609]:
a vampire with no circle is in his own unique circle.

The old handler was a plain `[san] maneuver` stub. Rebuilt with one effect,
`moveCircleEquipment` (spec.ts):

- **One option per equipment card** on any OTHER ready Blood Brother of the same
  circle (any Methuselah), the choice riding in the option id
  (`play:Clockwerx:<mode>:<combatant>:<equipmentId>:<cardId>`). With none the
  mode is not offered. The search is one helper, `circleEquipmentCandidates`
  (compile.ts), used by both the single-window path and the multi-window
  (`anyCombatWindow`) path — the second path had its own params-less option and
  would otherwise have offered [SAN] with nothing chosen.
- [san] window comes from the effect (`combat.beforeRange`); [SAN] is
  `anyCombatWindow`. The combatant must be a Blood Brother (card clan requirement,
  and the helper's own guard) that can carry equipment.
- Resolution re-derives the holder and moves via `EquipmentMoved` (keeps counters
  and lock state, the card never leaves play). Gone or no-longer-ready source: nothing moves.
- Not modelled: the printed text does not say the equipment's requirements must
  be met by the new bearer, so none are checked (as for other moves).

Tests: tests/cards/library-verify-wave-401.test.ts.
