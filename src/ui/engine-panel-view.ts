/**
 * THE ENGINE PANEL, AS MARKUP (openspec boty-2-liga, tasks 7.12a-c; design D19).
 *
 * Three pieces of the game panel, all pure functions of a small view model, so
 * `render.ts` draws them and a test can read them:
 *
 *  - the STATUS bar, while a model decides for a bot: "Bot 2 · Muse Ember is
 *    thinking… 0:42". Its clock is one node (`#botclock`) that a ticker updates
 *    by itself, so the table is not re-rendered every second;
 *  - the OFFER, when a model keeps failing: the game is stopped at that decision
 *    and the player picks Try again, another engine, or Balanced;
 *  - the CHOOSER, the same choice opened from a bot's mat at any time, for either layer.
 *
 * Every word is ours. The status never names an option, a card or the kind of
 * choice; no provider text, reasoning, address or key can reach it, because the
 * view models hold only names, labels from the owner's own list, and error
 * CODES turned into our sentences (`src/ai/bot-status.ts`).
 */

import type { EngineLayer } from "../ai/bot-status.ts";

const esc = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export interface StatusView {
  seat: string;
  /** What the screens call the engine at work, or the seat's own label before a request has begun. */
  engine: string;
  /** Our words for the state, joiner first: " is thinking…". */
  words: string;
  /** When the table began waiting (ms since the epoch), for the ticker. */
  since: number;
  /** The time shown now, "m:ss". */
  clock: string;
}

export interface EngineRow {
  name: string;
  label: string;
  paid: boolean;
  /** It failed earlier in this game. */
  failed: boolean;
  /** It is what this layer uses now. */
  current: boolean;
  /** Why it cannot be chosen now ("no trained value model"); the row is shown disabled. */
  unavailable?: string;
}

/** What the engine choice shows, for an offer and for the chooser. */
export interface PickerView {
  seat: string;
  /** The seat as the table calls it. */
  seatLabel: string;
  layer: EngineLayer;
  /** What the layer uses now: a name, or its "off" word. */
  engine: string;
  engineLabel: string;
  rows: EngineRow[];
  /** The bot seats whose same layer uses the same engine, this one included. */
  sameEngine: string[];
  /** The text of the "off" button: "Balanced", or for a strategist "No strategist, the tactician plays alone". */
  balanced: string;
  /** What the scope control shows chosen. */
  scope: "seat" | "engine";
}

export interface OfferView extends PickerView {
  /** Our sentence: why it failed. */
  reason: string;
}

export interface ChooserView extends PickerView {
  /** What the other layer uses, so the player sees both. */
  strategistLabel: string;
  tacticianLabel: string;
}

export function layerWord(layer: EngineLayer): string {
  return layer === "strategist" ? "strategist" : "tactician";
}

export function statusHtml(v: StatusView): string {
  return `
      <div class="decision thinking botstatus" id="decision">
        <span class="tdots"><i></i><i></i><i></i></span>
        <b>${esc(v.seat)}</b> · ${esc(v.engine)}${esc(v.words)}
        <span class="botclock" id="botclock" data-since="${v.since}">${esc(v.clock)}</span>
      </div>`;
}

function rowHtml(r: EngineRow, attr: string): string {
  return `<button class="opt engrow" ${attr}="${esc(r.name)}"${r.current || r.unavailable ? " disabled" : ""}>${esc(r.label)}${
    r.unavailable ? ` <span class="dim">${esc(r.unavailable)}</span>` : ""}${
    r.paid ? ` <span class="engpaid">paid</span>` : ""}${
    r.failed ? ` <span class="engfailed">failed earlier</span>` : ""}${
    r.current ? ` <span class="dim">in use</span>` : ""}</button>`;
}

function pickerHtml(v: PickerView, rowAttr: string, offBtnAttr: string): string {
  const many = v.sameEngine.length > 1;
  const scope = many
    ? `<fieldset class="engscope">
        <label><input type="radio" name="engscope" value="seat"${v.scope === "seat" ? " checked" : ""} /> This seat only</label>
        <label><input type="radio" name="engscope" value="engine"${v.scope === "engine" ? " checked" : ""} /> Every bot seat using ${esc(v.engineLabel)} (${v.sameEngine.length} seats)</label>
      </fieldset>`
    : "";
  return `
        ${scope}
        <div class="englist">${v.rows.map((r) => rowHtml(r, rowAttr)).join("")}
          <button class="opt engoff" ${offBtnAttr}>${esc(v.balanced)}</button>
        </div>`;
}

export function offerHtml(v: OfferView): string {
  return `
      <div class="decision engoffer" id="decision" role="alert">
        <div class="dhead">
          <span class="dseat">${esc(v.seatLabel)}</span>
          <span>the ${layerWord(v.layer)}'s engine <b>${esc(v.engineLabel)}</b> failed: ${esc(v.reason)}.</span>
        </div>
        <div class="dim">The game is waiting for your choice.</div>
        <div class="obuttons"><button class="opt engagain" data-eng-again>Try again</button></div>
        ${pickerHtml(v, "data-eng-pick", "data-eng-off")}
      </div>`;
}

export function chooserHtml(v: ChooserView): string {
  const tab = (layer: EngineLayer, text: string, label: string): string =>
    `<button class="opt engtab${v.layer === layer ? " on" : ""}" data-chooser-layer="${layer}">${text}: ${esc(label)}</button>`;
  return `
      <div class="engchooser" id="engchooser">
        <div class="dhead">
          <span class="dseat">${esc(v.seatLabel)}</span>
          <span class="dim">plays with</span>
          ${tab("strategist", "Strategist", v.strategistLabel)}
          ${tab("tactician", "Tactician", v.tacticianLabel)}
          <button class="opt" id="engchooser-close">Close</button>
        </div>
        <div class="dim">Changes the ${layerWord(v.layer)} from its next decision, or at once if it is waiting for a model.</div>
        ${pickerHtml(v, "data-chooser-pick", "data-chooser-off")}
      </div>`;
}
