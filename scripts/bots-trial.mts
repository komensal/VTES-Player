/**
 * The model trial from the terminal (docs/llm-provider-setup.md):
 *
 *   npm run bots:trial -- --models a,b,c --deals 100 --seed 7
 *
 * See scripts/trial-cli.ts. A script, not part of the AI: it reaches into the
 * deck builder and the provider client, which the engine must not.
 */

import { trialMain } from "./trial-cli.ts";

trialMain(process.argv.slice(2), {
  cwd: process.cwd(),
  out: (line) => console.log(line),
  err: (line) => console.error(line),
}).then((code) => process.exit(code), (e: unknown) => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
});
