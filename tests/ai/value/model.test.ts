/**
 * The TypeScript value model (openspec siec-wartosci, tasks 3.3 and 3.4).
 *
 * The fixture is a small model with RANDOM weights and 36 real encoded positions,
 * with the answers PYTHON computed (scripts/train_value.py make-fixture). The
 * parity test is only worth anything if it can fail, so one weight of the fixture
 * is changed and the comparison must break.
 */

import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { redactFor } from "../../../src/engine/agent.ts";
import { ENCODING_VERSION, type EncodedPosition } from "../../../src/ai/value/encode.ts";
import { MODEL_FORMAT, ModelRefused, ValueModel, type ModelFile } from "../../../src/ai/value/model.ts";
import { registryCardList } from "../../../src/ai/value/registry-vocab.ts";
import { REPO_ROOT } from "../../../scripts/value/tables.ts";
import { positions as gamePositions } from "./helpers.ts";

const FIX = path.join(REPO_ROOT, "tests", "fixtures", "value");
const read = <T,>(f: string): T => JSON.parse(readFileSync(path.join(FIX, f), "utf-8")) as T;
const modelJson = (): ModelFile => read<ModelFile>("model.json");
const spec = read<{ vocabulary: number[]; positions: EncodedPosition[] }>("positions.json");
const expected = read<Array<{ vp: number; oust: number }>>("expected.json");
const cards = registryCardList();

/** The largest difference between the model's answers and Python's. */
function worstDrift(model: ValueModel): number {
  let worst = 0;
  spec.positions.forEach((p, i) => {
    const out = model.evaluateEncoded(p);
    worst = Math.max(worst, Math.abs(out.vp - expected[i]!.vp), Math.abs(out.ousted - expected[i]!.oust));
  });
  return worst;
}

/** The file with one float of one weight array changed by `by`. */
function nudged(name: string, index: number, by: number): ModelFile {
  const file = modelJson();
  const bytes = Buffer.from(file.weights[name]!, "base64");
  const view = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
  view[index] = view[index]! + by;
  file.weights[name] = Buffer.from(bytes).toString("base64");
  return file;
}

