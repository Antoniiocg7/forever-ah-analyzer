import type { CraftResult } from "./craft";

/**
 * SUPUESTOS configurables (settings.restock). No son datos de WoW Forever confirmados: son tiempos
 * de juego aproximados para comparar el esfuerzo entre recetas.
 */
export type RestockSettings = {
  /** Días que quieres tardar en vender lo fabricado. */
  sellDays: number;
  /** Parte de las ventas diarias del producto que te llevarías tú. */
  share: number;
  /** Margen mínimo sobre lo que cobras al vender para que una receta entre en la lista. */
  minMargin: number;
  /** Segundos por fabricación (lanzar la receta). */
  craftSeconds: number;
  /** Segundos por publicar una subasta. */
  postSeconds: number;
  /** Segundos por comprar un material distinto en la subasta (buscar y comprar). */
  buySeconds: number;
  /** Duración de la sesión de juego que quieres dedicar (minutos). */
  maxMinutes: number;
};

export const RESTOCK_DEFAULTS: RestockSettings = { sellDays: 2, share: 0.25, minMargin: 0.1, craftSeconds: 3, postSeconds: 6, buySeconds: 30, maxMinutes: 60 };

/** Una receta que aporta menos de esta parte del beneficio total no sale en la lista. */
const MIN_LINE_SHARE = 0.02;

export type RestockInput = { recipeId: number; yieldsQty: number; result: CraftResult };

export type RestockLine = {
  recipeId: number;
  crafts: number;
  units: number;
  cost: number;
  profit: number;
  /** Minutos de juego estimados (fabricar + publicar + comprar sus materiales). */
  minutes: number;
  goldPerHour: number;
};

export type ShoppingLine = {
  itemId: number;
  qty: number;
  /** Precio de referencia (mercado actual o vendedor). */
  unit: number;
  via: "ah" | "vendor";
  /** Lo más que puedes pagar por unidad sin que ninguna receta que lo usa baje del margen mínimo. */
  maxUnit: number;
};

export type RestockPlan = { lines: RestockLine[]; shopping: ShoppingLine[]; cost: number; profit: number; minutes: number };

/**
 * Qué fabricar para reponer la subasta y qué comprar para ello.
 * - Por receta: tantas fabricaciones como unidades venderías en `sellDays` con tu `share` de las ventas.
 * - Solo recetas con beneficio ≥ minMargin × ingreso, que se venden en la subasta y con mercado.
 * - Entra primero lo que más oro deja por hora de juego, hasta agotar el presupuesto o la sesión
 *   (`maxMinutes`). Así no propone miles de fabricaciones baratas que no compensan el tiempo.
 * - Materiales: precio de referencia y precio máximo (el que agota el margen de la receta más ajustada).
 */
export function restockPlan(inputs: RestockInput[], s: RestockSettings, budget: number | null = null): RestockPlan {
  const candidates = inputs
    .filter(({ result: r }) => r.sellVia === "ah" && r.cost !== null && r.cost > 0 && r.profit !== null && r.revenue !== null)
    .filter(({ result: r }) => r.profit! >= s.minMargin * r.revenue! && (r.liquidity === "high" || r.liquidity === "ok"))
    .map((x) => ({ ...x, units: Math.floor((x.result.product?.soldPerDay ?? 0) * s.sellDays * s.share) }))
    .filter((x) => x.units >= x.yieldsQty)
    .map((x) => {
      const perCraft = s.craftSeconds + x.yieldsQty * s.postSeconds;
      const fixed = x.result.lines.filter((l) => l.acquire?.via === "ah").length * s.buySeconds;
      const crafts = Math.floor(x.units / x.yieldsQty);
      const seconds = fixed + crafts * perCraft;
      return { ...x, perCraft, fixed, crafts, rate: seconds > 0 ? (crafts * x.result.profit!) / seconds : 0 };
    })
    .sort((a, b) => b.rate - a.rate);

  let left = budget ?? Infinity;
  let secondsLeft = s.maxMinutes * 60;
  const lines: RestockLine[] = [];
  const shopping = new Map<number, ShoppingLine>();
  for (const { recipeId, yieldsQty, result: r, crafts: wanted, perCraft, fixed } of candidates) {
    const crafts = Math.min(wanted, Math.floor(left / r.cost!), Math.floor((secondsLeft - fixed) / perCraft));
    if (crafts <= 0) continue;
    left -= crafts * r.cost!;
    const seconds = fixed + crafts * perCraft;
    secondsLeft -= seconds;

    const slack = r.profit! - s.minMargin * r.revenue!;
    for (const l of r.lines) {
      if (!l.acquire || l.acquire.via === "craft") continue;
      const maxUnit = Math.floor(l.acquire.unit + slack / l.qty);
      const prev = shopping.get(l.itemId);
      if (prev) {
        prev.qty += l.qty * crafts;
        prev.maxUnit = Math.min(prev.maxUnit, maxUnit);
      } else {
        shopping.set(l.itemId, { itemId: l.itemId, qty: l.qty * crafts, unit: l.acquire.unit, via: l.acquire.via, maxUnit });
      }
    }
    const profit = crafts * r.profit!;
    const minutes = seconds / 60;
    lines.push({ recipeId, crafts, units: crafts * yieldsQty, cost: crafts * r.cost!, profit, minutes, goldPerHour: minutes > 0 ? Math.round((profit / minutes) * 60) : 0 });
  }
  // Las migajas (1 fabricación de 30 cobres para rellenar el presupuesto) no merecen una línea.
  const total = lines.reduce((t, l) => t + l.profit, 0);
  const kept = lines.filter((l) => l.profit >= total * MIN_LINE_SHARE);
  const dropped = new Set(lines.filter((l) => !kept.includes(l)).map((l) => l.recipeId));
  if (dropped.size) {
    for (const { recipeId, result: r } of candidates) {
      if (!dropped.has(recipeId)) continue;
      const crafts = lines.find((l) => l.recipeId === recipeId)!.crafts;
      for (const l of r.lines) {
        const line = shopping.get(l.itemId);
        if (!line) continue;
        line.qty -= l.qty * crafts;
        if (line.qty <= 0) shopping.delete(l.itemId);
      }
    }
  }
  return {
    lines: kept,
    shopping: [...shopping.values()].sort((a, b) => b.qty * b.unit - a.qty * a.unit),
    cost: kept.reduce((t, l) => t + l.cost, 0),
    profit: kept.reduce((t, l) => t + l.profit, 0),
    minutes: kept.reduce((t, l) => t + l.minutes, 0),
  };
}
