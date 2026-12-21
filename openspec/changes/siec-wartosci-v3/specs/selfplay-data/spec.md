# Spec Delta

## ADDED Requirements

### Requirement: Samples name their perspective seat
New self-play samples SHALL carry the index of the seat whose view they encode,
so the samples of one seat in one game can be ordered by turn, and the generator
model's VP estimate of that position, computed from the same encoded view when
the sample is written. Shards without
that field SHALL remain readable and trainable; the encoding version SHALL NOT
change. The field SHALL reveal nothing the seat's own view does not.

#### Scenario: Old shards
- **WHEN** training reads generation 1, 2 or 3 shards (no seat field)
- **THEN** they load as before and are labelled with the final result only

#### Scenario: New shards
- **WHEN** generation 4 writes a shard
- **THEN** every sample carries its seat index and the generator's estimate, and samples of one seat in one game are ordered by turn
