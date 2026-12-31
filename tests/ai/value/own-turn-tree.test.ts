/**
 * The own-turn tree (stage B, docs/deep-search-design.md §5): in the searching seat's own turn, a tree over its
 * own decisions to the end of the turn; everywhere else the one-ply search, untouched.
 */

import path from "node:path";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { redactFor, viewFor, type PlayerView } from "../../../src/engine/agent.ts";
import { VtesEngine } from "../../../src/engine/engine.ts";
import type { DecisionPoint } from "../../../src/engine/options.ts";
import type { GameState } from "../../../src/engine/state.ts";
import { SearchAgent } from "../../../src/ai/search.ts";
import { ValueModel } from "../../../src/ai/value/model.ts";
import { registryCardList } from "../../../src/ai/value/registry-vocab.ts";
import { policyFromName } from "../../../scripts/value/policies.ts";
import { REPO_ROOT } from "../../../scripts/value/tables.ts";
import { agentsFor, registry, table } from "./helpers.ts";

const FIXTURE = path.join(REPO_ROOT, "tests", "fixtures", "value", "model.json");
const model = ValueModel.parse(JSON.parse(readFileSync(FIXTURE, "utf-8")), registryCardList());

interface Moment { dp: DecisionPoint; view: PlayerView; masked: GameState; own: boolean }

function turnSeat(s: GameState): string | null {
  for (const f of s.frames) if (f.kind === "turn") return f.seat;
  return null;
}

function moments(seed: number, count: number): Moment[] {
  const engine = new VtesEngine(table(seed, { maxTurns: 40 }), registry);
  const players = agentsFor(seed);
  const out: Moment[] = [];
  for (let i = 0; i < 9000 && out.length < count; i++) {
    const dp = engine.decision();
    if (!dp) break;
    const view = viewFor(engine.state, dp.seat);
    const masked = redactFor(engine.state, dp.seat);
    if (i > 40 && i % 7 === 0 && dp.options.length >= 3) {
      out.push({ dp: structuredClone(dp), view: structuredClone(view), masked: structuredClone(masked), own: turnSeat(engine.state) === dp.seat });
    }
    engine.choose(players[dp.seat]!.decide(dp, dp.options, view, masked));
  }
  return out;
}

const agent = (treeSims = 0): SearchAgent => new SearchAgent({ registry, seed: 3, valueModel: model, maxOptions: 5, replies: "model", ...(treeSims ? { treeSims } : {}) });

describe("the own-turn tree", () => {
  const ms = moments(5, 24);
  const own = ms.filter((m) => m.own);
  const other = ms.filter((m) => !m.own);

  it("has moments in the seat's own turn and in other seats' turns", () => {
    expect(own.length).toBeGreaterThanOrEqual(6);
    expect(other.length).toBeGreaterThanOrEqual(3);
  });

  it("is off outside the seat's own turn: the one-ply choice, no tree simulation (negative control)", () => {
    const plain = agent();
    const tree = agent(40);
    for (const m of other) expect(tree.decide(m.dp, m.dp.options, m.view, m.masked)).toBe(plain.decide(m.dp, m.dp.options, m.view, m.masked));
    expect(tree.treeSimulations).toBe(0);
  });

  it("with a budget no larger than the root's options, opens each root option once and goes no deeper", () => {
    const m = own[0]!;
    const n = Math.min(5, m.dp.options.length);
    const tree = agent(n);
    const picked = tree.decide(m.dp, m.dp.options, m.view, m.masked);
    expect(m.dp.options.some((o) => o.id === picked)).toBe(true);
    expect(tree.treeSimulations).toBe(n);
  });

  it("with a larger budget searches past the root, picks a legal option, deterministically, and never touches the game", () => {
    let deeper = 0;
    for (const m of own) {
      const before = JSON.stringify(m.masked);
      const a = agent(40);
      const b = agent(40);
      const pa = a.decide(m.dp, m.dp.options, m.view, m.masked);
      expect(b.decide(m.dp, m.dp.options, m.view, m.masked)).toBe(pa);
      expect(m.dp.options.some((o) => o.id === pa)).toBe(true);
      expect(a.simulationFailures).toBe(0);
      if (a.treeSimulations > Math.min(5, m.dp.options.length)) deeper++;
      expect(JSON.stringify(m.masked)).toBe(before);
    }
    expect(deeper).toBeGreaterThan(0);
  });

  it("is offered by the bench, by name", () => {
    expect(policyFromName(`value-search:${FIXTURE},replies=model,tree=64`).name).toBe("search(value, replies, tree=64)");
    expect(policyFromName(`value-search:${FIXTURE},tree=8,treeC=10`).name).toBe("search(value, tree=8, treeC=10)");
    expect(() => policyFromName(`value-search:${FIXTURE},tree=0`)).toThrow();
  });
});

describe("the tree on several worlds (docs/deep-search-design.md §6)", () => {
  const own = moments(5, 24).filter((m) => m.own);
  const multi = (worlds: number, belief: boolean): SearchAgent =>
    new SearchAgent({ registry, seed: 3, valueModel: model, maxOptions: 5, replies: "model", treeSims: 12, treeWorlds: worlds, treeBelief: belief });

  it("one world is exactly the single tree", () => {
    for (const m of own.slice(0, 4)) {
      const single = new SearchAgent({ registry, seed: 3, valueModel: model, maxOptions: 5, replies: "model", treeSims: 12 });
      expect(multi(1, false).decide(m.dp, m.dp.options, m.view, m.masked)).toBe(single.decide(m.dp, m.dp.options, m.view, m.masked));
    }
  });

  it("K worlds run K trees, pick a legal option deterministically, and never touch the game", () => {
    for (const m of own.slice(0, 4)) {
      const before = JSON.stringify(m.masked);
      const a = multi(3, true);
      const picked = a.decide(m.dp, m.dp.options, m.view, m.masked);
      expect(m.dp.options.some((o) => o.id === picked)).toBe(true);
      expect(multi(3, true).decide(m.dp, m.dp.options, m.view, m.masked)).toBe(picked);
      expect(a.treeSimulations).toBeGreaterThan(12);
      expect(JSON.stringify(m.masked)).toBe(before);
    }
  });

  it("the bench spec parses worlds and belief", () => {
    expect(policyFromName("value-search:" + FIXTURE + ",replies=model,tree=8,worlds=3,belief").name).toContain("worlds=3");
  });
});
