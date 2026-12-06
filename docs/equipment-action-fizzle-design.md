# Equipment-provided actions fizzle when detached

Ruling RTR 19960221 (group "Action provided to equipped minion"): the action
an equipment card gives its bearer fizzles (resolves successfully for no
effect) if the equipment is not attached to the acting minion when the
action resolves unblocked.

`announceEntryAction` stamps `ActionFrame.equipmentSource` with the entry's
card id when the entry is attached to the acting minion. At resolution, the
rush branch (combat entry) and the granted-effect branch re-check that the
actor still carries it; if not, nothing happens. Seat-level permanents
(locations) set no source and are unaffected. Test: wave-134 (Talbot's
Chainsaw).
