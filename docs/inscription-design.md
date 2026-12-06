# Inscription (100989)

Printed: "[tha] Put this equipment on a ready vampire and put a card that
requires Blood Sorcery from your hand on it (face up, out of play; this acting
vampire pays the cost of that card). The vampire with this equipment can burn
this equipment to use the basic Blood Sorcery ability of that card. [THA] As
above, but the vampire can use the superior Blood Sorcery ability."
Rulings: ANK 20230822, LSJ 20031116, ANK 20230816-2 (receiving vampire need not
meet the card's requirements; the bearer must meet all but the [tha] one to
use it), ANK 20180627-1 (not "played normally"), PIB 20121014 (usable only when
the card could be played), G00094 (equip target rulings).

## §1 Entry
Ordinary equip action; `modes` basic/superior (tha) carry
`statics.inscriptionLevel`, so the version that entered play is on the entry.
The old `putInPlayEquipment` spec put it on no vampire — wrong.

## §2 The fill
`permanent.store`: face up, `fillOnEntry { from: "hand", count: 1, requires:
"tha", mandatory, paysCost }`. `paysCost` filters candidates to those the
acting vampire (`playedBy`, else the bearer) can afford, and `storeCard({payer})`
burns the card's printed blood/pool cost as it is put on.

## §3 The use
`playableFrom.inscription` -> `handler.storePlay.inscription`. The ordinary
store-play enumerator asks the stored card's own handler for options inside
`withInscriptionUse(level)` (compile.ts): modes of another level, or without
[tha], vanish; `tha` counts as held; every other requirement still applies.
Options carry `params.free = "1"`: no cost at play, at resolution, or on cancel
refund. The holder burns when the card is played, and the once-per-unlock record
is not written (not played normally). Offered only to the bearer.

## Not built
Whether a basic-only stored card with a superior-printed holder may use its
basic text ([THA] "the superior ability" is read as superior only).
