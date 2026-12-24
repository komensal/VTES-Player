# Game of Malkav (100800)

New effect `secretPoolGame { othersMax, casterMax }` (spec.ts, compile.ts).
Resolution raises one `malkavPick` choice frame per live Methuselah: the
others in table order after the caster (1..5), the caster last (1..6). Each
answer is appended to `params.picks` and the next frame raised; after the
last pick the outcome is applied together (cards.ts `gameOfMalkav`): each
Methuselah gains the number chosen unless ANOTHER Methuselah chose exactly
one less, then burns it. Secrecy: `redactFor` masks the picks in the open
frame and the `choice:Game of Malkav:*:malkavPick:*` command log entries.
Card needs a ready Malkavian (clan icon). No rulings exist.
