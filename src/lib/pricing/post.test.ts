import { describe, expect, it } from "vitest";
import type { LedgerRow } from "../ledger-stats";
import { openAuctions, suggestPost, undercutStatus } from "./post";

describe("suggestPost", () => {
  it("1 cobre por debajo del más barato", () => {
    expect(suggestPost({ min: 500, realMin: null, market7d: 520 })).toEqual({ kind: "undercut", price: 499 });
  });
  it("ignora el cebo y rebaja el primer precio con volumen", () => {
    expect(suggestPost({ min: 100, realMin: 500, market7d: 520 })).toEqual({ kind: "bait", price: 499 });
  });
  it("si nadie vende, al precio normal", () => {
    expect(suggestPost({ min: null, realMin: null, market7d: 800 })).toEqual({ kind: "alone", price: 800 });
  });
  it("avisa si el mercado está hundido", () => {
    expect(suggestPost({ min: 300, realMin: null, market7d: 500 })).toEqual({ kind: "dumped", price: 299, normal: 500 });
  });
  it("sin datos, nada", () => {
    expect(suggestPost(undefined)).toEqual({ kind: "unknown" });
  });
});

const row = (kind: LedgerRow["kind"], at: string, qty: number, price = 0, item_id = 1): LedgerRow => ({ at, kind, item_id, name: "X", qty, price, cut: 0, deposit: 0 });
const now = new Date("2026-12-13T12:00:00Z");

describe("openAuctions", () => {
  it("resta ventas, cancelaciones y caducadas de las publicaciones, empezando por la más antigua", () => {
    const open = openAuctions(
      [
        row("post", "2026-12-13T08:00:00Z", 20, 2000),
        row("post", "2026-12-13T09:00:00Z", 10, 1100),
        row("sale", "2026-12-13T10:00:00Z", 15),
        row("cancel", "2026-12-13T11:00:00Z", 5),
      ],
      now,
    );
    expect(open).toEqual([{ itemId: 1, name: "X", qty: 10, unitPrice: 110, at: "2026-12-13T09:00:00Z" }]);
  });
  it("olvida lo publicado hace más de 24 h", () => {
    expect(openAuctions([row("post", "2026-12-10T08:00:00Z", 5, 500)], now)).toEqual([]);
  });
});

describe("undercutStatus", () => {
  const a = { itemId: 1, name: "X", qty: 5, unitPrice: 500, at: "" };
  it("sigues siendo el más barato", () => {
    expect(undercutStatus(a, { min: 500, realMin: null, market7d: 500 })).toEqual({ kind: "cheapest" });
  });
  it("te han rebajado: propone el nuevo precio", () => {
    expect(undercutStatus(a, { min: 480, realMin: null, market7d: 500 })).toEqual({ kind: "undercut", currentMin: 480, suggestion: { kind: "undercut", price: 479 } });
  });
  it("un cebo no cuenta como rebaja", () => {
    expect(undercutStatus(a, { min: 100, realMin: 520, market7d: 500 })).toEqual({ kind: "cheapest" });
  });
});
