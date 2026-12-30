/**
 * THE VALUE MODEL, IN PLAIN TYPESCRIPT (openspec siec-wartosci, D11, task 3.3;
 * docs/value-network-design.md §4).
 *
 * Reads a `vtes-value-v1` file (written by scripts/train_value.py) and
 * evaluates encoded positions: no GPU, no Python, no network, no dependency.
 * The forward pass is DeepSets over the encoder's entities:
 *
 *   e      = emb[card] + sum emb[att]
 *   h      = relu(Wz . [e ; feat / scale_z] + bz)          z = the entity's zone
 *   pooled = sum of h per (slot, zone) / poolDiv
 *   trunk  = relu(W1 . [pooled ; (scalars - mean) / std] + b1) -> relu(W2 . + b2)
 *   heads  = VP (x vpScale) and an oust logit
 *
 * A file whose format or encoding version is not the one this build runs is
 * REFUSED with a reason that names both versions; nothing is partly used. The
 * answer is a pure function of the file and the position (no clock, no
 * randomness), so two evaluations are identical.
 */

import type { GameState, SeatId } from "../../engine/state.ts";
import { ATTACHED, ENCODING_VERSIONS, GROUPS, ZONES, encodePosition, encodingLayout, type EncodedPosition, type EncodingLayout, type EncodingVersion } from "./encode.ts";
import { CardVocabulary, SPECIALS, type VocabCard } from "./vocabulary.ts";
import { CANDIDATE_CLASSES } from "./candidates.ts";

export const MODEL_FORMAT = "vtes-value-v1";

/** A model file that cannot be used, and why. */
export class ModelRefused extends Error {
  constructor(readonly reason: string) {
    super(reason);
    this.name = "ModelRefused";
  }
}

/** What the network says about a position, for the seat it was encoded for. */
export interface ValueOutput {
  /** Expected final victory points of the seat. */
  vp: number;
  /** Probability that the seat ends ousted. */
  ousted: number;
  /**
   * A table model only (`sizes.heads` 6, docs/deep-search-design.md stage C): the expected final VP of the
   * seat in each other slot — prey, grand-prey, grand-predator, predator (encode.ts SLOT_NAMES[1..4]).
   * An empty slot's number means nothing; read it with `slotSeats`.
   */
  table?: [number, number, number, number];
  /**
   * A model with the policy head (`sizes.policy` 13, docs/policy-head-design.md): the raw logits of the planner's
   * candidate classes (candidates.ts `candidateClasses`). Mask the classes a position does not offer before a softmax.
   */
  policy?: number[];
}

export interface ModelFile {
  format: string;
  encoding: number;
  createdAt: string;
  vocabulary: number[];
  /** `heads`: 2 (own VP, oust logit) when absent; 6 adds the other slots' VP (a table model). */
  /** `residual`: the VP heads give the VP still to come (softplus) on top of each slot's banked VP. */
  /** `policy`: 13 when the model has the policy head (docs/policy-head-design.md §4); absent: none. */
  sizes: { embed: number; pool: number; hidden: number[]; heads?: number; residual?: boolean; policy?: number };
  normalisation: { feat: number[][]; scalarMean: number[]; scalarStd: number[]; poolDiv: number; vpScale: number };
  weights: Record<string, string>;
  training: Record<string, unknown>;
}

function decode(b64: string, count: number, name: string): Float32Array {
  const bin = atob(b64);
  if (bin.length !== count * 4) throw new ModelRefused(`weights "${name}" hold ${bin.length / 4} numbers, ${count} were expected`);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Float32Array(bytes.buffer, 0, count);
}

export class ValueModel {
  readonly createdAt: string;
  readonly training: Record<string, unknown>;
  readonly vocab: CardVocabulary;
  /** Positions evaluated, for the counters the report reads. */
  evaluations = 0;
  /** Diagnostic only (bench `ousted=net`): ask the network about an ousted seat, as before §12.1. */
  oustedFromNetwork = false;

