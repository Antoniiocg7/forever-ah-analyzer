/**
 * Oportunidades ya calculadas, para reutilizarlas en Chollos, Qué fabricar e Inicio.
 * Solo junta funciones que ya existían (scoreDeal, craftEconomics, restockPlan): no cambia ningún cálculo.
 */
import { dealSettings, flipCandidates } from "@/lib/deals-queries";
import { scoreDeal, type Deal } from "@/lib/pricing/deals";
import { craftEconomics, type CraftResult } from "@/lib/professions/craft";
import { cachedRecipesFor } from "@/lib/professions/cached";
import { economySettings, marketData, restockSettings, toRecipeInput, type RecipeRow } from "@/lib/professions/queries";
import { restockPlan } from "@/lib/professions/restock";
import type { LatestPriceRow } from "@/lib/supabase";

export type Flip = { r: LatestPriceRow; deal: Deal };

/** Los 40 chollos de «Comprar y revender» que más dejan en total. */
export async function topFlips(houseId: number, faction: string) {
  const settings = await dealSettings(faction);
  const rows = (await flipCandidates(houseId, settings))
    .map((r) => ({
      r,
      deal: scoreDeal(
        { min: r.min_buyout, market7d: r.market_7d, soldPerDay: r.sold_per_day, qty: r.qty, vendorSell: r.vendor_sell, dealUnits: r.deal_units, dealCost: r.deal_cost },
        settings,
      ),
    }))
    .filter((x): x is Flip => x.deal !== null)
    .sort((a, b) => b.deal.depthProfit - a.deal.depthProfit)
    .slice(0, 40);
  return { rows, settings };
}

/** Lista de reposición de «Qué fabricar hoy» con las profesiones, presupuesto, skill y minutos dados. */
export async function restockFor(
  house: { id: number; faction: string },
  opts: { browserProfessions: string[] | null; professions?: string[]; budget?: number | null; maxSkill?: number | null; minutes?: number | null },
) {
  const [rsBase, settings] = await Promise.all([restockSettings(), economySettings(house.faction, opts.browserProfessions)]);
  const professions = opts.professions?.length ? opts.professions : settings.myProfessions;
  const minutes = opts.minutes ?? NaN;
  const rs = Number.isFinite(minutes) && minutes > 0 ? { ...rsBase, maxMinutes: Math.min(minutes, 600) } : rsBase;
  const maxSkill = opts.maxSkill ?? null;

  const recipes = (await cachedRecipesFor(professions)).filter(
    (r) => r.yields_item !== null && r.recipe_reagents.length > 0 && (maxSkill === null || (r.skill_req ?? 0) <= maxSkill),
  );
  const ids = new Set<number>();
  for (const r of recipes) {
    ids.add(r.yields_item!);
    for (const g of r.recipe_reagents) ids.add(g.item_id);
  }
  const { markets, info } = await marketData(house.id, [...ids]);
  const results = new Map<number, CraftResult>(recipes.map((r) => [r.id, craftEconomics(toRecipeInput(r), markets, new Map(), settings.cut)]));
  const plan = restockPlan(
    recipes.map((r) => ({ recipeId: r.id, yieldsQty: Number(r.yields_qty), result: results.get(r.id)! })),
    rs,
    opts.budget ?? null,
  );
  const byId = new Map<number, RecipeRow>(recipes.map((r) => [r.id, r]));
  return { plan, info, byId, results, rs, rsBase, professions, settings };
}
