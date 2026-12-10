# Base strength versus additive strength

Status: IMPLEMENTED (v0.14.46, wave 234).

## Official rule

Torn Signpost says: "Only usable before range is determined. [pot] This
vampire gets a strength of 2 this combat. [POT] This vampire gets a strength
of 3 this combat."

Its rulings settle the composition directly:

- **PIB 20130303** — it sets base strength, and can therefore reduce Rock
  Cat's printed 3 strength to 2.
- **LSJ 20100813** — every "+X strength" effect adds to that set value.

## Engine model

`CombatFrame.strengthOverride` replaces only the minion's base strength:
`minion.strength`, including a dynamic base supplied by `strengthPerLife`.
It does not erase additive strength from attached cards, auras, conditional
or opposing-minion grants, or the combat frame's own additive buckets.

The previous read folded attachments and aura grants into the value being
replaced. That made Torn Signpost incorrectly erase a permanent +1 strength,
contrary to LSJ 20100813. The corrected formula is:

```
effective strength = (override ?? base) + every additive modifier
```

PIB 20130303 is covered by a Rock Cat positive/control pair. LSJ 20100813 is
covered with both an attached +1 (Depravity) and a combat-card +1 (Form of
the Wolf), so the test cannot pass by handling only one modifier bucket.
