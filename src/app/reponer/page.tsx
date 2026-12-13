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
import { pick } from "@/lib/lang";
import { nameLang } from "@/lib/lang-server";
import { formatMoney, parseMoney } from "@/lib/money";
import { browserProfessions } from "@/lib/prefs";
import { craftEconomics } from "@/lib/professions/craft";
import { economySettings, marketData, restockSettings, toRecipeInput } from "@/lib/professions/queries";
import { cachedProfessionSummaries, cachedRecipesFor } from "@/lib/professions/cached";
import { restockPlan } from "@/lib/professions/restock";
import { trackedHouses } from "@/lib/queries";

export default function Page({ searchParams }: PageProps<"/reponer">) {
  return (
    <div className="space-y-4">
      <PageIntro
        eyebrow="Fabricación"
        title="Qué fabricar hoy"
        summary="Lista de reposición: las recetas de tus profesiones que dejan beneficio, cuántas hacer para venderlas en un par de días, qué comprar y hasta qué precio."
        steps={[
          "Pon tu presupuesto, los minutos que quieres jugar y, si quieres, tu skill (solo entran recetas de ese nivel o menos). Comprueba que tienes cada receta aprendida.",
          "Compra la lista de la compra en la subasta sin pasar del “máx.”: por encima de ese precio la receta más ajustada deja de compensar.",
          "Fabrica y publica las cantidades indicadas. Son las que venderías en pocos días llevándote parte de las ventas, sin hundir el precio.",
          "“Oro/hora” compara el esfuerzo: beneficio frente a minutos de fabricar, publicar y comprar (tiempos supuestos y configurables).",
        ]}
      />
      <Suspense fallback={<Loading />}>
        <Restock searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

const str = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");

async function Restock({ searchParams }: Pick<PageProps<"/reponer">, "searchParams">) {
  await connection();
  if (!isConfigured()) return <SetupNotice />;
  const sp = await searchParams;

  const [houses, summaries, lang, fromBrowser, rsBase] = await Promise.all([trackedHouses(), cachedProfessionSummaries(), nameLang(), browserProfessions(), restockSettings()]);
  if (houses.length === 0) return <NoHousesNotice />;
  if (summaries.length === 0) return <NoRecipesNotice />;
  const house = houses.find((h) => String(h.id) === sp.house) ?? houses[0];
  const settings = await economySettings(house.faction, fromBrowser);

  const known = new Set(summaries.map((p) => p.slug));
  const asked = str(sp.prof)
    .split(",")
    .filter((s) => known.has(s));
  const professions = asked.length ? asked : settings.myProfessions.filter((s) => known.has(s));
  const budgetParam = str(sp.presupuesto);
  const budget = budgetParam ? parseMoney(budgetParam) : null;
  const skillParam = str(sp.skill);
  const maxSkill = skillParam && Number.isFinite(Number(skillParam)) ? Number(skillParam) : null;
  const minutesParam = str(sp.minutos);
  const minutes = Number(minutesParam);
  const rs = Number.isFinite(minutes) && minutes > 0 ? { ...rsBase, maxMinutes: Math.min(minutes, 600) } : rsBase;

  const recipes = (await cachedRecipesFor(professions)).filter(
    (r) => r.yields_item !== null && r.recipe_reagents.length > 0 && (maxSkill === null || (r.skill_req ?? 0) <= maxSkill),
  );
  const ids = new Set<number>();
  for (const r of recipes) {
    ids.add(r.yields_item!);
    for (const g of r.recipe_reagents) ids.add(g.item_id);
  }
  const { markets, info } = await marketData(house.id, [...ids]);
  const byId = new Map(recipes.map((r) => [r.id, r]));
  const plan = restockPlan(
    recipes.map((r) => ({ recipeId: r.id, yieldsQty: Number(r.yields_qty), result: craftEconomics(toRecipeInput(r), markets, new Map(), settings.cut) })),
    rs,
    budget,
  );
  const names = new Map(summaries.map((p) => [p.slug, pick(p.name, p.name_es, lang) ?? p.name]));

  const href = (over: Record<string, string | number | null>) => {
    const p = new URLSearchParams();
    const base: Record<string, string | number | null> = {
      house: house.id,
      prof: asked.length ? asked.join(",") : null,
      presupuesto: budgetParam || null,
      skill: skillParam || null,
      minutos: minutesParam || null,
      ...over,
    };
    for (const [k, v] of Object.entries(base)) if (v !== null && v !== "") p.set(k, String(v));
    return `/reponer?${p}`;
  };
  const toggle = (slug: string) => {
    const next = professions.includes(slug) ? professions.filter((s) => s !== slug) : [...professions, slug];
    return href({ prof: next.length ? next.join(",") : null });
  };
  const hours = plan.minutes / 60;

  return (
    <div className="space-y-5">
      <form action="/reponer" className="flex flex-wrap items-end gap-2">
        <input type="hidden" name="house" value={house.id} />
        {asked.length > 0 && <input type="hidden" name="prof" value={asked.join(",")} />}
        <label className="min-w-32 flex-1 text-xs text-muted">
          Presupuesto
          <input name="presupuesto" defaultValue={budgetParam} className="input mt-1" placeholder="Sin límite (p. ej. 60g)" aria-label="Presupuesto" />
        </label>
        <label className="w-28 text-xs text-muted">
          Skill máx.
          <input name="skill" defaultValue={skillParam} type="number" min={1} max={300} inputMode="numeric" className="input mt-1" placeholder="300" aria-label="Skill máxima" />
        </label>
        <label className="w-28 text-xs text-muted">
          Minutos
          <input name="minutos" defaultValue={minutesParam} type="number" min={5} max={600} inputMode="numeric" className="input mt-1" placeholder={String(rsBase.maxMinutes)} aria-label="Minutos de juego" />
        </label>
        <button className="btn shrink-0">Calcular</button>
      </form>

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

      {plan.lines.length === 0 ? (
        <div className="card py-10 text-center text-sm text-muted">
          {budget !== null && budget < 10000
            ? "Con ese presupuesto no llega para ninguna receta rentable."
            : "Ninguna receta de estas profesiones deja ahora un margen suficiente con mercado para venderla."}
        </div>
      ) : (
        <>
          <section className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat label="Inviertes" value={<Money value={plan.cost} />} />
            <Stat label="Ganas (estimado)" value={<Money value={plan.profit} className="text-good" />} />
            <Stat label="Tiempo de juego" value={hours >= 1 ? `${hours.toLocaleString("es-ES", { maximumFractionDigits: 1 })} h` : `${Math.ceil(plan.minutes)} min`} />
            <Stat label="Oro por hora" value={<Money value={plan.minutes > 0 ? Math.round((plan.profit / plan.minutes) * 60) : null} />} />
          </section>

          <section className="space-y-2">
            <h2 className="eyebrow flex items-center gap-1 px-1">
              Qué fabricar
              <Hint label="Cómo se calcula">
                Cantidad: lo que venderías en {rs.sellDays} días llevándote el {Math.round(rs.share * 100)}% de las ventas diarias estimadas. Solo recetas
                que dejan al menos un {Math.round(rs.minMargin * 100)}% de lo que cobras, tras la comisión del {Math.round(settings.cut * 100)}%.
                Entra primero lo que más oro deja por hora de juego, hasta llenar {rs.maxMinutes} minutos o el presupuesto. Ajustes en <code>settings.restock</code>.
              </Hint>
            </h2>
            <ul className="list">
              {plan.lines.map((l) => {
                const r = byId.get(l.recipeId)!;
                const item = info.get(r.yields_item!);
                return (
                  <li key={l.recipeId}>
                    <Link href={`/item/${r.yields_item}?house=${house.id}`} className="row flex items-center justify-between gap-3 px-4 py-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <ItemIcon src={item?.icon} quality={item?.quality} />
                        <div className="min-w-0">
                          <p className={`truncate font-medium q-${item?.quality ?? "COMMON"}`}>
                            <span className="font-mono text-gold">{l.crafts}×</span> {pick(r.name_en, r.name_es, lang)}
                          </p>
                          <p className="mt-1 flex flex-wrap gap-x-2 text-xs text-muted">
                            <span>{pick(r.profession, r.profession_es, lang)}</span>
                            {r.skill_req !== null && <span>· skill {r.skill_req}</span>}
                            <span>
                              · cuesta <Money value={l.cost} />
                            </span>
                            <span>
                              · <Money value={l.goldPerHour} />
                              /h
                            </span>
                          </p>
                        </div>
                      </div>
                      <p className="shrink-0 font-semibold text-good">
                        +<Money value={l.profit} />
                      </p>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>

          <section className="space-y-2">
            <h2 className="eyebrow flex items-center gap-1 px-1">
              Lista de la compra
              <Hint label="Precio máximo">
                <b>Ref.</b>: precio de mercado actual (o del vendedor). <b>Máx.</b>: lo más que puedes pagar por unidad para que la receta más ajustada que
                lo usa siga dejando el margen mínimo. Si en la subasta está más caro, salta esa receta.
              </Hint>
            </h2>
            <ul className="list">
              {plan.shopping.map((s) => {
                const item = info.get(s.itemId);
                return (
                  <li key={s.itemId}>
                    <Link href={`/item/${s.itemId}?house=${house.id}`} className="row flex items-center justify-between gap-3 px-4 py-2.5">
                      <div className="flex min-w-0 items-center gap-3">
                        <ItemIcon src={item?.icon} quality={item?.quality} size={28} />
                        <p className={`truncate text-sm q-${item?.quality ?? "COMMON"}`}>
                          <span className="font-mono">{s.qty.toLocaleString("es-ES")}×</span> {pick(item?.name, item?.nameEs, lang) ?? `#${s.itemId}`}
                        </p>
                      </div>
                      <p className="shrink-0 text-right text-xs text-muted">
                        {s.via === "vendor" ? (
                          <>vendedor · {formatMoney(s.unit)}</>
                        ) : (
                          <>
                            ref. {formatMoney(s.unit)} · <b className="text-fg">máx. {formatMoney(s.maxUnit)}</b>
                          </>
                        )}
                      </p>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
          <p className="px-1 text-[11px] leading-relaxed text-faint">
            Ventas/día son ESTIMACIONES. Tiempos supuestos: {rs.craftSeconds} s por fabricación, {rs.postSeconds} s por subasta publicada y {rs.buySeconds} s por
            material distinto que compras. No sabe qué recetas tienes aprendidas.
          </p>
        </>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="card px-3 py-2.5">
      <p className="text-[11px] text-muted">{label}</p>
      <p className="mt-0.5 font-mono text-base font-semibold">{value}</p>
    </div>
  );
}
