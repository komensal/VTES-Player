/**
 * The hot-seat hand-over screen (docs/hotseat-design.md §3).
 *
 * When the decision moves to a DIFFERENT person sharing the screen, the
 * whole table is replaced by this curtain until that person clicks. It is
 * a replacement, not an overlay: an opaque box over a rendered hand is
 * still the hand in the DOM, one inspector away. So this markup is built
 * from the seat's NAME and FACE only — it is handed nothing else, and
 * therefore cannot draw anything else.
 */

import type { SeatFace } from "./render.ts";
import { aliasSeatsIn } from "./seatmark.ts";

const esc = (s: string): string =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** The curtain for `seat`. The button's id is `handover-reveal`. */
export function handOverScreen(seat: string, face: SeatFace | undefined): string {
  // The table's name for the seat: "Bot 4" is drawn as its alias everywhere else, so here too (owner report
  // 2026-12-29: the curtain said "Bot 4" over a table that called the seat "Sister Vesper").
  const shown = aliasSeatsIn(face?.label ?? seat);
  const initial = esc((shown.trim()[0] ?? "?").toUpperCase());
  const picture = face?.avatar
    ? `<span class="seatface"><img src="${esc(face.avatar)}" alt="" /></span>`
    : `<span class="seatface">${initial}</span>`;
  return `
    <div class="handover" id="handover" role="dialog" aria-label="Pass the screen">
      <div class="handover-box">
        ${picture}
        <h2>Pass the screen to <strong>${esc(shown)}</strong></h2>
        <p class="dim">Everyone else, look away — ${esc(shown)}'s cards are next.</p>
        <button id="handover-reveal" data-seat="${esc(seat)}">I am ${esc(shown)} — show my cards</button>
      </div>
    </div>`;
}