  private readonly D: number;
  private readonly P: number;
  private readonly hidden: number[];
  private readonly emb: Float32Array;
  private readonly zoneW: Float32Array;
  private readonly zoneB: Float32Array;
  private readonly layers: Array<{ w: Float32Array; b: Float32Array; inDim: number; outDim: number }>;
  private readonly headW: Float32Array;
  private readonly headB: Float32Array;
  private readonly polW: Float32Array | null;
  private readonly polB: Float32Array | null;
  /** The policy head's classes (13), or 0 when the model has none. */
  readonly policyClasses: number;
  /** 2, or 6 for a table model. */
  readonly heads: number;
  /** A residual model (`sizes.residual`): VP = banked VP + softplus(head) x vpScale, so it is never below banked. */
  readonly residual: boolean;
  private readonly featScale: Float64Array;
  private readonly scMean: Float64Array;
  private readonly scStd: Float64Array;
  private readonly poolDiv: number;
  private readonly vpScale: number;
  private readonly cardCount: number;

  /** The encoding this model was trained for; every position it evaluates is encoded with it. */
  readonly layout: EncodingLayout;

  private constructor(file: ModelFile, cards: readonly VocabCard[]) {
    this.layout = encodingLayout(file.encoding);
    const FEATS = this.layout.feats;
    const SCALARS = this.layout.scalars;
    this.createdAt = file.createdAt;
    this.training = file.training ?? {};
    this.vocab = new CardVocabulary(file.vocabulary, cards);
    this.cardCount = SPECIALS + file.vocabulary.length;
    const { embed, pool, hidden } = file.sizes;
    this.D = embed;
    this.P = pool;
    this.hidden = hidden;
    const w = file.weights;
    const need = (name: string): string => {
      const v = w[name];
      if (typeof v !== "string") throw new ModelRefused(`the weights "${name}" are missing`);
      return v;
    };
    this.emb = decode(need("emb"), this.cardCount * embed, "emb");
    this.zoneW = decode(need("zone_w"), ZONES * pool * (embed + FEATS), "zone_w");
    this.zoneB = decode(need("zone_b"), ZONES * pool, "zone_b");
    this.layers = [];
    let inDim = GROUPS * pool + SCALARS;
    hidden.forEach((outDim, i) => {
      this.layers.push({ w: decode(need(`w${i + 1}`), outDim * inDim, `w${i + 1}`), b: decode(need(`b${i + 1}`), outDim, `b${i + 1}`), inDim, outDim });
      inDim = outDim;
    });
    const heads = file.sizes.heads ?? 2;
    if (heads !== 2 && heads !== 6) throw new ModelRefused(`the model has ${heads} outputs; 2 or 6 are known`);
    this.heads = heads;
    this.residual = file.sizes.residual === true;
    this.headW = decode(need("head_w"), heads * inDim, "head_w");
    this.headB = decode(need("head_b"), heads, "head_b");
    const policy = file.sizes.policy ?? 0;
    if (policy !== 0 && policy !== CANDIDATE_CLASSES) throw new ModelRefused(`the policy head has ${policy} classes; ${CANDIDATE_CLASSES} are known`);
    this.policyClasses = policy;
    this.polW = policy ? decode(need("pol_w"), policy * inDim, "pol_w") : null;
    this.polB = policy ? decode(need("pol_b"), policy, "pol_b") : null;
    const n = file.normalisation;
    if (n.feat.length !== ZONES || n.feat.some((r) => r.length !== FEATS)) throw new ModelRefused("the feature scales do not have the shape zones x features");
    if (n.scalarMean.length !== SCALARS || n.scalarStd.length !== SCALARS) throw new ModelRefused(`the scalar normalisation is not ${SCALARS} numbers long`);
    this.featScale = Float64Array.from(n.feat.flat());
    this.scMean = Float64Array.from(n.scalarMean);
    this.scStd = Float64Array.from(n.scalarStd);
    this.poolDiv = n.poolDiv;
    this.vpScale = n.vpScale;
  }