describe("Python and TypeScript agree (task 3.4)", () => {
  it("answer within 1e-4 on every fixture position", () => {
    const model = ValueModel.parse(modelJson(), cards);
    expect(spec.positions.length).toBe(36);
    expect(worstDrift(model)).toBeLessThan(1e-4);
  });

  it("is not agreeing about a constant: the fixture answers differ from position to position", () => {
    expect(new Set(expected.map((e) => e.vp.toFixed(3))).size).toBeGreaterThan(20);
    expect(new Set(expected.map((e) => e.oust.toFixed(3))).size).toBeGreaterThan(20);
    // The positions use cards, attachments and every slot: the check is on a real encoding.
    expect(spec.positions.some((p) => p.entities.length > 14 * 40)).toBe(true);
  });

  it("FAILS when one weight of the fixture is changed", () => {
    for (const [name, index] of [["emb", 3 * 8 + 1], ["zone_w", 5], ["zone_b", 2], ["w1", 383 * 5 + 325], ["w2", 40], ["head_w", 3], ["head_b", 0]] as const) {
      const model = ValueModel.parse(nudged(name, index, 0.5), cards);
      expect(worstDrift(model), `${name}[${index}] changed by 0.5`).toBeGreaterThan(1e-4);
    }
  });

  it.skipIf(!process.env["VTES_PYTHON"])("matches Python run live on the same file", () => {
    const dir = mkdtempSync(path.join(REPO_ROOT, "data", "value", "_py-"));
    mkdirSync(dir, { recursive: true });
    try {
      writeFileSync(path.join(dir, "p.json"), JSON.stringify(spec.positions));
      const r = spawnSync(process.env["VTES_PYTHON"]!, [path.join(REPO_ROOT, "scripts", "train_value.py"), "predict", "--model", path.join(FIX, "model.json"), "--positions", path.join(dir, "p.json"), "--out", path.join(dir, "o.json")], { encoding: "utf-8" });
      expect(r.status, r.stderr).toBe(0);
      const live = JSON.parse(readFileSync(path.join(dir, "o.json"), "utf-8")) as Array<{ vp: number; oust: number }>;
      const model = ValueModel.parse(modelJson(), cards);
      spec.positions.forEach((p, i) => {
        const out = model.evaluateEncoded(p);
        expect(Math.abs(out.vp - live[i]!.vp)).toBeLessThan(1e-4);
        expect(Math.abs(out.ousted - live[i]!.oust)).toBeLessThan(1e-4);
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("the model file is refused, not partly used (task 3.3)", () => {
  it("names both versions when the encoding is not this build's", () => {
    const old = { ...modelJson(), encoding: ENCODING_VERSION - 1 };
    expect(() => ValueModel.parse(old, cards)).toThrow(ModelRefused);
    expect(() => ValueModel.parse(old, cards)).toThrow(/version 0.*versions 1, 2/);
    expect(() => ValueModel.parse({ ...modelJson(), encoding: 3 }, cards)).toThrow(/trained for encoding version 3.*versions 1, 2/);
    // Version 2 is readable, but a file whose weights have the version-1 shape is still refused, never partly used.
    expect(() => ValueModel.parse({ ...modelJson(), encoding: 2 }, cards)).toThrow();
  });

  it("names both formats when the format is not vtes-value-v1", () => {
    expect(() => ValueModel.parse({ ...modelJson(), format: "vtes-value-v0" }, cards)).toThrow(/vtes-value-v0.*vtes-value-v1/);
    expect(() => ValueModel.parse(null, cards)).toThrow(ModelRefused);
    expect(() => ValueModel.parse({ format: MODEL_FORMAT, encoding: ENCODING_VERSION }, cards)).toThrow(/missing/);
  });

  it("refuses weights of the wrong size or missing", () => {
    const short = modelJson();
    short.weights["w1"] = short.weights["w1"]!.slice(0, 400);
    expect(() => ValueModel.parse(short, cards)).toThrow(/"w1"/);
    const gone = modelJson();
    delete gone.weights["w2"];
    expect(() => ValueModel.parse(gone, cards)).toThrow(/"w2" are missing/);
  });
});

describe("evaluating positions of real games", () => {
  const model = ValueModel.parse(modelJson(), cards);
  const states = gamePositions(17, [300, 900]);

  it("is deterministic: two evaluations give identical answers", () => {
    for (const s of states) {
      for (const seat of ["A", "B", "C"]) {
        const a = model.evaluate(redactFor(s, seat), seat);
        const b = model.evaluate(redactFor(s, seat), seat);
        expect(a).toEqual(b);
        expect(Number.isFinite(a.vp)).toBe(true);
        expect(a.ousted).toBeGreaterThan(0);
        expect(a.ousted).toBeLessThan(1);
      }
    }
    // ...and it does answer differently for different positions.
    const answers = new Set(states.flatMap((s) => ["A", "B", "C", "D", "E"].map((seat) => model.evaluate(redactFor(s, seat), seat).vp.toFixed(4))));
    expect(answers.size).toBeGreaterThan(4);
  });

  it("values an ousted seat at its own VP, without asking the network", () => {
    // §12.1: the network, never trained on an ousted position, rated one above
    // a live seat at 1 pool, and the search ousted itself to get there.
    const fresh = ValueModel.parse(modelJson(), cards);
    const s = structuredClone(states[0]!);
    const a = s.seats.find((x) => x.id === "A")!;
    // Positive control first: the same seat, still in, goes to the network.
    const live = fresh.evaluate(redactFor(s, "A"), "A");
    expect(fresh.evaluations).toBe(1);
    expect(live.ousted).toBeLessThan(1);
    a.ousted = true;
    a.pool = 0;
    a.victoryPoints = 2;
    expect(fresh.evaluate(redactFor(s, "A"), "A")).toEqual({ vp: 2, ousted: 1 });
    a.victoryPoints = 0;
    expect(fresh.evaluate(redactFor(s, "A"), "A")).toEqual({ vp: 0, ousted: 1 });
    // The network was not asked again.
    expect(fresh.evaluations).toBe(1);
    // Another seat at the same table still is.
    fresh.evaluate(redactFor(s, "B"), "B");
    expect(fresh.evaluations).toBe(2);
  });

  it("sends a card outside its vocabulary through UNKNOWN, and counts it", () => {
    // The fixture vocabulary holds 139 cards, so a late position has strangers.
    const fresh = ValueModel.parse(modelJson(), cards);
    expect(fresh.unknownUses).toBe(0);
    const out = fresh.evaluate(redactFor(states[1]!, "A"), "A");
    expect(Number.isFinite(out.vp)).toBe(true);
    expect(fresh.unknownUses).toBeGreaterThan(0);
    expect(fresh.vocab.unknownUses.size).toBeGreaterThan(0);
    expect(fresh.cardsKnown).toBe(139);
    // The same position, a vocabulary that knows every card of it: no unknown use.
    const all = modelJson();
    all.vocabulary = cards.map((c) => c.id);
    const fullVocab = ValueModel.parse({ ...all, weights: modelWith(all, cards.length) }, cards);
    fullVocab.evaluate(redactFor(states[1]!, "A"), "A");
    expect(fullVocab.unknownUses).toBe(0);
  });
});

/** The fixture's weights with an embedding table grown to `n` cards (zero rows), for the all-known case. */
function modelWith(file: ModelFile, n: number): Record<string, string> {
  const old = Buffer.from(file.weights["emb"]!, "base64");
  const grown = Buffer.alloc((3 + n) * file.sizes.embed * 4);
  old.copy(grown, 0, 0, Math.min(old.length, grown.length));
  return { ...file.weights, emb: grown.toString("base64") };
}

afterAll(() => undefined);

describe("ousted=net, the bench control for §12.1", () => {
  it("asks the network about an ousted seat only when told to, on its own instance", async () => {
    const { policyFromName } = await import("../../../scripts/value/policies.ts");
    const file = path.join(REPO_ROOT, "tests", "fixtures", "value", "model.json");
    expect(policyFromName(`value-search:${file},ousted=net`).name).toContain("ousted=net");
    expect(policyFromName(`value-search:${file}`).name).not.toContain("ousted=net");
    const m = ValueModel.parse(modelJson(), cards);
    const s = structuredClone(gamePositions(17, [300])[0]!);
    const a = s.seats.find((x) => x.id === "A")!;
    a.ousted = true;
    a.victoryPoints = 1;
    expect(m.evaluate(redactFor(s, "A"), "A")).toEqual({ vp: 1, ousted: 1 });
    m.oustedFromNetwork = true;
    expect(m.evaluate(redactFor(s, "A"), "A").ousted).toBeLessThan(1);
  });
});

describe("a table model (sizes.heads 6, docs/deep-search-design.md stage C)", () => {
  const tableFile = read<ModelFile>("table-model.json");
  const tableExpected = read<Array<{ vp: number; oust: number; table: number[] }>>("table-expected.json");

  it("answers every slot exactly as the Python network does", () => {
    const m = ValueModel.parse(tableFile, cards);
    expect(m.heads).toBe(6);
    let worst = 0;
    spec.positions.forEach((p, i) => {
      const out = m.evaluateEncoded(p);
      expect(out.table).toHaveLength(4);
      worst = Math.max(worst, Math.abs(out.vp - tableExpected[i]!.vp), ...out.table!.map((v, h) => Math.abs(v - tableExpected[i]!.table[h]!)));
    });
    expect(worst).toBeLessThan(1e-4);
    // The four slots are four different answers, not one copied.
    expect(new Set(tableExpected[0]!.table.map((v) => v.toFixed(4))).size).toBe(4);
  });

  it("an old two-output model gives no table (negative control)", () => {
    const m = ValueModel.parse(read<ModelFile>("model.json"), cards);
    expect(m.heads).toBe(2);
    expect(m.evaluateEncoded(spec.positions[0]!).table).toBeUndefined();
  });

  it("refuses a model with an unknown number of outputs", () => {
    const bad = structuredClone(tableFile);
    bad.sizes.heads = 4;
    expect(() => ValueModel.parse(bad, cards)).toThrow(/4 outputs/);
  });
});

describe("a model with the policy head agrees with Python (docs/policy-head-design.md §4)", () => {
  const file = read<ModelFile>("policy-model.json");
  const exp = read<Array<{ vp: number; oust: number; policy: number[] }>>("policy-expected.json");

  it("gives the same 13 logits and the same value on every fixture position", () => {
    const m = ValueModel.parse(file, cards);
    expect(m.policyClasses).toBe(13);
    let worst = 0;
    spec.positions.forEach((p, i) => {
      const out = m.evaluateEncoded(p);
      expect(out.policy).toHaveLength(13);
      worst = Math.max(worst, Math.abs(out.vp - exp[i]!.vp), ...out.policy!.map((x, c) => Math.abs(x - exp[i]!.policy[c]!)));
    });
    expect(worst).toBeLessThan(1e-4);
    // The logits differ between positions and between classes: not a constant.
    expect(new Set(exp.map((e) => e.policy[0]!.toFixed(3))).size).toBeGreaterThan(20);
  });

  it("FAILS when the policy weights move; a model without the head answers no policy; a wrong class count is refused", () => {
    const bytes = Buffer.from(file.weights["pol_w"]!, "base64");
    const view = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
    for (let k = 0; k < view.length; k++) view[k] = view[k]! + 0.5;
    const moved = ValueModel.parse({ ...file, weights: { ...file.weights, pol_w: Buffer.from(bytes).toString("base64") } }, cards);
    const drift = Math.max(...spec.positions.map((p, i) => Math.abs(moved.evaluateEncoded(p).policy![3]! - exp[i]!.policy[3]!)));
    expect(drift).toBeGreaterThan(1e-3);
    expect(ValueModel.parse(modelJson(), cards).evaluateEncoded(spec.positions[0]!).policy).toBeUndefined();
    expect(() => ValueModel.parse({ ...file, sizes: { ...file.sizes, policy: 12 } }, cards)).toThrow(/12 classes/);
  });
});

describe("an encoding-2 model agrees with Python (docs/value-encoding-v2-design.md §2)", () => {
  const file = read<ModelFile>("v2-model.json");
  const spec2 = read<{ vocabulary: number[]; positions: EncodedPosition[] }>("positions-v2.json");
  const expected2 = read<Array<{ vp: number; oust: number }>>("v2-expected.json");
  const drift = (m: ValueModel): number => {
    let worst = 0;
    spec2.positions.forEach((p, i) => {
      const out = m.evaluateEncoded(p);
      worst = Math.max(worst, Math.abs(out.vp - expected2[i]!.vp), Math.abs(out.ousted - expected2[i]!.oust));
    });
    return worst;
  };

  it("answers within 1e-4 on every fixture position, and reads the version-2 layout", () => {
    const m = ValueModel.parse(file, cards);
    expect(m.layout.version).toBe(2);
    expect(spec2.positions.length).toBe(36);
    expect(spec2.positions[0]!.scalars.length).toBe(m.layout.scalars);
    expect(drift(m)).toBeLessThan(1e-4);
    // The answers differ from position to position: the agreement is not about a constant.
    expect(new Set(expected2.map((e) => e.vp.toFixed(3))).size).toBeGreaterThan(20);
  });

  it("FAILS when one weight is changed, and refuses a version-1 position", () => {
    // Every element of each array moves (one element can sit on a hidden unit that no fixture position
    // switches on, which changes nothing).
    for (const name of ["head_b", "zone_b", "head_w", "w1", "emb"]) {
      const bytes = Buffer.from(file.weights[name]!, "base64");
      const view = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
      for (let k = 0; k < view.length; k++) view[k] = view[k]! + 0.5;
      const changed = { ...file, weights: { ...file.weights, [name]: Buffer.from(bytes).toString("base64") } };
      expect(drift(ValueModel.parse(changed, cards)), name).toBeGreaterThan(1e-4);
    }
    expect(() => ValueModel.parse(file, cards).evaluateEncoded(spec.positions[0]!)).toThrow();
  });
});

describe("a residual model (sizes.residual: VP still to come on top of banked VP, 2026-12-28 review)", () => {
  const file = read<ModelFile>("residual-model.json");
  const expected = read<Array<{ vp: number; oust: number; table: number[] }>>("residual-expected.json");

  it("answers own and table VP exactly as the Python network does", () => {
    const m = ValueModel.parse(file, cards);
    expect(m.residual).toBe(true);
    let worst = 0;
    spec.positions.forEach((p, i) => {
      const out = m.evaluateEncoded(p);
      worst = Math.max(worst, Math.abs(out.vp - expected[i]!.vp), ...out.table!.map((v, h) => Math.abs(v - expected[i]!.table[h]!)));
    });
    expect(worst).toBeLessThan(1e-4);
  });

  it("never values a slot below the VP it has banked", () => {
    const m = ValueModel.parse(file, cards);
    const withVp = spec.positions.find((p) => p.scalars[3]! > 0) ?? spec.positions[0]!;
    const out = m.evaluateEncoded(withVp);
    expect(out.vp).toBeGreaterThanOrEqual(withVp.scalars[3]!);
    out.table!.forEach((v, h) => expect(v).toBeGreaterThanOrEqual(withVp.scalars[12 * (h + 1) + 3]!));
    // The banked VP also feeds the network as a (normalised) input, so moving it changes the head too; what is
    // exact is the residual model's floor, not the slope. The plain model has neither (negative control).
    const plain = ValueModel.parse(read<ModelFile>("table-model.json"), cards);
    expect(plain.residual).toBe(false);
  });
});
