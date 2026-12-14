# Spec Delta

## Purpose

Lets bots running on the owner's machine talk to a large language model,
either a local server or an OpenAI-compatible cloud provider, through one
local bridge. The API key stays on the server side, and the game never stalls
on the model.

## ADDED Requirements

### Requirement: The bridge exists only on the local dev server
The LLM bridge SHALL be available only when the game is served by the local
dev server. A production or static build SHALL contain no bridge, and LLM bot
kinds there SHALL report themselves unavailable.

#### Scenario: The static build
- **WHEN** the game runs from a static build
- **THEN** LLM bot kinds are shown as unavailable and are not selectable

### Requirement: Bridge endpoints accept only the local game page
Every bridge endpoint SHALL refuse a request unless all of these hold: it
comes from a loopback address; its Origin is a localhost page whose host
matches the request's Host; it uses the endpoint's method; its body is JSON
and within a size limit. This SHALL hold even though the dev server listens
on every network interface.

#### Scenario: A request from another machine
- **WHEN** a request reaches the bridge from a non-loopback address
- **THEN** it is refused

#### Scenario: A web page on another site
- **WHEN** a browser page from another origin posts to the bridge
- **THEN** it is refused

#### Scenario: An oversized body
- **WHEN** a request body exceeds the size limit
- **THEN** it is refused before it is forwarded

### Requirement: Any OpenAI-compatible endpoint can be configured
The bridge SHALL accept a configured base URL, model name and API key for any
endpoint speaking the OpenAI chat-completions protocol. Local servers that
need no key SHALL also be accepted. The base URL SHALL use http or https.

#### Scenario: A cloud provider
- **WHEN** the base URL, model and key of a cloud provider are configured
- **THEN** LLM bot requests are sent to that provider

#### Scenario: A local server without a key
- **WHEN** the base URL points at a local server and no key is configured
- **THEN** requests are sent without an authorization header

### Requirement: Several engines can be configured
The configuration SHALL allow a list of named engines beside the default
model. Each SHALL have its own base URL, model, optional key and optional
mark "paid". An engine's key SHALL be sent only to that engine's base URL.
The browser SHALL receive the names, the models and the paid marks, never a
key or an address holding one.

#### Scenario: Two providers
- **GIVEN** one engine at provider A and another at provider B, each with its own key
- **WHEN** a seat changes from the first engine to the second
- **THEN** the next request goes to B with B's key, and A's key is not in it

#### Scenario: One engine is set up wrongly
- **WHEN** one engine in the list lacks its model name
- **THEN** that engine is left out with a problem message that names it, and the others work

### Requirement: Claude can be an engine through the owner's own login
The owner SHALL be able to switch on Claude engines (Sonnet, Haiku) that ask
the Claude Code program installed and signed in on the owner's machine. They
SHALL be off by default and SHALL be unavailable in a game with players on
other machines. The program SHALL NOT read, store or ask for the login. Claude
Code SHALL run without tools, outside the project folder, and receive only
what any other engine would be sent.

#### Scenario: Switched on
- **GIVEN** Claude Code is installed and signed in, and the owner has switched Claude engines on
- **WHEN** a bot with such an engine has to decide
- **THEN** Claude Code is asked, and the answer is checked like any other engine's

#### Scenario: Not signed in, or the plan's limit is used up
- **WHEN** Claude Code refuses because nobody is signed in or the limit is used up
- **THEN** the engine offer appears at once and says which of the two it is

#### Scenario: Players on other machines
- **WHEN** the owner hosts a game for players on other machines
- **THEN** Claude engines that use the owner's login are not in the list

### Requirement: Requests leave the temperature to the provider
Requests SHALL NOT fix the temperature at 0, on the first try or on a repeat:
at 0 a reasoning model can repeat the same endless reasoning every time. The
client SHALL leave the temperature to the provider's default and SHALL NOT
lower the reasoning effort because of a failure.

#### Scenario: A first request
- **WHEN** a bot asks a model for a choice
- **THEN** the request holds no temperature of 0 and no lowered reasoning effort

### Requirement: Each LLM role has its own model
The configuration SHALL name one default model and SHALL allow a separate
model for each LLM role: `strategist` (round planning and consultations),
`tactician` (the single decisions of a seat whose tactician is a model) and
`playbook` (deck drafting and reviews). Every request SHALL name its role and
use the engine chosen for its seat in the game, else that role's model, else
the default model.

#### Scenario: Different models per role
- **GIVEN** the playbook role is set to model P and the strategist role to model S
- **WHEN** a playbook is drafted and a strategist plans a round
- **THEN** the drafting request goes to P and the planning request goes to S

#### Scenario: A role without its own model
- **WHEN** the strategist role has no model of its own
- **THEN** planning requests use the default model

### Requirement: Backup models take over when a model fails
The configuration SHALL allow an ordered list of backup models at the same
provider. When a role's model still fails after its retries, the bridge SHALL
ask the next model in the list, within the same overall request timeout. A
model that has just failed SHALL be skipped for a cooldown period. A rejected
API key SHALL NOT trigger a backup. Every answer SHALL name the model that
gave it.

#### Scenario: The main model is overloaded
- **GIVEN** the strategist model keeps refusing requests and one backup is configured
- **WHEN** the strategist plans a round
- **THEN** the backup model answers, and the game log names it

