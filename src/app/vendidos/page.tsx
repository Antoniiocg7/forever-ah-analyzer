import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Hint } from "@/components/Hint";
import { HouseTabs } from "@/components/HouseTabs";
import { ItemIcon } from "@/components/ItemIcon";
import { Money } from "@/components/Money";
import { Loading, NoHousesNotice, SetupNotice } from "@/components/notices";
import { PageIntro } from "@/components/PageIntro";
import { isConfigured } from "@/lib/env";
import { pick, type Lang } from "@/lib/lang";
import { nameLang } from "@/lib/lang-server";
import { ITEM_CLASSES, itemClassNames, PAGE_SIZE, SELLER_SORTS, topSellers, trackedHouses, type SellerSort } from "@/lib/queries";
import type { LatestPriceRow } from "@/lib/supabase";

export default function Page({ searchParams }: PageProps<"/vendidos">) {
  return (
    <div className="space-y-4">
      <PageIntro
        eyebrow="Casa de subastas"
        title="Más vendidos"
        summary="Ranking de los objetos que más se venden en toda la subasta, de más a menos: por unidades al día o por oro que mueven al día."
        steps={[
          "Elige cómo ordenar: por unidades vendidas al día o por oro que mueven al día.",
          "Elige la casa y, si quieres, un tipo de objeto (materiales, consumibles…).",
          "Vendidos/día son unidades estimadas: lo que desaparece de la subasta sin caducar ni cancelarse.",
          "“Oro al día” es cuánto oro mueve ese objeto (unidades × precio normal): sirve para ver dónde hay dinero de verdad.",
          "“Rotación” es qué parte del stock en venta se vende en un día: cuanto más alta, más rápido venderás lo tuyo.",
        ]}
      />
      <Suspense fallback={<Loading />}>
        <Ranking searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

const str = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");

async function Ranking({ searchParams }: Pick<PageProps<"/vendidos">, "searchParams">) {
  await connection();
  if (!isConfigured()) return <SetupNotice />;

  const sp = await searchParams;
  const cls = (ITEM_CLASSES as readonly string[]).includes(str(sp.tipo)) ? str(sp.tipo) : "";
  const page = Math.max(0, Math.floor(Number(str(sp.pagina)) || 0));
  const sort: SellerSort = str(sp.orden) === "oro" ? "gold" : "units";

  const houses = await trackedHouses();
  if (houses.length === 0) return <NoHousesNotice />;
  const house = houses.find((h) => String(h.id) === sp.house) ?? houses[0];
  const lang = await nameLang();
  const [result, classNames] = await Promise.all([topSellers(house.id, { cls, page, sort }), itemClassNames()]);
  const hasMore = result.length > PAGE_SIZE;
  const rows = result.slice(0, PAGE_SIZE);
  const updated = rows[0]?.fetched_at;

  const href = (over: Record<string, string | number | null>) => {
    const p = new URLSearchParams();
    const base: Record<string, string | number | null> = { house: house.id, orden: sort === "gold" ? "oro" : null, tipo: cls || null, pagina: null, ...over };
    for (const [k, v] of Object.entries(base)) if (v !== null && v !== "") p.set(k, String(v));
    return `/vendidos?${p}`;
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="inline-flex rounded-full border border-line bg-surface p-1 text-sm" role="group" aria-label="Ordenar por">
          {(Object.keys(SELLER_SORTS) as SellerSort[]).map((s) => {
            const active = s === sort;
            return (
              <Link
                key={s}
                href={href({ orden: s === "gold" ? "oro" : null })}
                aria-current={active ? "page" : undefined}
                className={`rounded-full px-3.5 py-1.5 transition-colors ${active ? "bg-surface-3 font-medium text-gold shadow-sm" : "text-muted hover:text-fg"}`}
              >
                {SELLER_SORTS[s]}
              </Link>
            );
          })}
        </div>
        <Hint label="¿Qué orden uso?">
          <b>Unidades al día</b>: lo que más rota. Arriba salen flechas, balas y materiales baratos que se compran a miles.
          <br />
          <b>Oro al día</b>: dónde se mueve el dinero (unidades × precio normal). Arriba salen frascos, materiales de raid y barras caras.
        </Hint>
      </div>

      <HouseTabs houses={houses} current={house.id} hrefFor={(id) => href({ house: id })} />

      <div className="scroller text-sm" role="group" aria-label="Tipo de objeto">
        <Link href={href({ tipo: null })} className={cls ? "chip" : "chip chip-active"} aria-current={cls ? undefined : "page"}>
          Todo
        </Link>
        {ITEM_CLASSES.map((c) => (
          <Link key={c} href={href({ tipo: c })} className={cls === c ? "chip chip-active" : "chip"} aria-current={cls === c ? "page" : undefined}>
            {classNames.get(c) ?? c}
          </Link>
        ))}
      </div>

      {rows.length === 0 ? (
        <div className="card py-10 text-center text-sm text-muted">
          {page > 0 ? "No hay más objetos con ventas." : "Todavía no hay ventas estimadas para esta casa y este tipo."}
        </div>
      ) : (
        <section className="space-y-2">
          <div className="flex items-center justify-between gap-3 px-1">
            <p className="text-xs text-muted">
              <span className="font-medium text-fg">
                Puestos {page * PAGE_SIZE + 1}–{page * PAGE_SIZE + rows.length}
              </span>
              {updated && ` · ${new Date(updated).toLocaleString("es-ES", { timeZone: "Europe/Warsaw", dateStyle: "short", timeStyle: "short" })}`}
            </p>
            <span className="flex items-center gap-1 text-xs text-muted">
              Cómo leerla
              <Hint label="Cómo leer el ranking">
                <b>Número grande</b>: unidades u oro al día, según el orden elegido (estimación).
                <br />
                <b>Oro al día</b>: unidades × precio normal. Un objeto puede venderse mucho y mover poco oro (Copper Ore) o al revés.
                <br />
                <b>Rotación</b>: vendidos al día frente a lo que hay en venta. 100% = cada día se vende tanto como hay publicado.
                <br />
                <b>(24 h)</b>: aún no hay una semana de datos de ese objeto; se usan las últimas 24 h y el número es menos fiable.
              </Hint>
            </span>
          </div>
          <ol className="list" start={page * PAGE_SIZE + 1}>
            {rows.map((r, i) => (
              <li key={r.item_id}>
                <SellerRow row={r} rank={page * PAGE_SIZE + i + 1} houseId={house.id} lang={lang} byGold={sort === "gold"} />
              </li>
            ))}
          </ol>
          <div className="flex justify-between gap-2 pt-1 text-sm">
            {page > 0 ? (
              <Link href={href({ pagina: page - 1 || null })} className="btn-ghost">
                ← Anteriores
              </Link>
            ) : (
              <span />
            )}
            {hasMore && (
              <Link href={href({ pagina: page + 1 })} className="btn-ghost">
                Siguientes {PAGE_SIZE} →
              </Link>
            )}
          </div>
          <p className="px-1 text-[11px] leading-relaxed text-faint">
            Vendidos/día: ESTIMACIÓN a partir de las subastas que desaparecen sin caducar (sin contar las que se cancelan para rebajarlas). La
            API de Blizzard no da las ventas reales.
          </p>
        </section>
      )}
    </div>
  );
}

const units = (n: number) => Math.round(n).toLocaleString("es-ES");

function SellerRow({ row: r, rank, houseId, lang, byGold }: { row: LatestPriceRow; rank: number; houseId: number; lang: Lang; byGold: boolean }) {
  const sold = r.sold_per_day ?? 0;
  const price = r.market_7d ?? r.p15_market;
  const goldPerDay = r.gold_per_day ?? (price !== null ? Math.round(sold * price) : null);
  const tag = r.sold_source === "24h" && <span className="ml-1 text-[11px] font-normal text-faint">(24 h)</span>;
  const rotation = r.qty > 0 ? Math.round((sold / r.qty) * 100) : null;

  return (
    <Link href={`/item/${r.item_id}?house=${houseId}`} className="row flex items-center justify-between gap-3 px-4 py-3">
      <div className="flex min-w-0 items-center gap-3">
        <span
          className={`w-7 shrink-0 text-right font-mono text-sm tabular-nums ${rank <= 3 ? "font-semibold text-gold" : "text-faint"}`}
          aria-label={`Puesto ${rank}`}
        >
          {rank}
        </span>
        <ItemIcon src={r.icon_url} quality={r.quality} />
        <div className="min-w-0">
          <p className={`truncate font-medium q-${r.quality ?? "COMMON"}`}>{pick(r.name_en, r.name_es, lang) ?? `Objeto #${r.item_id}`}</p>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
            {byGold ? (
              <span>
                <span className="font-mono text-fg tabular-nums">{units(sold)}</span> vendidos/día
              </span>
            ) : (
              goldPerDay !== null && (
                <span>
                  <Money value={goldPerDay} /> al día
                </span>
              )
            )}
            <span className="hidden sm:inline">· {r.qty.toLocaleString("es-ES")} en venta</span>
            {rotation !== null && <span>· rotación {rotation.toLocaleString("es-ES")}%</span>}
          </p>
        </div>
      </div>
      <div className="shrink-0 text-right">
        {byGold && goldPerDay !== null ? (
          <>
            <p className="text-[15px] font-semibold">
              <Money value={goldPerDay} />
              {tag}
            </p>
            <p className="text-[11px] text-muted">oro/día</p>
          </>
        ) : (
          <>
            <p className="font-mono text-[15px] font-semibold tabular-nums">
              {units(sold)}
              {tag}
            </p>
            <p className="text-[11px] text-muted">vendidos/día</p>
          </>
        )}
        <p className="mt-0.5 text-[11px] text-muted">
          a <Money value={price ?? r.min_buyout} />
        </p>
      </div>
    </Link>
  );
}
