import { buyPrice, craftEconomics, sellPrice, type CraftResult, type Liquidity, type Market, type RecipeInput } from "./craft";

/**
 * Lo que vale una unidad de material que YA tienes: lo que sacarías vendiéndola (coste de oportunidad),
 * no 0. Si es de vendedor (Salt, Coarse Thread…) vale lo que cuesta volver a comprarla.
 */
export function ownedValue(m: Market | undefined, ahCut: number): number | null {
  const buy = buyPrice(m);
  if (buy?.via === "vendor") return buy.unit;
  const ah = sellPrice(m);
  const ahNet = ah === null ? null : Math.round(ah * (1 - ahCut));
  const vendor = m?.vendorSell ?? null;
  if (ahNet === null) return vendor;
  return vendor !== null && vendor > ahNet ? vendor : ahNet;
}

export type TransformResult = {
  recipe: RecipeInput;
  craft: CraftResult;
  /** Lo que sacas vendiendo los materiales tal cual (por fabricación). null = algún material sin precio. */
  rawValue: number | null;
  /** Lo que cuesta comprar los materiales (por fabricación). */
  buyCost: number | null;
  /** Lo que sacas vendiendo el resultado (por fabricación), ya sin comisión. */
  output: number | null;
  /** Ganancia de fabricar si ya tienes los materiales: output − rawValue. */
  gainOwned: number | null;
  /** Ganancia de fabricar comprando los materiales: output − buyCost. */
  gainBought: number | null;
  liquidity: Liquidity;
  /** Fabricaciones al día que el mercado absorbe (ventas estimadas del resultado / unidades por fabricación). */
  craftsPerDay: number | null;
};

/**
 * ¿Transformar o vender en bruto? Para una receta de un paso (fundir mineral, hacer vendas, cocinar…)
 * compara vender los materiales con fabricar y vender el resultado. No encadena recetas: cada paso por
 * separado, para ver dónde está el valor añadido.
 */
export function transformValue(recipe: RecipeInput, markets: ReadonlyMap<number, Market>, ahCut: number): TransformResult {
  const craft = craftEconomics(recipe, markets, new Map(), ahCut);
  let rawValue: number | null = 0;
  for (const g of recipe.reagents) {
    const unit = ownedValue(markets.get(g.itemId), ahCut);
    if (unit === null) {
      rawValue = null;
      break;
    }
    rawValue += Math.round(unit * g.qty);
  }
  const output = craft.revenue;
  const sold = craft.product?.soldPerDay ?? null;
  return {
    recipe,
    craft,
    rawValue,
    buyCost: craft.cost,
    output,
    gainOwned: output !== null && rawValue !== null ? output - rawValue : null,
    gainBought: craft.profit,
    liquidity: craft.liquidity,
    craftsPerDay: sold !== null && recipe.yieldsQty > 0 ? sold / recipe.yieldsQty : null,
  };
}