  /**
   * Read a model from parsed JSON. `cards` names the cards of the vocabulary (the
   * registry's, normally). Throws `ModelRefused` for a file that is not this
   * build's.
   */
  static parse(json: unknown, cards: readonly VocabCard[]): ValueModel {
    if (typeof json !== "object" || json === null) throw new ModelRefused("the model file is not a JSON object");
    const f = json as Partial<ModelFile>;
    if (f.format !== MODEL_FORMAT) {
      throw new ModelRefused(`the model file's format is ${JSON.stringify(f.format ?? null)}, and this build reads ${JSON.stringify(MODEL_FORMAT)}`);
    }
    if (!(ENCODING_VERSIONS as readonly number[]).includes(f.encoding as number)) {
      throw new ModelRefused(`the model was trained for encoding version ${String(f.encoding)} and this build reads versions ${ENCODING_VERSIONS.join(", ")}`);
    }
    if (!Array.isArray(f.vocabulary) || !f.sizes || !f.weights || !f.normalisation) throw new ModelRefused("the model file is missing its vocabulary, sizes, weights or normalisation");
    if (!Array.isArray(f.sizes.hidden) || f.sizes.hidden.length === 0 || !(f.sizes.embed > 0) || !(f.sizes.pool > 0)) throw new ModelRefused("the model's layer sizes are not valid");
    return new ValueModel(f as ModelFile, cards);
  }

  /** Cards this model's vocabulary holds (without the specials). */
  get cardsKnown(): number {
    return this.cardCount - SPECIALS;
  }

  /** How many card uses went through the UNKNOWN path since the last reset. */
  get unknownUses(): number {
    return this.vocab.unknownCount;
  }

  /** The model's answer for the position `masked` (= `redactFor(state, seat)`) as `seat` sees it. */
  evaluate(masked: GameState, seat: SeatId): ValueOutput {
    // An ousted seat's final VP is already fixed: nothing after the oust can
    // change it. The network was never trained on such a position and answered
    // +0.44 VP for one — above a live seat at 1 pool — so the search paid its
    // last pool to keep a contest and ousted itself (docs/value-search-bot-design.md §12.1).
    const me = masked.seats.find((s) => s.id === seat);
    if (me?.ousted && !this.oustedFromNetwork) return { vp: me.victoryPoints, ousted: 1 };
    return this.evaluateEncoded(encodePosition(masked, seat, this.vocab, this.layout.version as EncodingVersion));
  }

