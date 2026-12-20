# Spec Delta

## ADDED Requirements

### Requirement: Unseen cards are represented by their printed traits
Training SHALL represent a card as a learned embedding plus a learned map of a
fixed trait vector derived from the card registry (kind, costs, capacity,
disciplines, clan, sect, votes, printed bonuses). A card absent from the
training data SHALL get a representation from its traits alone. The model file
format and the encoding SHALL stay unchanged.

#### Scenario: A card never seen in training
- **WHEN** a model is trained on data that never contains a card
- **THEN** that card's exported embedding is non-zero and depends on its traits
