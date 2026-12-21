# Setting up a cloud language-model provider

This is optional. The game, the Balanced bot and the local Ollama bot work without it. Do this only if you want to try cloud models as bots, or to run the **model trial**: whole games in which each model plays one seat against Balanced, to see which model is good enough to build on.

Nothing is sent to a cloud provider unless you do these steps and then pick a cloud bot or start a trial. A provider receives the acting bot's own view of the table (its hand, the table's state, the players' nicknames) and, when open decklists are on, the deck lists. Your key stays in a file on this computer and never reaches the browser.

**A note on cost and time.** NVIDIA's free endpoints are for evaluation. They have request limits (about 40 requests a minute per model), they can be slow, and answers can take minutes. A full game is dozens of answers per seat, so a 100-deal trial of one model is thousands of requests and can take many hours. That is why the trial can be stopped and resumed (step 6), and why it starts with a one-game pilot that estimates the time first.

## 1. Get a key

1. Create an account at the provider you chose (for example NVIDIA's build site for the free endpoints) and make an API key.
2. Copy the key somewhere private. Treat it like a password: never paste it into a chat, a document, a commit or a screenshot.

## 2. Create `.env.local`

In the project folder (the one that contains `package.json` and `Play VTES.bat`) create a plain text file named exactly `.env.local`. In Notepad choose "Save as", set the type to "All files", and type the name `.env.local` with the quotes. The file is ignored by git, so it will not be committed.

Put these lines in it, replacing the values:

```
VTES_LLM_BASE_URL=https://integrate.api.nvidia.com/v1
VTES_LLM_API_KEY=paste-your-key-here
VTES_LLM_MODEL=nvidia/nemotron-3-ultra-550b-a55b
VTES_LLM_RPM=30
```

- `VTES_LLM_BASE_URL` is the provider's address for OpenAI-style chat. It must start with `https://` (or `http://` for a local server) and must not contain your key.
- `VTES_LLM_API_KEY` is your key. A local server that needs none can leave it out.
- `VTES_LLM_MODEL` is the default model. Names are the provider's own, for example `nvidia/nemotron-3-ultra-550b-a55b`, `nvidia/nemotron-3.5-super-vl-120b-a12b`, `moonshotai/kimi-k3.1-pro`, `z-ai/glm-5.3-flash` or `thinkingmachines/inkling-2-small`.
- `VTES_LLM_RPM` is how many requests a minute the game may send per model. Keep it under the provider's limit.

Optional lines:

```
VTES_LLM_MODEL_STRATEGIST=moonshotai/kimi-k3.1-pro
VTES_LLM_MODEL_TACTICIAN=z-ai/glm-5.3-flash
VTES_LLM_MODEL_PLAYBOOK=z-ai/glm-5.3-flash
VTES_LLM_FALLBACK_MODELS=z-ai/glm-5.3-flash,thinkingmachines/inkling-2-small
VTES_LLM_TIMEOUT_MS=300000
```

The first three set a different model for the strategist (plans a round), the tactician (the single decisions of a seat) and the playbook (deck drafting) role. The fallbacks are tried in order when the main model is refused or overloaded; the report always names the model that really answered. The timeout is how long one request may take while you play (a trial has its own deadline, see step 5).

Some models now and then think without end and never name a move. The program stops such an answer at the token limit and asks the same question again, up to three times. Four more optional lines control this:

```
VTES_LLM_TRY_TIMEOUT_MS=600000
VTES_LLM_MAX_TOKENS=64000
VTES_LLM_PROVIDER_ORDER=meta,google-vertex
VTES_LLM_CUT_DIR=logs/llm-cut
```

- `VTES_LLM_TRY_TIMEOUT_MS` is the longest one try may take, in milliseconds (here 10 minutes), before it is stopped and asked again. Do not set it low: Muse Ember needed 191 seconds for a good answer to a hard choice, so a limit of 3 minutes cut it off every time, and other models have needed almost 5 minutes. The deadline of the whole request (`VTES_LLM_TIMEOUT_MS`, or `--timeout` in a trial) must be longer, or there is no time to ask again.
- `VTES_LLM_MAX_TOKENS` is the token limit of one answer, thinking included (24000 without this line).
- `VTES_LLM_PROVIDER_ORDER` is for OpenRouter only: the companies that run the model, in the order to ask them. The second repeat starts with the next one. Leave it out with any other provider.
- `VTES_LLM_CUT_DIR` is a folder where the stopped answers are kept, so you can see what the model was doing. Use a folder inside `logs`, which git ignores. The files never hold your key.

Save the file. If the game is running, close it (close the black window) and start it again with `Play VTES.bat`, because the settings are read at start.

### Several engines (optional)

An **engine** is one provider address with its own model and key. The lines above already make one, called `default`, so a file made before engines existed works unchanged. To add more, so that one seat can use one model and another seat a different one (even at a different provider), add one more line that lists the names, and a few lines for each name:

```
VTES_LLM_ENGINES=muse,supervl

VTES_LLM_ENGINE_MUSE_BASE_URL=https://api.example-one.test/v1
VTES_LLM_ENGINE_MUSE_MODEL=example/muse-model
VTES_LLM_ENGINE_MUSE_API_KEY=paste-the-key-for-this-one-here
VTES_LLM_ENGINE_MUSE_LABEL=Muse Ember
VTES_LLM_ENGINE_MUSE_PAID=1

VTES_LLM_ENGINE_SUPERVL_BASE_URL=https://api.example-two.test/v1
VTES_LLM_ENGINE_SUPERVL_MODEL=example/super-vl-model
VTES_LLM_ENGINE_SUPERVL_API_KEY=paste-the-other-key-here
```

- A name uses only lowercase letters, digits and hyphens, for example `muse` or `super-vl`. In the other lines the name is written in capitals, with a hyphen turned into an underscore: the engine `super-vl` is `VTES_LLM_ENGINE_SUPER_VL_BASE_URL`. The name `default` is taken.
- `_BASE_URL` and `_MODEL` are required. `_API_KEY` can be left out for a local server. **An engine never borrows the default's key or address**: each key goes only to its own engine's address.
- `_LABEL` is the name the screens show (up to 40 characters), and `_PAID=1` (or `true`) marks an engine that costs money. Both are optional.
- Each engine may also set `_RPM`, `_RPM_TOTAL`, `_PROVIDER_ORDER`, `_MAX_TOKENS` and `_TRY_TIMEOUT_MS`. Without them it uses the global line of the same name from above (`VTES_LLM_RPM` and so on).
- A named engine asks only its own model. The per-role models and the backup models belong to the `default` engine only.
- If one engine is set up wrongly (a missing model, a name written twice, a bad address), that engine alone is left out and **Settings** says which one and why; the others keep working. Nothing is sent to an engine that is left out, and a request that names an engine which does not exist fails with a clear message instead of using another engine.
- Nothing about the engines' addresses or keys reaches the browser: it gets only the names, labels, models and the paid marks.
- Whenever you change `.env.local`, restart the game.
- The model trial, the connection tests of the trial and the puzzles use one model of the `default` engine and no backups, as before.

## 3. Test the connection

1. Start the game with `Play VTES.bat` and open it in the browser.
2. Open **Settings**, find **Cloud language model (optional)** and press **Test provider connection**.
3. You should see the provider's host and, for each role, the model name followed by "available". If you added engines, the line above the button lists them (label, model, and "paid" where marked), and the test adds one line per engine saying whether its model is available at its own provider. If you see "No provider is configured", the file has the wrong name, is in the wrong folder, or the game was not restarted. If a model says "unavailable", the provider does not offer that name.

The text never shows your key.

## 4. The one-game pilot

Open a terminal in the project folder. In File Explorer, click the address bar, type `cmd` and press Enter. Then run, with the models you want to compare (one line, commas, no spaces):

```
npm run bots:trial -- --models nvidia/nemotron-3-ultra-550b-a55b,nvidia/nemotron-3.5-super-vl-120b-a12b,moonshotai/kimi-k3.1-pro,z-ai/glm-5.3-flash,thinkingmachines/inkling-2-small --pilot
```

This plays one game per model and prints only an estimate: the number of requests, the mean answer time, and how long 100 deals would take at least. The models play one after another, and one game needs dozens of answers of about half a minute to several minutes each, so one game can take an hour or more per model: the pilot can run for several hours with five models. You can also run the models one at a time, each in its own terminal with its own results folder, so that two terminals never write the same results file, for example `--models moonshotai/kimi-k3.1-pro --pilot --dir trials-kimi` in one and `--models z-ai/glm-5.3-flash --pilot --dir trials-glm` in another (give the same `--dir` again to resume that one). You should end with lines like "Estimate for 100 deals: ...". Nothing else is changed.

## 5. The real trial

Run the same command without `--pilot`, and with the number of deals:

```
npm run bots:trial -- --models nvidia/nemotron-3-ultra-550b-a55b,nvidia/nemotron-3.5-super-vl-120b-a12b,moonshotai/kimi-k3.1-pro,z-ai/glm-5.3-flash,thinkingmachines/inkling-2-small --deals 100 --seed 7
```

You should see a progress line each time a game finishes, naming the model, how many games are done of the total, how many failed, the mean answer time and about how long is left. At the end it prints a table in plain words.

To compare models on a few tables of decks whose cards are already verified, use `--tables` in place of `--deals`. One table is five games: the decks, the seating and the shuffles stay the same and the model moves to every seat once. The decks are listed in `config/trial-tables.json`, and two tables share no deck:

```
npm run bots:trial -- --models nvidia/nemotron-3.5-super-vl-120b-a12b --tables 2 --parallel 10 --seed 7
```

Five games on one table are not five independent games, so read their margin as too narrow. These results are kept in `trials/trial-tables-seed-7.json`, apart from the random deals.

Settings you may change: `--parallel 4` (games of a model at once, default 4; the results do not depend on it), `--timeout 600` (seconds one request may take before the game is set aside, default 600) and `--seed` (a different seed deals different tables). Everything is saved in `trials/trial-seed-7.json` (a folder that git ignores), after every finished game and every few answers.

The same trial runs from the **AI Training Lab**, in the **Model trial** panel, with the same seed and the same tables. The panel shows the estimate before you start, progress per model, and the report.

## 6. Stop and resume

To stop, press `Ctrl+C` in the terminal (or **Cancel** in the panel). The games in progress keep the answers they already have. To go on, run the very same command again: finished games are kept, a stopped game replays its stored answers without asking the model again, and the model is asked from the first missing choice. To add deals later, give a larger `--deals` with the same models and seed: only the new deals are played. `--fresh` forgets the stored results of that seed and starts over.

If the provider is overloaded, a request waits and retries by itself (up to the deadline). Those retries are counted in the report as the provider's unreliability, not as the model's play. A game whose request still fails is set aside, never scored, and is played again on the next run.

## 7. Reading the report

For every model there is a row, under a row for Balanced (the reference):

- **VP difference** against Balanced on the same tables, with a 95% margin. If the whole margin is above zero the model scored better; below zero, worse; if the margin includes zero the result is too close to call.
- **Wins**, and **blunder** and **suspicious** hits from the game checks, counted per 100 seat-games (per 100 games the model played in its seat).
- **Replaced choices**: how often the safety layer had to replace the model's choice.
- **Failed requests**, **retries** and **mean answer time**: how reliable and how fast the provider is.
- **Tokens**: prompt and answer, when the provider reports them.
- **Verdict**: kept or eliminated, with the reason in plain words (it cannot finish its games, it fails too often, it makes clearly more blunders, or it scores clearly worse). A kept model is never called better unless its margin is above zero; add deals for the finalists to tell close models apart.

The final choice of the model is yours.

## Google's decision model (Gemini Decision 2)

A decision model does not write text: it picks one of the listed options. It can therefore make every move of a bot (and be trialled), but it cannot plan a round as a strategist. Its API is not OpenAI chat, so the engine says which protocol it speaks:

```
VTES_LLM_BASE_URL=https://generativelanguage.googleapis.com/v1beta
VTES_LLM_MODEL=gemini-decision-2
VTES_LLM_API=decisions
VTES_LLM_API_KEY=paste-your-key-from-Google-AI-Studio-here
VTES_LLM_RPM=60
VTES_LLM_TPM=45000
```

`VTES_LLM_TPM` keeps the input tokens of any minute under the limit (the free tier allows 50,000). On the free tier Google may use what is sent to improve its products; here that is the game states and card texts. More than 255 options are asked in two rounds: the groups, then their winners.

## If something goes wrong

- "No provider is configured": check `.env.local` (step 2) and restart the game.
- Every request fails at once: check the key and the base URL, and run the connection test.
- "Engine ... :" in the problems line of Settings: that engine's lines in `.env.local` are wrong (the message names the line to fix); the other engines work.
- Requests no longer carry a temperature (the setting that made some models repeat the same endless thinking), and a failure never lowers the thinking effort; both are left to the provider.
- Very slow answers or many retries: lower `--parallel`, or lower `VTES_LLM_RPM`, or try later; a free tier may also have a daily limit.
- Stop everything by closing the terminal window; the results file keeps what was finished.
