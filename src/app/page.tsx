import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { GameContextBanner } from "@/components/GameContextBanner";
import { ItemTable, ItemTableRow, type Column } from "@/components/ItemTable";
import { Money } from "@/components/Money";
import { Loading, NoHousesNotice, SetupNotice } from "@/components/notices";
import { myAccount } from "@/lib/account-queries";
import { isAdmin } from "@/lib/admin-session";
import { isConfigured } from "@/lib/env";
import { pick } from "@/lib/lang";
import { nameLang } from "@/lib/lang-server";
import { formatMoney } from "@/lib/money";
import { restockFor, topFlips } from "@/lib/opportunities";
import { browserProfessions } from "@/lib/prefs";
import { marketSparks, trackedHouses } from "@/lib/queries";
import { Sparkline } from "@/components/Sparkline";

/** Antes la portada era el buscador de precios: los enlaces viejos con ?q=… siguen funcionando. */
const SEARCH_KEYS = ["q", "sort", "tipo", "mercado", "desde", "hasta", "pagina"];

const VIEWS = { todo: "Todo", revender: "Revender", fabricar: "Fabricar" } as const;
type View = keyof typeof VIEWS;

export default function Page({ searchParams }: PageProps<"/">) {
  return (
    <div className="space-y-5">
      <div className="space-y-1.5">
        <p className="eyebrow">Inicio</p>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Ahora mismo</h1>
        <p className="text-sm text-muted">Lo que más oro deja con los precios de la última hora. Las compras y ventas las haces tú en el juego.</p>
      </div>
      <Suspense fallback={null}>
        <GameContextBanner compact />
      </Suspense>
      <Suspense fallback={<Loading />}>
        <Dashboard searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

type Opportunity = {
  key: string;
  kind: "Revender" | "Fabricar";
  itemId: number;
  name: string;
  icon: string | null;
  quality: string | null;
  action: ReactNode;
  soldPerDay: number | null;
  profit: number;
  /** Se vende rápido: ~1 día para revender (chollos) o mucho mercado (recetas). */
  fast: boolean;
};

async function Dashboard({ searchParams }: Pick<PageProps<"/">, "searchParams">) {
  await connection();
  const sp = await searchParams;
  if (SEARCH_KEYS.some((k) => typeof sp[k] === "string")) {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) if (typeof v === "string") p.set(k, v);
    redirect(`/precios?${p}`);
  }
  const view: View = typeof sp.ver === "string" && sp.ver in VIEWS ? (sp.ver as View) : "todo";
  if (!isConfigured()) return <SetupNotice />;
  const houses = await trackedHouses();
  if (houses.length === 0) return <NoHousesNotice />;
  const house = houses[0];

  const [lang, fromBrowser, admin] = await Promise.all([nameLang(), browserProfessions(), isAdmin()]);
  const [flips, restock, account] = await Promise.all([
    topFlips(house.id, house.faction),
    restockFor(house, { browserProfessions: fromBrowser }),
    admin ? myAccount(house.id) : Promise.resolve(null),
  ]);

  const flipOpps: Opportunity[] = flips.rows.slice(0, 12).map(({ r, deal }) => ({
    key: `f${r.item_id}`,
    kind: "Revender",
    itemId: r.item_id,
    name: pick(r.name_en, r.name_es, lang) ?? `Objeto #${r.item_id}`,
    icon: r.icon_url,
    quality: r.quality,
    action: (
      <>
        compra {deal.buyUnits} a ≤ <b className="text-fg">{formatMoney(deal.maxBuyPrice)}</b>
      </>
    ),
    soldPerDay: r.sold_per_day,
    profit: deal.depthProfit,
    fast: deal.daysToSell !== null && deal.daysToSell <= 1,
  }));
  const craftOpps: Opportunity[] = restock.plan.lines.flatMap((l) => {
    const recipe = restock.byId.get(l.recipeId);
    const itemId = recipe?.yields_item;
    if (!recipe || itemId == null) return [];
    const info = restock.info.get(itemId);
    const result = restock.results.get(l.recipeId);
    return [
      {
        key: `c${l.recipeId}`,
        kind: "Fabricar" as const,
        itemId,
        name: pick(recipe.name_en, recipe.name_es, lang) ?? recipe.name_en,
        icon: info?.icon ?? null,
        quality: info?.quality ?? null,
        action: (
          <>
            fabrica {l.crafts} · coste <b className="text-fg">{formatMoney(l.cost)}</b>
          </>
        ),
        soldPerDay: result?.product?.soldPerDay ?? null,
        profit: l.profit,
        fast: result?.liquidity === "high",
      },
    ];
  });
  const opps = [...(view !== "fabricar" ? flipOpps : []), ...(view !== "revender" ? craftOpps : [])].sort((a, b) => b.profit - a.profit).slice(0, 15);
  const sparks = await marketSparks(house.id, opps.map((o) => o.itemId));

  const top10 = flips.rows.slice(0, 10).reduce((t, x) => t + x.deal.depthProfit, 0);
  const bags = account ? bagsToSell(account) : null;
  const hours = restock.plan.minutes / 60;

  const columns: Column[] = [
    { label: "Qué hacer" },
    { label: "Vendidos/día", title: "Ventas al día estimadas del objeto" },
  ];
  const primary: Column = { label: "Ganas", title: "Beneficio estimado tras la comisión" };

  return (
    <div className="space-y-5">
      <section className="grid grid-cols-3 gap-2 sm:gap-3" aria-label="Resumen">
        <SummaryCard
          href="/deals"
          title="Revender"
          value={<Money value={top10} className="text-good" />}
          sub={flips.rows.length ? `los 10 mejores chollos · ${flips.rows.length} en total` : "nada claro ahora mismo"}
          cta="Ver chollos"
        />
        <SummaryCard
          href="/reponer"
          title="Fabricar"
          value={<Money value={restock.plan.profit} className="text-good" />}
          sub={
            restock.plan.lines.length
              ? `${restock.plan.lines.length} recetas · ${Math.round(restock.plan.minutes)} min · ${formatMoney(hours > 0 ? restock.plan.profit / hours : 0)}/h`
              : "ninguna receta rentable con tus profesiones"
          }
          cta="Qué fabricar hoy"
        />
        {bags ? (
          <SummaryCard href="/cuenta" title="Bolsas" value={<Money value={bags.value} />} sub={`${bags.count} objetos con mercado`} cta="Ver qué vender" />
        ) : (
          <SummaryCard href="/cuenta" title="Bolsas" value={<span className="text-muted">Privado</span>} sub="Entra en Mi oro para ver tu inventario" cta="Abrir Mi oro" />
        )}
      </section>

      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <h2 className="text-sm font-semibold">Mejores oportunidades</h2>
          <div className="flex gap-1.5 text-sm" role="group" aria-label="Filtrar">
            {(Object.keys(VIEWS) as View[]).map((v) => (
              <Link key={v} href={v === "todo" ? "/" : `/?ver=${v}`} scroll={false} className={v === view ? "chip chip-active" : "chip"} aria-current={v === view ? "true" : undefined}>
                {VIEWS[v]}
              </Link>
            ))}
          </div>
        </div>
        {opps.length === 0 ? (
          <div className="card py-8 text-center text-sm text-muted">
            Ahora mismo no hay nada que compense. Los datos se actualizan cada hora.
          </div>
        ) : (
          <ItemTable columns={columns} primary={primary}>
            {opps.map((o) => (
              <ItemTableRow
                key={o.key}
                href={`/item/${o.itemId}`}
                icon={o.icon}
                quality={o.quality}
                name={o.name}
                tags={
                  <>
                    <Sparkline values={sparks.get(o.itemId)} />
                    <span className={`badge ${o.kind === "Revender" ? "border-info/40 text-info" : "border-gold/40 text-gold"}`}>{o.kind}</span>
                    {o.fast && (
                      <span className="badge border-good/40 text-good" title="Se vende rápido">
                        <span aria-hidden>⚡</span> rápido
                      </span>
                    )}
                  </>
                }
                columns={columns}
                cells={[
                  { value: <span className="font-sans text-xs text-muted">{o.action}</span>, mobile: true, bare: true },
                  { value: o.soldPerDay === null ? "—" : `≈${o.soldPerDay.toLocaleString("es-ES")}` },
                ]}
                primary={<span className="text-good">+{formatMoney(o.profit)}</span>}
              />
            ))}
          </ItemTable>
        )}
        <p className="px-1 text-xs text-muted">
          Ventas y beneficios son estimaciones. Revender: la cantidad que te da tiempo a vender en unos días. Fabricar: la lista de «Qué fabricar hoy»
          con tus profesiones, sin límite de presupuesto.
        </p>
      </section>
    </div>
  );
}

function bagsToSell(acc: Awaited<ReturnType<typeof myAccount>>) {
  const totals = new Map<number, number>();
  for (const r of acc.inventory) if (!r.bound) totals.set(r.item_id, (totals.get(r.item_id) ?? 0) + r.qty);
  let value = 0;
  let count = 0;
  for (const [id, qty] of totals) {
    const v = qty * (acc.market.get(id) ?? 0);
    if (v > 0) {
      value += v;
      count++;
    }
  }
  return { value, count };
}

function SummaryCard({ href, title, value, sub, cta }: { href: string; title: string; value: ReactNode; sub: string; cta: string }) {
  return (
    <Link href={href} className="card row group flex min-w-0 flex-col gap-1 p-3 sm:p-4" title={`${sub}. ${cta}`}>
      <span className="eyebrow truncate">{title}</span>
      <span className="font-mono text-sm font-semibold whitespace-nowrap sm:text-2xl">{value}</span>
      <span className="hidden text-xs text-muted sm:block">{sub}</span>
      <span className="mt-1 text-xs text-gold group-hover:underline sm:text-sm">
        <span className="sm:hidden">Ver →</span>
        <span className="hidden sm:inline">{cta} →</span>
      </span>
    </Link>
  );
}
