# Damage to a retainer in combat (prevention window)

Status: design + implementation (2026-12-19), batch v0.15.15.

## Why

Martyr's Resilience (101175) prints "Prevent 1 damage to a minion **or
retainer** in combat." Target Retainer (101941) used to burn retainer life
directly in `resolveStrikes`, with no damage-resolution window, so no
prevention card could answer damage dealt to a retainer.

## Shape

`PendingDamage` gains an optional `retainer?: CardInstanceId`; `minion` keeps
the bearer id so the combat side, its controller and the impulse cycle are
unchanged. A Target Retainer strike now queues a pending packet with
`retainer` set instead of burning life immediately.

- `drainAutoPrevented` skips automatic prevention for retainer packets
  (Flesh of Marble and the other shields protect the bearer; the retainer is
  not the vampire). Unpreventable retainer damage is applied immediately.
- `combat.damageResolution` opens its ordinary impulse cycle. Prevention
  credits and in-play abilities (which belong to the bearer) are not offered;
  cards in hand are filtered by `PlayContext.pendingDamage.retainer` so only
  a mode that opts in with `preventForOther.allowRetainer` is offered.
- `outsidePreventOptions` enumerates a retainer victim as the option param
  `retainer=<cardId>` when `allowRetainer` is set; `preventDamageFor` accepts
  that token and trims/removes the retainer packet.
- `resolveCombatDamage` applies the remaining retainer packet through
  `burnRetainerLife`; `DamagePrevented` carries the optional `retainer` id
  (and does not feed the bearer's `notePrevention`).
- `afterStrikeDamage` and the would-go-to-torpor window do not open for a
  retainer packet.

Martyr's Resilience's two modes set `allowRetainer: true`; Touch of Valeren's
"that minion" mode does not, so it stays minion-only.
