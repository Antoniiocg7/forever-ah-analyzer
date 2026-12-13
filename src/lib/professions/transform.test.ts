import { describe, expect, it } from "vitest";
import type { Market, RecipeInput } from "./craft";
import { ownedValue, transformValue } from "./transform";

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

const ORE = 1;
const BAR = 2;
const SALT = 3;
const smelt: RecipeInput = { id: 1, name: "Smelt", yieldsItem: BAR, yieldsQty: 1, reagents: [{ itemId: ORE, qty: 1 }] };

describe("ownedValue", () => {
  it("un material tuyo vale lo que sacarías vendiéndolo, sin comisión", () => {
    expect(ownedValue(m({ min: 100, market: 105, market7d: 110 }), 0.05)).toBe(95);
  });
  it("ignora el cebo y usa el primer precio con volumen", () => {
    expect(ownedValue(m({ min: 10, realMin: 100, market7d: 120 }), 0.05)).toBe(95);
  });
  it("si el vendedor paga más, vale eso", () => {
    expect(ownedValue(m({ min: 10, market7d: 12, vendorSell: 50 }), 0.05)).toBe(50);
  });
  it("un material de vendedor vale lo que cuesta volver a comprarlo", () => {
    expect(ownedValue(m({ vendorBuy: 40, vendorSell: 10 }), 0.05)).toBe(40);
  });
  it("sin precio ni vendedor: desconocido", () => {
    expect(ownedValue(undefined, 0.05)).toBeNull();
  });
});

describe("transformValue", () => {
  it("compara vender el mineral con fundirlo, con y sin comprarlo", () => {
    const markets = new Map([
      [ORE, m({ min: 100, market: 110, market7d: 100 })],
      [BAR, m({ min: 300, market: 310, market7d: 320, soldPerDay: 40 })],
    ]);
    const r = transformValue(smelt, markets, 0.05);
    expect(r.rawValue).toBe(95); // vender el mineral: 100 − 5%
    expect(r.output).toBe(285); // vender la barra: 300 − 5%
    expect(r.gainOwned).toBe(190);
    expect(r.buyCost).toBe(110); // comprarlo al mercado actual (p15)
    expect(r.gainBought).toBe(175);
    expect(r.craftsPerDay).toBe(40);
  });

  it("si un material no tiene precio, no inventa la ganancia", () => {
    const markets = new Map([[BAR, m({ min: 300, market7d: 300 })]]);
    const r = transformValue(smelt, markets, 0.05);
    expect(r.rawValue).toBeNull();
    expect(r.gainOwned).toBeNull();
  });

  it("los materiales de vendedor cuentan a su precio de compra", () => {
    const cure: RecipeInput = { id: 2, name: "Cure", yieldsItem: BAR, yieldsQty: 2, reagents: [{ itemId: ORE, qty: 1 }, { itemId: SALT, qty: 1 }] };
    const markets = new Map([
      [ORE, m({ min: 100, market: 100, market7d: 100 })],
      [SALT, m({ vendorBuy: 50, vendorSell: 12 })],
      [BAR, m({ min: 200, market7d: 200, soldPerDay: 30 })],
    ]);
    const r = transformValue(cure, markets, 0.05);
    expect(r.rawValue).toBe(145);
    expect(r.output).toBe(380);
    expect(r.craftsPerDay).toBe(15);
  });
});
