import { describe, expect, it } from "vitest";
import { craftEconomics, type Market, type RecipeInput } from "./craft";
import { RESTOCK_DEFAULTS, restockPlan, type RestockInput } from "./restock";

const m = (p: Partial<Market>): Market => ({
  min: null,
  market: null,
  market7d: null,
  qty: 100,
  numAuctions: 20,
  soldPerDay: 50,
  vendorBuy: null,
  vendorSell: null,
  ...p,
});

const BAR = 1;
const THREAD = 2;
const BELT = 3;
const HELM = 4;
const belt: RecipeInput = { id: 10, name: "Belt", yieldsItem: BELT, yieldsQty: 1, reagents: [{ itemId: BAR, qty: 4 }, { itemId: THREAD, qty: 1 }] };
const helm: RecipeInput = { id: 11, name: "Helm", yieldsItem: HELM, yieldsQty: 1, reagents: [{ itemId: BAR, qty: 10 }] };

const markets = new Map<number, Market>([
  [BAR, m({ min: 100, market: 100, market7d: 100 })],
  [THREAD, m({ vendorBuy: 10 })],
  [BELT, m({ min: 1000, market7d: 1000, soldPerDay: 40, qty: 60 })], // ingreso 950, coste 410
  [HELM, m({ min: 1500, market7d: 1500, soldPerDay: 8, qty: 10 })], // ingreso 1425, coste 1000
]);
const inputs: RestockInput[] = [belt, helm].map((r) => ({ recipeId: r.id, yieldsQty: r.yieldsQty, result: craftEconomics(r, markets, new Map(), 0.05) }));

describe("restockPlan", () => {
  it("fabrica lo que venderías en los días elegidos con tu cuota y suma la lista de la compra", () => {
    const p = restockPlan(inputs, RESTOCK_DEFAULTS);
    // Belt: 40 × 2 días × 25% = 20; Helm: 8 × 2 × 25% = 4
    expect(p.lines.map((l) => [l.recipeId, l.crafts])).toEqual([
      [10, 20],
      [11, 4],
    ]);
    const bar = p.shopping.find((s) => s.itemId === BAR)!;
    expect(bar.qty).toBe(20 * 4 + 4 * 10);
    // Helm deja 425 − 142,5 de holgura para 10 barras → 128; Belt aguanta más. Manda el más ajustado.
    expect(bar.maxUnit).toBe(128);
    expect(p.shopping.find((s) => s.itemId === THREAD)).toMatchObject({ qty: 20, via: "vendor" });
    expect(p.cost).toBe(20 * 410 + 4 * 1000);
    expect(p.profit).toBe(20 * 540 + 4 * 425);
  });

  it("con presupuesto entra primero lo que más oro deja por hora de juego", () => {
    const p = restockPlan(inputs, RESTOCK_DEFAULTS, 5000);
    expect(p.lines).toHaveLength(1);
    expect(p.lines[0]).toMatchObject({ recipeId: 10, crafts: 12 });
    expect(p.cost).toBeLessThanOrEqual(5000);
  });

  it("descarta lo que no llega al margen mínimo o no tiene mercado", () => {
    const p = restockPlan(inputs, { ...RESTOCK_DEFAULTS, minMargin: 0.5 });
    expect(p.lines.map((l) => l.recipeId)).toEqual([10]);
    const dead = new Map(markets).set(BELT, m({ min: 1000, market7d: 1000, soldPerDay: 0, qty: 0 }));
    const q = restockPlan([{ recipeId: 10, yieldsQty: 1, result: craftEconomics(belt, dead, new Map(), 0.05) }], RESTOCK_DEFAULTS);
    expect(q.lines).toHaveLength(0);
  });

  it("no se pasa de la sesión de juego elegida", () => {
    // Belt: 30 s de comprar + 9 s por fabricación (fabricar y publicar). En 2 min caben 10.
    const p = restockPlan(inputs, { ...RESTOCK_DEFAULTS, maxMinutes: 2 });
    expect(p.lines).toEqual([expect.objectContaining({ recipeId: 10, crafts: 10 })]);
    expect(p.minutes).toBeLessThanOrEqual(2);
  });

  it("estima el oro por hora con los tiempos supuestos", () => {
    const p = restockPlan(inputs.slice(0, 1), RESTOCK_DEFAULTS);
    // 20 × 3 s + 20 × 6 s + 1 material de subasta × 30 s = 210 s
    expect(p.lines[0].minutes).toBeCloseTo(3.5);
    expect(p.lines[0].goldPerHour).toBe(Math.round(((20 * 540) / 3.5) * 60));
  });
});