  evaluateEncoded(enc: EncodedPosition): ValueOutput {
    this.evaluations++;
    if (enc.version !== this.layout.version) throw new Error(`a version ${enc.version} position given to a version ${this.layout.version} model`);
    const { D, P } = this;
    const { feats: FEATS, entityWidth: ENTITY_WIDTH, scalars: SCALARS, slotScalars: SLOT_SCALARS } = this.layout;
    const emb = this.emb;
    const zw = this.zoneW;
    const rowLen = D + FEATS;
    const pooled = new Float64Array(GROUPS * P);
    const e = new Float64Array(D);
    const x = new Float64Array(FEATS);
    const ents = enc.entities;
    for (let at = 0; at < ents.length; at += ENTITY_WIDTH) {
      const group = ents[at]!;
      const card = ents[at + 1]!;
      if (card < 0 || card >= this.cardCount) throw new Error(`card index ${card} is outside the model's vocabulary`);
      const zone = group % ZONES;
      for (let d = 0; d < D; d++) e[d] = emb[card * D + d]!;
      for (let a = 0; a < ATTACHED; a++) {
        const c = ents[at + 2 + a]!;
        if (c === 0) continue;
        if (c < 0 || c >= this.cardCount) throw new Error(`card index ${c} is outside the model's vocabulary`);
        for (let d = 0; d < D; d++) e[d] = e[d]! + emb[c * D + d]!;
      }
      for (let f = 0; f < FEATS; f++) x[f] = ents[at + 2 + ATTACHED + f]! / this.featScale[zone * FEATS + f]!;
      for (let p = 0; p < P; p++) {
        const base = (zone * P + p) * rowLen;
        let acc = this.zoneB[zone * P + p]!;
        for (let d = 0; d < D; d++) acc += zw[base + d]! * e[d]!;
        for (let f = 0; f < FEATS; f++) acc += zw[base + D + f]! * x[f]!;
        if (acc > 0) pooled[group * P + p] = pooled[group * P + p]! + acc;
      }
    }
    let vec = new Float64Array(GROUPS * P + SCALARS);
    for (let i = 0; i < GROUPS * P; i++) vec[i] = pooled[i]! / this.poolDiv;
    for (let i = 0; i < SCALARS; i++) vec[GROUPS * P + i] = (enc.scalars[i]! - this.scMean[i]!) / this.scStd[i]!;
    for (const layer of this.layers) {
      const out = new Float64Array(layer.outDim);
      for (let o = 0; o < layer.outDim; o++) {
        let acc = layer.b[o]!;
        const base = o * layer.inDim;
        for (let i = 0; i < layer.inDim; i++) acc += layer.w[base + i]! * vec[i]!;
        out[o] = acc > 0 ? acc : 0;
      }
      vec = out;
    }
    const last = this.hidden[this.hidden.length - 1]!;
    let vp = this.headB[0]!;
    let logit = this.headB[1]!;
    for (let i = 0; i < last; i++) {
      vp += this.headW[i]! * vec[i]!;
      logit += this.headW[last + i]! * vec[i]!;
    }
    // Each slot's banked VP is the raw scalar SLOT_SCALARS * slot + 3 (encode.ts slotScalars).
    const head = (raw: number, slot: number): number =>
      this.residual ? enc.scalars[SLOT_SCALARS * slot + 3]! + softplus(raw) * this.vpScale : raw * this.vpScale;
    const out: ValueOutput = { vp: head(vp, 0), ousted: 1 / (1 + Math.exp(-logit)) };
    if (this.heads === 6) {
      const t: [number, number, number, number] = [0, 0, 0, 0];
      for (let h = 0; h < 4; h++) {
        let acc = this.headB[2 + h]!;
        const base = (2 + h) * last;
        for (let i = 0; i < last; i++) acc += this.headW[base + i]! * vec[i]!;
        t[h] = head(acc, 1 + h);
      }
      out.table = t;
    }
    if (this.polW && this.polB) {
      const logits = new Array<number>(this.policyClasses);
      for (let c = 0; c < this.policyClasses; c++) {
        let acc = this.polB[c]!;
        const base = c * last;
        for (let i = 0; i < last; i++) acc += this.polW[base + i]! * vec[i]!;
        logits[c] = acc;
      }
      out.policy = logits;
    }
    return out;
  }
}

/**
 * The cheap check of a model file's header, for a page that only needs to know whether a model is
 * usable before it hands the file to a worker: the format, the encoding version and the pieces
 * that must be present. `null` when the file looks usable; a sentence otherwise. A full `parse`
 * still happens where the model is used.
 */
export function modelHeaderProblem(json: unknown): string | null {
  if (typeof json !== "object" || json === null) return "the model file is not a JSON object";
  const f = json as Partial<ModelFile>;
  if (f.format !== MODEL_FORMAT) return `the model file's format is ${JSON.stringify(f.format ?? null)}, and this build reads ${JSON.stringify(MODEL_FORMAT)}`;
  if (!(ENCODING_VERSIONS as readonly number[]).includes(f.encoding as number)) return `the model was trained for encoding version ${String(f.encoding)} and this build reads versions ${ENCODING_VERSIONS.join(", ")}`;
  if (!Array.isArray(f.vocabulary) || !f.sizes || !f.weights || !f.normalisation) return "the model file is missing its vocabulary, sizes, weights or normalisation";
  return null;
}

/** log(1 + e^x), as torch computes it (linear above 20). */
function softplus(x: number): number {
  return x > 20 ? x : Math.log1p(Math.exp(x));
}
