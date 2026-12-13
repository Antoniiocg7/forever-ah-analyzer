import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { AutoSubmitForm } from "@/components/AutoSubmitForm";
import { GameContextBanner } from "@/components/GameContextBanner";
import { Hint } from "@/components/Hint";
import { HouseTabs } from "@/components/HouseTabs";
import { Money } from "@/components/Money";
import { Loading, NoHousesNotice, SetupNotice } from "@/components/notices";
import { PageIntro } from "@/components/PageIntro";
import { isConfigured } from "@/lib/env";
import { pick, type Lang } from "@/lib/lang";
import { nameLang } from "@/lib/lang-server";
import { formatMoney, parseMoney } from "@/lib/money";
import { ACTIVITY_CLASS, ACTIVITY_LABEL, type Activity } from "@/lib/pricing/activity";
import {
  hoursSinceLastIngest,
  ITEM_CLASSES,
  itemClassNames,
  marketSparks,
  PAGE_SIZE,
  PRICE_SORTS,
  searchPrices,
  trackedHouses,
  type PriceSort,
} from "@/lib/queries";
import type { LatestPriceRow } from "@/lib/supabase";
import { PriceDelta } from "@/components/PriceDelta";
import { ItemTable, ItemTableRow, type Column } from "@/components/ItemTable";
import { Sparkline } from "@/components/Sparkline";

/** Búsquedas rápidas para Minería, Herrería y First Aid. */
const QUICK: { term: string; tip: string }[] = [
  { term: "Ore", tip: "Minerales (Copper Ore, Iron Ore…)" },
  { term: "Bar", tip: "Barras fundidas (Copper Bar, Thorium Bar…)" },
  { term: "Stone", tip: "Piedras de minería (Rough Stone, Solid Stone…)" },
  { term: "Cloth", tip: "Telas para vendas y sastrería (Linen Cloth, Runecloth…)" },
  { term: "Bandage", tip: "Vendas de primeros auxilios" },
];
const ACTIVITIES: Activity[] = ["high", "normal", "low"];

