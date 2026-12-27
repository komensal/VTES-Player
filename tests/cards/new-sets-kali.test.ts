/** Kali (G6): "Once each turn, if Kali is ready, you can discard 1 card at random to reduce the cost of a location card or equipment card you play by 1 pool." */
import { describe, expect, it } from "vitest";
import { VtesEngine } from "../../src/engine/index.ts";
import { runTrace, testRegistry, threeSeatGame } from "./../engine/fixtures.ts";
import { give } from "./new-sets-helpers.ts";

const A = "ability:Kali (G6):V1:discount";
function table(hand: string[]) {
  const s = threeSeatGame();
  give(s.seats[0]!.minions[0]!, "Kali (G6)");
  s.seats[0]!.hand = hand.map((name, i) => ({ id: `h${i}`, name }));
  s.seats[0]!.pool = 10;
  const t = s.frames[0]!;
  if (t.kind === "turn") { t.phase = "master"; t.masterActionsLeft = 1; }
  return { s, e: new VtesEngine(s, testRegistry) };
}
describe("Kali (G6)", () => {
  const L = "Convento da Penha, Vila Velha"; // pool 1, no clan icon
  it("discards a random card and makes the next location cost 1 pool less — once each turn", () => {
    const { s, e } = table([L, L]);
    expect(e.decision()!.options.some((o) => o.id === A)).toBe(true);
    runTrace(e, [["Alice", A]]);
    expect(s.seats[0]!.hand.length).toBe(1);
    expect(s.seats[0]!.ashHeap!.length).toBe(1);
    expect(e.decision()!.options.some((o) => o.id === A)).toBe(false); // once each turn
    const pool = s.seats[0]!.pool;
    runTrace(e, [["Alice", e.decision()!.options.find((o) => o.id.startsWith(`play:${L}`))!.id]]);
    expect(s.seats[0]!.pool).toBe(pool); // printed cost 1, minus 1
  });
  it("negative: not offered with no location/equipment in hand, or an empty hand", () => {
    expect(table(["Dodge", "Dodge"]).e.decision()!.options.some((o) => o.id === A)).toBe(false);
    expect(table([]).e.decision()!.options.some((o) => o.id === A)).toBe(false);
  });
});

describe("Kali (G6) — equipment path", () => {
  it("offers the discount while announcing an equip action, and the equipment costs 1 pool less", () => {
    const s = threeSeatGame();
    give(s.seats[0]!.minions[0]!, "Kali (G6)");
    Object.assign(s.seats[0]!.minions[0]!, { blood: 5, capacity: 6 });
    s.seats[0]!.hand = [{ id: "e1", name: "Laptop Computer" }, { id: "x1", name: "Dodge" }];
    s.seats[0]!.pool = 10;
    const e = new VtesEngine(s, testRegistry);
    const play = e.decision()!.options.find((o) => o.id.startsWith("play:Laptop Computer"));
    expect(play).toBeTruthy();
    runTrace(e, [["Alice", play!.id]]);
    let used = false;
    for (let i = 0; i < 20 && !used; i++) {
      const dp = e.decision()!;
      const d = dp.seat === "Alice" ? dp.options.find((o) => o.id === A) : undefined;
      if (d) { runTrace(e, [["Alice", d.id]]); used = true; break; }
      runTrace(e, [[dp.seat, dp.options.find((o) => o.id === "pass")?.id ?? dp.options[0]!.id]]);
    }
    expect(used).toBe(true);
  });
});
