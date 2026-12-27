# Spec Delta

## ADDED Requirements

### Requirement: Samples name their seat and their moment
New self-play samples SHALL carry the index of the seat whose view they encode and
an observation index that increases through the game, so the samples of one seat
in one game can be put in the order they were seen. Neither SHALL be an input to
the network.

#### Scenario: Two quiet samples of one seat in one turn
- **WHEN** a game keeps two quiet samples of the same seat from the same turn
- **THEN** their observation indexes give the order in which they were seen

### Requirement: Samples carry the generator's estimate when there is one
When the generation has a generator, each kept sample SHALL carry the generator's
VP estimate of the encoded position, computed only for samples kept at the end of
the game, on heuristic tables too. Without a generator the field SHALL be absent.

#### Scenario: Estimate matches the model
- **WHEN** a sample carries an estimate
- **THEN** it equals the generator copy's forward pass on that sample's encoding

#### Scenario: No model in the tree
- **WHEN** self-play runs without a champion or generator
- **THEN** samples carry the seat and observation index but no estimate

### Requirement: Old shards stay readable
Shards written before this change SHALL load and train as before, with the final
result as their label; the encoding version SHALL NOT change.

#### Scenario: Generation 1 to 3 shards
- **WHEN** training reads generation 1, 2 or 3 shards
- **THEN** they load as before and are labelled with the final result only

### Requirement: A self-play run records its generator
A self-play run's settings SHALL record the generator's generation number and
content hash, so a trainer can name the model behind the estimates.

#### Scenario: Resume with another generator
- **WHEN** a self-play folder is resumed with settings naming a different generator
- **THEN** the run refuses, as it does for any other changed run setting

#### Scenario: Trainer names the generator
- **WHEN** a model is trained on a run with estimates
- **THEN** its training summary names that run's generator generation and hash
