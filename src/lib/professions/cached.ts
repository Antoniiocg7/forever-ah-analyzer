import { cacheLife, cacheTag } from "next/cache";
import { professionSummaries, recipesFor, type ProfessionSummary, type RecipeRow } from "./queries";

/*
 * Versiones con caché para las páginas (Next.js). Las recetas solo cambian al ejecutar sync-recipes
 * o al corregir una skill (que invalida la etiqueta "recipes"). Van aparte porque `cacheLife` solo
 * funciona dentro de Next: los scripts (ingesta, alertas) usan las de queries.ts.
 */

export async function cachedProfessionSummaries(): Promise<ProfessionSummary[]> {
  "use cache";
  cacheLife("hours");
  cacheTag("recipes");
  return professionSummaries();
}

export async function cachedRecipesFor(slugs: string[]): Promise<RecipeRow[]> {
  "use cache";
  cacheLife("hours");
  cacheTag("recipes");
  return recipesFor(slugs);
}