export default function Page({ searchParams }: PageProps<"/precios">) {
  return (
    <div className="space-y-4">
      <PageIntro
        eyebrow="Casa de subastas"
        title="Precios"
        summary="Busca cualquier objeto de la subasta: cuánto cuesta ahora, cuánto suele costar y cuánto se vende al día."
        steps={[
          "Escribe un nombre (en inglés o español) o pulsa un atajo, como Ore o Cloth.",
          "Ordena y filtra la lista: más vendidos, más baratos, los que están por debajo de su precio habitual…",
          "El precio dorado es el más barato ahora; debajo, su precio normal de la semana. Verde = más barato de lo normal, rojo = más caro.",
          "Toca un objeto para ver su gráfica, en qué recetas se usa y crear un aviso de precio.",
        ]}
        actions={
          <Link href="/vendidos" className="btn-ghost text-sm" title="Ranking de los objetos que más unidades venden al día">
            Más vendidos →
          </Link>
        }
      />
      <Suspense fallback={<Loading />}>
        <Explorer searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

const str = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");

async function Explorer({ searchParams }: Pick<PageProps<"/precios">, "searchParams">) {
  await connection();
  if (!isConfigured()) return <SetupNotice />;

  const sp = await searchParams;
  const q = str(sp.q);
  const sort: PriceSort = str(sp.sort) in PRICE_SORTS ? (str(sp.sort) as PriceSort) : "sold";
  const cls = (ITEM_CLASSES as readonly string[]).includes(str(sp.tipo)) ? str(sp.tipo) : "";
  const activity = (ACTIVITIES as string[]).includes(str(sp.mercado)) ? (str(sp.mercado) as Activity) : undefined;
  const minPrice = parseMoney(str(sp.desde));
  const maxPrice = parseMoney(str(sp.hasta));
  const page = Math.max(0, Math.floor(Number(str(sp.pagina)) || 0));

  const houses = await trackedHouses();
  if (houses.length === 0) return <NoHousesNotice />;
  const house = houses.find((h) => String(h.id) === sp.house) ?? houses[0];
  const lang = await nameLang();
  const [result, staleHours, classNames] = await Promise.all([
    searchPrices(house.id, { q, sort, cls, activity, minPrice, maxPrice, page, lang }),
    hoursSinceLastIngest(),
    itemClassNames(),
  ]);
  const hasMore = result.length > PAGE_SIZE;
  const rows = result.slice(0, PAGE_SIZE);
  const sparks = await marketSparks(house.id, rows.map((r) => r.item_id));
  const updated = rows[0]?.fetched_at;
  const filtersOn = Boolean(cls || activity || minPrice || maxPrice);

  const params = (over: Record<string, string | number | null>) => {
    const p = new URLSearchParams();
    const base: Record<string, string | number | null> = {
      house: house.id,
      q,
      sort: sort === "sold" ? null : sort,
      tipo: cls || null,
      mercado: activity ?? null,
      desde: str(sp.desde) || null,
      hasta: str(sp.hasta) || null,
      pagina: null,
      ...over,
    };
    for (const [k, v] of Object.entries(base)) if (v !== null && v !== "") p.set(k, String(v));
    return `/precios?${p}`;
  };
  const chip = (active: boolean) => (active ? "chip chip-active" : "chip");

  return (
    <div className="space-y-5">
      <Suspense>
        <GameContextBanner compact />
      </Suspense>

      <AutoSubmitForm action="/precios" className="card space-y-4" role="search">
        <input type="hidden" name="house" value={house.id} />
        <div className="flex gap-2">
          <div className="relative flex-1">
            <svg viewBox="0 0 24 24" className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-faint" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" strokeLinecap="round" />
            </svg>
            <input className="input pl-9" type="search" name="q" defaultValue={q} placeholder="Nombre o ID del objeto" enterKeyHint="search" aria-label="Buscar objeto" />
          </div>
          <button className="btn shrink-0">Buscar</button>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <label className="text-xs font-medium text-muted">
            Ordenar por
            <select name="sort" defaultValue={sort} className="input mt-1.5 text-sm">
              {(Object.keys(PRICE_SORTS) as PriceSort[]).map((s) => (
                <option key={s} value={s}>
                  {PRICE_SORTS[s]}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-medium text-muted">
            Tipo de objeto
            <select name="tipo" defaultValue={cls} className="input mt-1.5 text-sm">
              <option value="">Todos</option>
              {ITEM_CLASSES.map((c) => (
                <option key={c} value={c}>
                  {classNames.get(c) ?? c}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-medium text-muted">
            <span className="flex items-center gap-1">
              Cuánto se vende
              <Hint label="¿Qué es mucho o poco mercado?">
                <b>Mucho mercado</b>: se vende muchísimo o rota más de la mitad de lo que hay en venta cada día; lo venderás rápido.{" "}
                <b>Poco mercado</b>: menos de 5 ventas al día; puedes tardar en venderlo. Las ventas son una estimación.
              </Hint>
            </span>
            <select name="mercado" defaultValue={activity ?? ""} className="input mt-1.5 text-sm">
              <option value="">Todos</option>
              {ACTIVITIES.map((a) => (
                <option key={a} value={a}>
                  {ACTIVITY_LABEL[a][0].toUpperCase() + ACTIVITY_LABEL[a].slice(1)}
                </option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-2 text-xs font-medium text-muted">
            <label>
              Precio mín.
              <input name="desde" defaultValue={str(sp.desde)} placeholder="1g" className="input mt-1.5 px-2.5 text-sm" aria-label="Precio mínimo por unidad (p. ej. 1g 20s)" />
            </label>
            <label>
              Precio máx.
              <input name="hasta" defaultValue={str(sp.hasta)} placeholder="50g" className="input mt-1.5 px-2.5 text-sm" aria-label="Precio máximo por unidad (p. ej. 50g)" />
            </label>
          </div>
        </div>
        <p className="text-xs text-faint">Los desplegables se aplican solos; los precios, al pulsar Enter o Buscar.</p>
      </AutoSubmitForm>

      <div className="scroller text-sm">
        <span className="eyebrow shrink-0">Atajos</span>
        {QUICK.map(({ term, tip }) => (
          <Link key={term} href={params({ q: q === term ? "" : term })} className={chip(q === term)} title={q === term ? "Quitar esta búsqueda" : `Buscar: ${tip}`}>
            {term}
            {q === term && <span aria-hidden>✕</span>}
          </Link>
        ))}
        {filtersOn && (
          <Link href={params({ tipo: null, mercado: null, desde: null, hasta: null })} className="chip border-bad/50 text-bad hover:text-bad">
            Quitar filtros ✕
          </Link>
        )}
      </div>

      {staleHours !== null && staleHours > 2.5 && (
        <p className="card border-bad/40 text-sm text-bad">
          La última descarga de precios fue hace {Math.round(staleHours)} h: no están al día. Revisa el disparador horario (README, “Ingesta
          horaria”).
        </p>
      )}

      <HouseTabs houses={houses} current={house.id} hrefFor={(id) => params({ house: id })} />

      {rows.length === 0 ? (
        <div className="card flex flex-col items-center gap-2 py-10 text-center">
          <svg viewBox="0 0 24 24" className="h-8 w-8 text-faint" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" strokeLinecap="round" />
          </svg>
          <p className="max-w-sm text-sm text-muted">
            {q || filtersOn
              ? "Nada en venta con esa búsqueda y esos filtros."
              : sort === "deals"
                ? "Ahora mismo nada está claramente por debajo de su precio habitual (al menos un 10% y con mercado de 1g o más)."
                : sort === "rising" || sort === "falling"
                  ? "La tendencia semanal necesita al menos 3 días de datos."
                  : "Aún no hay datos de esta casa."}
          </p>
          {q && <p className="max-w-sm text-xs text-muted">Busca por el nombre en inglés o en español (p. ej. «Mithril Bar») o por el ID del objeto.</p>}
          <div className="mt-2 flex flex-wrap justify-center gap-2">
            {(q || filtersOn) && (
              <Link href={`/precios?house=${house.id}`} className="btn-ghost text-sm">
                Quitar búsqueda y filtros
              </Link>
            )}
            <Link href="/deals" className="btn-ghost text-sm">
              Ver chollos →
            </Link>
          </div>
        </div>
      ) : (
        <section className="space-y-2">
          <div className="flex items-center justify-between gap-3 px-1">
            <p className="text-xs text-muted">
              <span className="font-medium text-fg">
                {page > 0 ? `${page * PAGE_SIZE + 1}–${page * PAGE_SIZE + rows.length}` : hasMore ? `${PAGE_SIZE} primeros` : `${rows.length} objetos`}
              </span>
              {updated && ` · ${new Date(updated).toLocaleString("es-ES", { timeZone: "Europe/Warsaw", dateStyle: "short", timeStyle: "short" })}`}
            </p>
            <span className="flex items-center gap-1 text-xs text-muted">
              Cómo leerla
              <Hint label="Cómo leer la lista">
                <b>Izquierda</b>: nombre, cuánto se vende (mucho / normal / poco mercado), ventas estimadas al día y unidades en venta.
                <br />
                <b>Derecha</b>: el precio por unidad más barato ahora. Debajo, el precio normal de la última semana (mediana de 7 días) y
                cuánto se aleja: <span className="text-good">−20%</span> = más barato de lo normal, <span className="text-bad">+20%</span> = más
                caro.
                <br />
                <b className="text-bad">Cebo</b>: alguien ha puesto 1–2 unidades sueltas muy baratas para que los demás rebajen a ese precio.
                “Real” es el primer precio con volumen: publica por debajo de ese, no del cebo.
              </Hint>
            </span>
          </div>
          <PriceTable rows={rows} houseId={house.id} lang={lang} sort={sort} sortHref={(o) => params({ sort: o === "sold" ? null : o })} sparks={sparks} />
          <div className="flex justify-between gap-2 pt-1 text-sm">
            {page > 0 ? (
              <Link href={params({ pagina: page - 1 || null })} className="btn-ghost">
                ← Anteriores
              </Link>
            ) : (
              <span />
            )}
            {hasMore && (
              <Link href={params({ pagina: page + 1 })} className="btn-ghost">
                Siguientes {PAGE_SIZE} →
              </Link>
            )}
          </div>
          <p className="px-1 text-xs leading-relaxed text-faint">
            Vendidos/día: ESTIMACIÓN a partir de las subastas que desaparecen sin caducar (sin contar las que se cancelan para rebajarlas).
            Mientras no hay una semana de datos se usan las últimas 24 h.
          </p>
        </section>
      )}
    </div>
  );
}

/** Pulsar una cabecera ya activa invierte el orden. */
const TOGGLE: Partial<Record<PriceSort, PriceSort>> = { sold: "sold_asc", sold_asc: "sold", price_asc: "price_desc", price_desc: "price_asc" };

function PriceTable({
  rows,
  houseId,
  lang,
  sort,
  sortHref,
  sparks,
}: {
  rows: LatestPriceRow[];
  houseId: number;
  lang: Lang;
  sort: PriceSort;
  sortHref: (s: PriceSort) => string;
  sparks: Map<number, number[]>;
}) {
  const col = (label: string, sorts: PriceSort[], title: string, ascSort?: PriceSort): Column => {
    const active = sorts.includes(sort);
    const target = active ? (TOGGLE[sort] ?? sort) : sorts[0];
    return { label, sortHref: sortHref(target), active, dir: active && sort === ascSort ? "asc" : "desc", title };
  };
  const columns: Column[] = [
    col("Vendidos/día", ["sold", "sold_asc"], "Ventas estimadas al día (pulsa otra vez para invertir)", "sold_asc"),
    col("En venta", ["stock"], "Unidades en venta ahora"),
    { label: "Normal", title: "Precio normal: mediana de 7 días" },
    col("Frente a normal", ["deals"], "Cuánto se aleja el más barato del precio normal (los más rebajados primero)"),
  ];
  const primary = col("Más barato", ["price_asc", "price_desc"], "Precio por unidad más barato ahora (pulsa otra vez para invertir)", "price_asc");
  const showTrend = sort === "rising" || sort === "falling";

  return (
    <ItemTable columns={columns} primary={primary}>
      {rows.map((r) => {
        const pct = r.discount === null ? null : Math.round(-r.discount * 100);
        const delta = pct !== null && Math.abs(pct) >= 5 ? <PriceDelta pct={pct} /> : null;
        return (
          <ItemTableRow
            key={r.item_id}
            href={`/item/${r.item_id}?house=${houseId}`}
            icon={r.icon_url}
            quality={r.quality}
            name={pick(r.name_en, r.name_es, lang) ?? `Objeto #${r.item_id}`}
            tags={
              <>
                <Sparkline values={sparks.get(r.item_id)} />
                {r.activity && <span className={`badge ${ACTIVITY_CLASS[r.activity]}`}>{ACTIVITY_LABEL[r.activity]}</span>}
                {r.real_min !== null && (
                  <span className="badge border-bad/50 text-bad" title="Unidades sueltas muy baratas para que los demás rebajen: publica por debajo del precio real">
                    cebo · real {formatMoney(r.real_min)}
                  </span>
                )}
                {showTrend && r.trend !== null && (
                  <span className={r.trend >= 0 ? "text-bad" : "text-good"}>
                    semana {r.trend >= 0 ? "▲ +" : "▼ −"}
                    {Math.abs(Math.round(r.trend * 100))}%
                  </span>
                )}
              </>
            }
            columns={columns}
            cells={[
              { value: r.sold_per_day === null ? "—" : `≈${r.sold_per_day.toLocaleString("es-ES")}`, mobile: true },
              { value: r.qty.toLocaleString("es-ES") },
              { value: <Money value={r.market_7d ?? r.p15_market} />, mobile: true },
              { value: delta ?? <span className="text-muted">—</span> },
            ]}
            primary={<Money value={r.min_buyout} className="font-semibold" />}
            primarySub={delta}
          />
        );
      })}
    </ItemTable>
  );
}
