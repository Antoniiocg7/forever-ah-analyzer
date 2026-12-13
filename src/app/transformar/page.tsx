import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Hint } from "@/components/Hint";
import { HouseTabs } from "@/components/HouseTabs";
import { ItemIcon } from "@/components/ItemIcon";
import { Money } from "@/components/Money";
import { Loading, NoHousesNotice, NoRecipesNotice, SetupNotice } from "@/components/notices";
import { PageIntro } from "@/components/PageIntro";
import { isConfigured } from "@/lib/env";
import { pick, type Lang } from "@/lib/lang";
import { nameLang } from "@/lib/lang-server";
import { browserProfessions } from "@/lib/prefs";
import type { ItemInfo } from "@/lib/professions/queries";
import { economySettings, marketData, toRecipeInput, type RecipeRow } from "@/lib/professions/queries";
import { cachedProfessionSummaries, cachedRecipesFor } from "@/lib/professions/cached";
import { transformValue, type TransformResult } from "@/lib/professions/transform";
import { trackedHouses } from "@/lib/queries";

export default function Page({ searchParams }: PageProps<"/transformar">) {
  return (
    <div className="space-y-4">
      <PageIntro
        eyebrow="Fabricación"
        title="Transformar o vender"
        summary="¿Vendo el mineral o lo fundo? ¿La tela en bruto o en vendas? ¿La carne cruda o cocinada? Cada receta de un paso, comparando vender los materiales tal cual con fabricar y vender el resultado."
        steps={[
          "“Ya los tengo”: tus materiales valen lo que sacarías vendiéndolos (sin comisión), no 0. Sale arriba lo que más valor añade al transformarlo.",
          "“Los compro”: los materiales al precio de mercado actual. Sale arriba lo que deja beneficio comprando todo en la subasta.",
          "Fíjate en “máx./día”: cuántas fabricaciones absorbe el mercado al día. Si haces muchas más, tendrás que bajar el precio.",
          "Solo cuentan las recetas cuyo resultado se vende en la subasta (o a un vendedor). Comprueba que tienes la receta aprendida.",
        ]}
      />
      <Suspense fallback={<Loading />}>
        <Transforms searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

const str = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");
const MAX_ROWS = 60;

type Mode = "owned" | "bought";

async function Transforms({ searchParams }: Pick<PageProps<"/transformar">, "searchParams">) {
  await connection();
  if (!isConfigured()) return <SetupNotice />;
  const sp = await searchParams;
  const mode: Mode = str(sp.modo) === "compro" ? "bought" : "owned";

  const [houses, summaries, lang, fromBrowser] = await Promise.all([trackedHouses(), cachedProfessionSummaries(), nameLang(), browserProfessions()]);
  if (houses.length === 0) return <NoHousesNotice />;
  if (summaries.length === 0) return <NoRecipesNotice />;
  const house = houses.find((h) => String(h.id) === sp.house) ?? houses[0];
  const settings = await economySettings(house.faction, fromBrowser);

  const known = new Set(summaries.map((p) => p.slug));
  const asked = str(sp.prof)
    .split(",")
    .filter((s) => known.has(s));
  const selected = asked.length ? asked : settings.myProfessions.filter((s) => known.has(s));
  const professions = selected.length ? selected : [...known].slice(0, 1);

  const recipes = (await cachedRecipesFor(professions)).filter((r) => r.yields_item !== null && r.recipe_reagents.length > 0);
  const ids = new Set<number>();
  for (const r of recipes) {
    ids.add(r.yields_item!);
    for (const g of r.recipe_reagents) ids.add(g.item_id);
  }
  const { markets, info, updatedAt } = await marketData(house.id, [...ids]);

  const gainOf = (t: TransformResult) => (mode === "owned" ? t.gainOwned : t.gainBought);
  const all = recipes.map((r) => ({ row: r, t: transformValue(toRecipeInput(r), markets, settings.cut) }));
  const rows = all
    .filter(({ t }) => t.liquidity !== "none" && (gainOf(t) ?? 0) > 0)
    .sort((a, b) => (gainOf(b.t) ?? 0) - (gainOf(a.t) ?? 0))
    .slice(0, MAX_ROWS);

  const href = (over: Record<string, string | number | null>) => {
    const p = new URLSearchParams();
    const base: Record<string, string | number | null> = {
      house: house.id,
      modo: mode === "bought" ? "compro" : null,
      prof: asked.length ? asked.join(",") : null,
      ...over,
    };
    for (const [k, v] of Object.entries(base)) if (v !== null && v !== "") p.set(k, String(v));
    return `/transformar?${p}`;
  };
  const toggle = (slug: string) => {
    const next = professions.includes(slug) ? professions.filter((s) => s !== slug) : [...professions, slug];
    return href({ prof: next.length ? next.join(",") : null });
  };
  const names = new Map(summaries.map((p) => [p.slug, pick(p.name, p.name_es, lang) ?? p.name]));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="inline-flex rounded-full border border-line bg-surface p-1 text-sm" role="group" aria-label="Materiales">
          {(
            [
              ["owned", "Ya los tengo"],
              ["bought", "Los compro"],
            ] as const
          ).map(([m, label]) => (
            <Link
              key={m}
              href={href({ modo: m === "bought" ? "compro" : null })}
              aria-current={m === mode ? "page" : undefined}
              className={`rounded-full px-3.5 py-1.5 transition-colors ${m === mode ? "bg-surface-3 font-medium text-gold shadow-sm" : "text-muted hover:text-fg"}`}
            >
              {label}
            </Link>
          ))}
        </div>
        <Hint label="¿Qué cambia?">
          <b>Ya los tengo</b>: ganancia = vender el resultado − vender los materiales tal cual. Es el valor que añades fabricando.
          <br />
          <b>Los compro</b>: ganancia = vender el resultado − comprar los materiales al mercado actual. Es beneficio puro de comprar y fabricar.
          <br />
          En los dos se resta la comisión del {Math.round(settings.cut * 100)}% al vender. El depósito no se resta: se recupera al vender.
        </Hint>
      </div>

      <HouseTabs houses={houses} current={house.id} hrefFor={(id) => href({ house: id })} />

      <div className="scroller text-sm" role="group" aria-label="Profesiones">
        {[...summaries]
          .sort((a, b) => (names.get(a.slug) ?? "").localeCompare(names.get(b.slug) ?? ""))
          .map((p) => {
            const on = professions.includes(p.slug);
            return (
              <Link key={p.slug} href={toggle(p.slug)} className={on ? "chip chip-active" : "chip"} aria-pressed={on}>
                {on ? "✓ " : ""}
                {names.get(p.slug)}
              </Link>
            );
          })}
      </div>

      {rows.length === 0 ? (
        <div className="card py-10 text-center text-sm text-muted">Ninguna receta de estas profesiones gana valor al transformarla ahora mismo.</div>
      ) : (
        <section className="space-y-2">
          <p className="px-1 text-xs text-muted">
            <span className="font-medium text-fg">{rows.length} recetas que ganan</span> de {all.length}
            {updatedAt && ` · ${new Date(updatedAt).toLocaleString("es-ES", { timeZone: "Europe/Warsaw", dateStyle: "short", timeStyle: "short" })}`}
          </p>
          <ul className="list">
            {rows.map(({ row, t }) => (
              <li key={row.id}>
                <TransformRow row={row} t={t} info={info.get(row.yields_item!)} lang={lang} houseId={house.id} mode={mode} />
              </li>
            ))}
          </ul>
          <p className="px-1 text-[11px] leading-relaxed text-faint">
            Precio de venta: el menor entre el mínimo actual (sin cebos) y la mediana de 7 días. Ventas/día y “máx./día” son ESTIMACIONES.
            No encadena recetas: cada paso por separado (mineral → barra, barra → pieza) para ver dónde está el valor.
          </p>
        </section>
      )}
    </div>
  );
}

const LIQUIDITY = { high: "mucho mercado", ok: null, unknown: null, thin: "poco mercado", none: "sin mercado" } as const;

function TransformRow({ row, t, info, lang, houseId, mode }: { row: RecipeRow; t: TransformResult; info: ItemInfo | undefined; lang: Lang; houseId: number; mode: Mode }) {
  const gain = mode === "owned" ? t.gainOwned : t.gainBought;
  const input = mode === "owned" ? t.rawValue : t.buyCost;
  const base = input && input > 0 ? input : null;
  const badge = LIQUIDITY[t.liquidity];
  return (
    <Link href={`/item/${row.yields_item}?house=${houseId}`} className="row flex items-center justify-between gap-3 px-4 py-3">
      <div className="flex min-w-0 items-center gap-3">
        <ItemIcon src={info?.icon} quality={info?.quality} />
        <div className="min-w-0">
          <p className={`truncate font-medium q-${info?.quality ?? "COMMON"}`}>
            {pick(row.name_en, row.name_es, lang)}
            {row.yields_qty > 1 && <span className="ml-1 text-xs font-normal text-muted">×{row.yields_qty}</span>}
          </p>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
            <span>{pick(row.profession, row.profession_es, lang)}</span>
            {row.skill_req !== null && <span>· skill {row.skill_req}</span>}
            <span>
              · {mode === "owned" ? "en bruto" : "materiales"} <Money value={input} /> → <Money value={t.output} />
            </span>
            {t.craft.sellVia === "vendor" && <span>· al vendedor</span>}
            {t.craftsPerDay !== null && <span>· máx. {Math.round(t.craftsPerDay).toLocaleString("es-ES")}/día</span>}
            {badge && <span className={t.liquidity === "high" ? "text-good" : "text-bad"}>· {badge}</span>}
          </p>
        </div>
      </div>
      <div className="shrink-0 text-right">
        <p className="font-semibold text-good">
          +<Money value={gain} />
        </p>
        {base !== null && gain !== null && <p className="text-xs text-muted">+{Math.round((gain / base) * 100).toLocaleString("es-ES")}%</p>}
      </div>
    </Link>
  );
}
