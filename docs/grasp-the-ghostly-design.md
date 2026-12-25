# Grasp the Ghostly

`actionTakeAshHeapEquipment` names the heap and card at announcement
(undirected, not offered without a target). `equipFromForeignAshHeap` moves
it through the ordinary equip pipeline with no cost and no requirements.

The entry keeps the heap's Methuselah as `owner`, so an early burn files the
card in their ash heap [LSJ 20060209]. `PermanentInPlay.pathos` holds the
counters and whose unlock phase burns them; it is separate from `counters`,
which the equipment may use itself. At zero the card is removed from the game.