#### Scenario: Every model fails
- **WHEN** the main model and all backups fail or the timeout is reached
- **THEN** the request fails, and the calling bot falls back

#### Scenario: A rejected key
- **WHEN** the provider rejects the API key
- **THEN** no backup model is asked, and the error says that the key was rejected

### Requirement: Measurements use one model
A model trial, probe or puzzle run SHALL use only the model under test, with
backup models switched off.

#### Scenario: A failure during a trial
- **GIVEN** backup models are configured
- **WHEN** the model under test fails during a trial
- **THEN** no backup answers for it, and the failure is counted against that model

### Requirement: The API key never leaves the server side
The API key SHALL be read only on the server side from a local environment
file excluded from version control. It MUST NOT be sent to the browser,
written to a save, written to a game log, or echoed in an error message. The
bridge SHALL NOT follow redirects, so the key is never sent to a host other
than the configured one.

#### Scenario: Inspecting what the browser receives
- **WHEN** the browser loads settings or receives any bridge response
- **THEN** no part of the key is present

#### Scenario: Version control
- **WHEN** the environment file holding the key exists in the project folder
- **THEN** it is ignored by git

#### Scenario: A redirect from the provider
- **WHEN** the provider answers a request with a redirect to another host
- **THEN** the request fails, and no request carrying the key goes to that host

### Requirement: The configuration is read the same way everywhere
The dev server and the command-line tools SHALL read the same local
environment file, so a configuration that works in one works in the other.

#### Scenario: The probe and the game agree
- **WHEN** the owner configures a provider and runs the model probe from the terminal
- **THEN** the probe uses the same base URL, models and key as the game

### Requirement: Cloud use is opt-in
With no provider configured, the bridge SHALL make no request to any cloud
service. The documentation SHALL state that a cloud provider receives the
deciding bot's own view, including its hand, the deck lists when the
open-decklists rule is on, and nothing hidden from that seat.

#### Scenario: A fresh checkout
- **WHEN** the game runs with no provider configured
- **THEN** no request leaves the machine for an LLM provider

### Requirement: Answers are structured and validated
Every bot request SHALL ask the model for a JSON answer matching a declared
schema. Requests for malformed or schema-violating answers SHALL be retried a
bounded number of times before the request is declared failed. An answer
larger than a configured size SHALL be rejected.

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

### Requirement: A cut-off answer is asked again
When an answer is cut off at the token limit, or one try lasts longer than a
configured time, the client SHALL ask the same question again a bounded
number of times, inside the request's overall deadline. When the owner has
listed the companies behind a routing provider, the repeats after the first
SHALL start from the next company on the list. The number of cut-off answers
SHALL appear in the usage counts and in the trial report.

The owner MAY name a local folder where cut-off answers are kept. A kept
answer MUST NOT hold the API key, and with no folder named nothing is kept.

#### Scenario: A model reasons until its token limit
- **WHEN** an answer ends at the token limit without a choice
- **THEN** the same question is sent again at the same reasoning effort, and one cut-off answer is counted

#### Scenario: A try that hangs
- **GIVEN** one try may last 180 seconds and the request 600 seconds
- **WHEN** the first try brings no answer in 180 seconds
- **THEN** it is stopped and the question is asked again

#### Scenario: Every try is cut off
- **WHEN** the last allowed repeat is cut off as well
- **THEN** the request fails, and the calling bot falls back or the trial game is set aside

#### Scenario: Keeping cut-off answers
- **GIVEN** a folder for cut-off answers is configured
- **WHEN** an answer is cut off
- **THEN** what had arrived is written there with the question, and the key is not in the file

### Requirement: Request pacing respects provider limits
The bridge SHALL pace requests per model and MAY also cap them per provider
account, so that a provider limiting a whole key is respected as well as one
limiting each model.

#### Scenario: An account-wide limit
- **GIVEN** an account-wide cap of 30 requests per minute and two role models
- **WHEN** both roles send requests in the same minute
- **THEN** their total stays within 30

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
LLM role and model, plus token counts when the provider reports them. Bot
comparisons and puzzle runs SHALL show these counts.

#### Scenario: A puzzle run with an LLM
- **WHEN** a puzzle run with an LLM bot completes
- **THEN** its report shows the number of requests, failures and the mean latency

### Requirement: Model probe command
A command SHALL compare candidate models for one LLM role at a time and name
a recommended model for that role; the owner confirms the choice. For the
strategist role it SHALL score the reviewed puzzles: pass rate per category,
failure rate and mean latency. That score is extra evidence beside the model
trial and SHALL NOT be required for choosing a model.

#### Scenario: Comparing two models for the strategist role
- **WHEN** the probe runs two models for the strategist role on the same puzzles
- **THEN** it prints one row per model with pass rates, failures and latency, and names the recommended model

### Requirement: The probe compares playbook drafts
For the playbook role the probe SHALL draft playbooks for reference precons
and report the schema-valid rate, dropped card names and drafting time. It
SHALL save the drafts for the owner to read before confirming.

#### Scenario: Comparing models for the playbook role
- **WHEN** the probe runs two models for the playbook role on the same reference precons
- **THEN** it prints one row per model with the schema-valid rate, dropped names and drafting time, names the recommended model, and saves each draft for the owner to read
