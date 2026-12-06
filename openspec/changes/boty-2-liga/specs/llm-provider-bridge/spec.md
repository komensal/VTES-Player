# Spec Delta

## Purpose

Lets bots running on the owner's machine talk to a large language model,
either a local server or an OpenAI-compatible cloud provider, through one
local bridge. The API key stays on the server side, and the game never stalls
on the model.

## ADDED Requirements

### Requirement: The bridge exists only on the local dev server
The LLM bridge SHALL be available only when the game is served by the local
dev server. It SHALL accept requests only from a loopback client. A production
or static build SHALL contain no bridge, and LLM bot kinds there SHALL report
themselves unavailable.

#### Scenario: A request from another machine
- **WHEN** a request reaches the bridge from a non-loopback address
- **THEN** it is refused

#### Scenario: The static build
- **WHEN** the game runs from a static build
- **THEN** LLM bot kinds are shown as unavailable and are not selectable

### Requirement: Any OpenAI-compatible endpoint can be configured
The bridge SHALL accept a configured base URL, model name and API key for any
endpoint speaking the OpenAI chat-completions protocol. Local servers that
need no key SHALL also be accepted.

#### Scenario: A cloud provider
- **WHEN** the base URL, model and key of a cloud provider are configured
- **THEN** LLM bot requests are sent to that provider

#### Scenario: A local server without a key
- **WHEN** the base URL points at a local server and no key is configured
- **THEN** requests are sent without an authorization header

### Requirement: Each LLM role has its own model
The configuration SHALL name one default model and SHALL allow a separate
model for each LLM role: `strategist` (round planning) and `playbook` (deck
drafting). Every request SHALL name its role and use that role's model, or
the default model when the role has none.

#### Scenario: Different models per role
- **GIVEN** the playbook role is set to model P and the strategist role to model S
- **WHEN** a playbook is drafted and a strategist plans a round
- **THEN** the drafting request goes to P and the planning request goes to S

#### Scenario: A role without its own model
- **WHEN** the strategist role has no model of its own
- **THEN** planning requests use the default model

### Requirement: The API key never leaves the server side
The API key SHALL be read only by the dev server from a local environment
file excluded from version control. It MUST NOT be sent to the browser,
written to a save, written to a game log, or echoed in an error message.

#### Scenario: Inspecting what the browser receives
- **WHEN** the browser loads settings or receives any bridge response
- **THEN** no part of the key is present

#### Scenario: Version control
- **WHEN** the environment file holding the key exists in the project folder
- **THEN** it is ignored by git

### Requirement: Cloud use is opt-in
With no provider configured, the bridge SHALL make no request to any cloud
service. The documentation SHALL state that a cloud provider receives the
deciding bot's own view, including its hand, and nothing hidden from that
seat.

#### Scenario: A fresh checkout
- **WHEN** the game runs with no provider configured
- **THEN** no request leaves the machine for an LLM provider

### Requirement: Answers are structured and validated
Every bot request SHALL ask the model for a JSON answer matching a declared
schema. Requests for malformed or schema-violating answers SHALL be retried a
bounded number of times before the request is declared failed.

#### Scenario: A malformed answer
- **WHEN** the model returns text that is not valid JSON for the schema
- **THEN** the bridge retries up to the configured limit, then reports failure to the caller

### Requirement: The game never waits beyond a timeout
Every request SHALL have a timeout. A rate-limit response SHALL be retried
after the provider's indicated delay, within the timeout. On failure the
caller SHALL receive an error it can fall back from. The bridge MUST NOT
block the game indefinitely.

#### Scenario: A provider rate limit
- **WHEN** the provider answers with a rate-limit status and a retry delay inside the timeout
- **THEN** the request is retried after that delay

#### Scenario: A provider that does not answer
- **WHEN** no answer arrives before the timeout
- **THEN** the request fails, and the calling bot falls back

### Requirement: Connection test from the settings
The settings SHALL offer a connection test that reports whether the
configured endpoint answers and, for each LLM role, whether that role's model
is available, without revealing the key.

#### Scenario: A wrong model name
- **WHEN** the owner tests a configuration whose default model does not exist at the provider
- **THEN** the test reports that model as unavailable

#### Scenario: One role's model is unavailable
- **GIVEN** the playbook role's model does not exist at the provider and the strategist role's model does
- **WHEN** the owner runs the connection test
- **THEN** the test reports the playbook model as unavailable and the strategist model as available

### Requirement: Usage is visible
The bridge SHALL count requests, failures, retries and latency per bot kind,
LLM role and model, plus token counts when the provider reports them. Bot comparisons and puzzle
runs SHALL show these counts.

#### Scenario: A puzzle run with an LLM
- **WHEN** a puzzle run with an LLM bot completes
- **THEN** its report shows the number of requests, failures and the mean latency

### Requirement: Model probe command
A command SHALL compare candidate models for one LLM role at a time and name
a recommended model for that role; the owner confirms the choice. For the
strategist role it SHALL score the puzzle set: pass rate per category,
failure rate and mean latency. For the playbook role it SHALL draft playbooks
for reference precons: schema-valid rate, dropped card names, drafting time.

#### Scenario: Comparing two models for the strategist role
- **WHEN** the probe runs two models for the strategist role on the same puzzles
- **THEN** it prints one row per model with pass rates, failures and latency, and names the recommended model

#### Scenario: Comparing models for the playbook role
- **WHEN** the probe runs two models for the playbook role on the same reference precons
- **THEN** it prints one row per model with the schema-valid rate, dropped names and drafting time, and names the recommended model
