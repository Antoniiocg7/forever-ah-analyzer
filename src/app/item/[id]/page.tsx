import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { Hint } from "@/components/Hint";
import { HouseTabs } from "@/components/HouseTabs";
import { ItemIcon } from "@/components/ItemIcon";
import { Money } from "@/components/Money";
import { Loading, NoHousesNotice, SetupNotice } from "@/components/notices";
import { BestTime } from "@/components/BestTime";
import { PriceChart } from "@/components/PriceChart";
import { timeProfile } from "@/lib/pricing/time-profile";
import { isConfigured } from "@/lib/env";
import { pick, wowheadItemUrl, type Lang } from "@/lib/lang";
import { nameLang } from "@/lib/lang-server";
import { adminTokenRequired } from "@/lib/admin";
import { formatMoney } from "@/lib/money";
import { supabaseAdmin } from "@/lib/supabase";
import { addWatch, removeWatch } from "@/app/alerts/actions";
import { economySettings, marketData, recipesForItem, toRecipeInput, type RecipeLink } from "@/lib/professions/queries";
import { cachedRecipesFor } from "@/lib/professions/cached";
import { craftEconomics } from "@/lib/professions/craft";
import { hoursSince, resetHistory } from "@/lib/deals-queries";
import { SLOTS } from "@/lib/wishlist";
import { wishFor } from "@/lib/wishlist-queries";
import { WishForm } from "@/app/deseos/WishForm";
import { dailySeries, hourlySeries, itemById, itemClassNames, latestPrice, trackedHouses } from "@/lib/queries";
import { PriceDelta } from "@/components/PriceDelta";

export default function Page(props: PageProps<"/item/[id]">) {
  return (
    <div className="space-y-4">
      <Link href="/precios" className="text-sm text-muted">
        ← Precios
      </Link>
      <Suspense fallback={<Loading />}>
        <ItemView {...props} />
      </Suspense>
    </div>
  );
}

async function ItemView({ params, searchParams }: PageProps<"/item/[id]">) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const itemId = Number(id);
  if (!Number.isInteger(itemId) || itemId <= 0) notFound();
  if (!isConfigured()) return <SetupNotice />;

  const houses = await trackedHouses();
  if (houses.length === 0) return <NoHousesNotice />;
  const house = houses.find((h) => String(h.id) === sp.house) ?? houses[0];

  const [item, latest, hourly, daily, recipes, lang, classNames, resets, wish] = await Promise.all([
    itemById(itemId),
    latestPrice(house.id, itemId),
    hourlySeries(house.id, itemId),
    dailySeries(house.id, itemId),
    recipesForItem(itemId),
    nameLang(),
    itemClassNames(),
    resetHistory(house.id, [itemId]).then((m) => m.get(itemId) ?? null),
    wishFor(itemId),
  ]);
  // Ni ficha ni precios: es un ID que no conocemos, no un objeto sin subastas.
  if (!item && !latest && hourly.length === 0 && daily.length === 0) notFound();
  const craftCosts = await craftCostFor(recipes.makes, house);
  const isGear = item?.class === "Armor" || item?.class === "Weapon";
  const typeName = (en: string | null | undefined) => (en ? (lang === "es" ? (classNames.get(en) ?? en) : en) : null);

  // Ventas por día: media de 7 días ya calculada; si no hay, la de los días disponibles.
  const soldDays = daily.filter((d) => d.sold !== null);
  const soldPerDay =
    latest?.sold_per_day ?? (soldDays.length ? Math.round(soldDays.reduce((s, d) => s + (d.sold ?? 0), 0) / soldDays.length) : null);

  const bestCraft = [...craftCosts.values()].filter((c) => c.unit !== null).sort((a, b) => a.unit! - b.unit!)[0] as { unit: number } | undefined;
  const listAt = latest ? Math.max(1, (latest.real_min ?? latest.min_buyout) - 1) : null;
  const pct = latest?.discount != null ? Math.round(-latest.discount * 100) : null;
  const stats: { label: string; value: ReactNode; hint: string; wide?: boolean }[] = [
    {
      label: "Precio de mercado",
      value: <Money value={latest?.p15_market} />,
      hint: "Media del 15% de unidades más baratas. Más fiable que el mínimo, que puede ser una sola subasta suelta.",
    },
    {
      label: "En venta",
      value: latest ? (
        <>
          {latest.qty.toLocaleString("es-ES")} <span className="text-xs text-muted">uds · {latest.num_auctions} subastas</span>
        </>
      ) : (
        "—"
      ),
      hint: "Unidades publicadas ahora y en cuántas subastas están repartidas. Mucho stock y pocas ventas = cuesta vender.",
    },
    {
      label: "Vendidos al día",
      value: soldPerDay === null ? <span className="text-sm text-muted">sin datos aún</span> : `≈ ${soldPerDay.toLocaleString("es-ES")}`,
      hint: "Estimación: subastas que desaparecen antes de caducar. Blizzard no publica las ventas reales.",
    },
    {
      label: "Vendedor (NPC)",
      hint: "“Paga” es lo que te da un vendedor del juego por cada unidad. “Vende a” es lo que cuesta comprárselo a él (si lo vende).",
      value:
        item?.vendor_sell || (item?.vendor_sold && item.vendor_buy) ? (
          <span className="flex flex-col text-sm">
            {item?.vendor_sell ? (
              <span>
                <span className="text-xs text-muted">paga </span>
                <Money value={item.vendor_sell} />
              </span>
            ) : null}
            {item?.vendor_sold && item.vendor_buy ? (
              <span>
                <span className="text-xs text-muted">vende a </span>
                <Money value={item.vendor_buy} />
              </span>
            ) : null}
          </span>
        ) : (
          "—"
        ),
    },
  ];

  return (
    <div className="space-y-5">
      <section className="card-accent space-y-4">
        <div className="flex items-start gap-4">
          <ItemIcon src={item?.icon_url || null} quality={item?.quality} size={56} />
          <div className="min-w-0 flex-1">
            <p className="eyebrow">{item?.class ? `${typeName(item.class)}${item.subclass ? ` · ${typeName(item.subclass)}` : ""}` : `Objeto ${itemId}`}</p>
            <h1 className={`mt-1 text-xl leading-tight font-semibold sm:text-2xl q-${item?.quality ?? "COMMON"}`}>
              {pick(item?.name_en, item?.name_es, lang) ?? `Objeto #${itemId}`}
            </h1>
            <p className="mt-1 text-xs text-muted">
              ID {itemId}
              {lang === "es" && item?.name_es && item.name_en && ` · ${item.name_en}`}
            </p>
          </div>
          <a href={wowheadItemUrl(itemId, lang)} target="_blank" rel="noopener noreferrer" className="btn-ghost shrink-0" title="Dónde sale y para qué sirve, en Wowhead" aria-label="Ver en Wowhead">
            <span className="hidden sm:inline">Wowhead</span>
            <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <path d="M7 17 17 7M8 7h9v9" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </a>
        </div>

        <div className="grid grid-cols-2 gap-3 border-t border-gold/15 pt-4 sm:grid-cols-3">
          <div>
            <p className="flex items-center gap-1 text-xs text-muted">
              Más barato ahora
              <Hint label="Qué es “Más barato ahora”">Precio por unidad de la subasta más barata en este momento: lo que pagarías si compras ya.</Hint>
            </p>
            <p className="mt-1 text-2xl font-semibold">
              <Money value={latest?.min_buyout} />
            </p>
            {pct !== null && Math.abs(pct) >= 3 && (
              <PriceDelta pct={pct} suffix="frente a lo normal" className="mt-1" />
            )}
          </div>
          <div>
            <p className="flex items-center gap-1 text-xs text-muted">
              Precio normal
              <Hint label="Qué es “Precio normal”">
                Mediana de la última semana. Si “más barato ahora” está muy por debajo, es buen momento para comprar; si está por encima, para
                vender.
              </Hint>
            </p>
            <p className="mt-1 text-lg font-semibold">
              <Money value={latest?.market_7d} />
            </p>
            <p className="text-xs text-muted">mediana de 7 días</p>
          </div>
          <div className="col-span-2 sm:col-span-1">
            <p className="flex items-center gap-1 text-xs text-muted">
              Publica a
              <Hint label="Qué es “Publica a”">
                {latest?.real_min != null
                  ? `Ojo: el más barato son ${latest.bait_units} ud sueltas muy por debajo (un cebo para que la gente rebaje). El precio real empieza en ${formatMoney(latest.real_min)}: publica 1c por debajo de ese, no del cebo (o compra el cebo, que está barato).`
                  : "1 cobre por debajo del más barato: así tu subasta sale la primera."}
              </Hint>
            </p>
            <p className="mt-1 text-lg font-semibold">
              <Money value={listAt} />
            </p>
            {latest?.real_min != null && <span className="badge mt-1 border-bad/50 text-bad">hay un cebo de {latest.bait_units} ud</span>}
          </div>
        </div>
        {(soldPerDay !== null || bestCraft) && (
          <p className="flex flex-wrap gap-x-3 gap-y-1 border-t border-gold/15 pt-3 text-sm text-muted">
            {soldPerDay !== null && (
              <span>
                Se venden <b className="font-mono text-fg">≈{soldPerDay.toLocaleString("es-ES")}</b> al día
              </span>
            )}
            {bestCraft && (
              <span>
                Fabricarlo cuesta <Money value={bestCraft.unit} className="text-fg" />
                /ud
                {latest?.min_buyout != null && (
                  <b className={bestCraft.unit < latest.min_buyout ? "text-good" : "text-bad"}>
                    {" "}
                    ({bestCraft.unit < latest.min_buyout ? "▼ más barato" : "▲ más caro"} que comprarlo)
                  </b>
                )}
              </span>
            )}
          </p>
        )}
      </section>

      <HouseTabs houses={houses} current={house.id} hrefFor={(h) => `/item/${itemId}?house=${h}`} />

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="card p-3.5">
            <dt className="flex items-center gap-1 text-xs text-muted">
              {s.label}
              <Hint label={`Qué es “${s.label}”`}>{s.hint}</Hint>
            </dt>
            <dd className="mt-1.5 font-mono text-base">{s.value}</dd>
          </div>
        ))}
      </dl>

      {!latest && <p className="card text-sm text-muted">Ahora mismo no hay ninguna unidad en venta en esta casa.</p>}

      {resets && (
        <section className={`card space-y-1 text-sm ${resets.last.status === "open" ? "border-gold/60" : ""}`}>
          {resets.last.status === "open" ? (
            <p>
              <b className="text-gold">Reset en marcha</b>: hace {hoursSince(resets.last.detected_at)} h alguien compró{" "}
              {resets.last.units.toLocaleString("es-ES")} uds por {formatMoney(resets.last.cost)} y el mínimo pasó de {formatMoney(resets.last.prev_min)} a{" "}
              {formatMoney(resets.last.new_min)}. Si tienes, es buen momento para vender; si no, no compres caro: puede caerse.
            </p>
          ) : (
            <p className="text-muted">Último reset de otro jugador: {new Date(resets.last.detected_at).toLocaleDateString("es-ES")}, {resets.last.status === "held" ? "aguantó 24 h" : "se cayó"}.</p>
          )}
          <p className="text-xs text-muted">
            Resets de otros en este objeto: {resets.total} · aguantaron {resets.held} · se cayeron {resets.failed}
            {resets.avgHoursToFail !== null && ` (duraron ≈${Math.round(resets.avgHoursToFail)} h)`}
          </p>
        </section>
      )}

      <PriceChart hourly={hourly} daily={daily} />
      <BestTime profile={timeProfile(hourly, daily)} />

      <RecipeList title="Recetas que lo fabrican" recipes={recipes.makes} houseId={house.id} lang={lang} costs={craftCosts} />
      <RecipeList title="Recetas que lo usan como material" recipes={recipes.uses} houseId={house.id} lang={lang} showQty />
      {wish ? (
        <section className="card flex items-center justify-between gap-3 text-sm">
          <span>
            <span className="text-bad">♥</span> En tu lista de deseos{wish.obtained ? " (ya la tienes)" : ""}
            {wish.slot && <span className="text-muted"> · {SLOTS[wish.slot]}</span>}
            {wish.max_price !== null && <span className="text-muted"> · pagarías hasta {formatMoney(Number(wish.max_price))}</span>}
          </span>
          <Link href={`/deseos?house=${house.id}`} className="shrink-0 text-gold underline">
            Ver lista
          </Link>
        </section>
      ) : (
        <details className="card text-sm" open={false}>
          <summary className={isGear ? "font-medium text-gold" : "text-muted"}>♥ Añadir a mi lista de deseos</summary>
          <WishForm
            back={`/item/${itemId}?house=${house.id}`}
            wish={{ item_id: itemId, slot: null, priority: 2, max_price: null, note: null }}
            submitLabel="Añadir a la lista"
            tokenField={
              adminTokenRequired() && (
                <input name="token" type="password" required placeholder="Contraseña" className="input" autoComplete="current-password" aria-label="Contraseña de administración" />
              )
            }
          />
        </details>
      )}

      <WatchForm itemId={itemId} back={`/item/${itemId}?house=${house.id}`} msg={typeof sp.msg === "string" ? sp.msg : undefined} current={latest?.min_buyout ?? null} />


      <p className="text-xs text-muted">
        “Mercado” es la media del 15% de unidades más baratas. Las ventas son una estimación por diferencia entre snapshots: la
        API no publica ventas reales.
      </p>
    </div>
  );
}

const RECIPES_SHOWN = 8;

function RecipeList({
  title,
  recipes,
  houseId,
  lang,
  showQty,
  costs,
}: {
  title: string;
  recipes: RecipeLink[];
  houseId: number;
  lang: Lang;
  showQty?: boolean;
  costs?: Map<number, { unit: number | null }>;
}) {
  if (recipes.length === 0) return null;
  const head = recipes.slice(0, RECIPES_SHOWN);
  const rest = recipes.slice(RECIPES_SHOWN);
  const items = (list: RecipeLink[]) =>
    list.map((r) => (
      <li key={r.id}>
        <Link href={`/professions/${r.slug}?house=${houseId}&q=${encodeURIComponent(r.name)}`} className="flex items-center justify-between gap-3 px-4 py-2.5 row">
          <span className="min-w-0 truncate">
            {showQty && r.qty ? <span className="text-muted">{r.qty} × en </span> : null}
            {pick(r.name, r.nameEs, lang)}
          </span>
          <span className="shrink-0 text-right text-xs text-muted">
            {costs?.get(r.id)?.unit != null && (
              <span className="block font-mono text-sm text-fg">
                coste <Money value={costs.get(r.id)!.unit} />
                /ud
              </span>
            )}
            {pick(r.profession, r.professionEs, lang)}
          </span>
        </Link>
      </li>
    ));
  return (
    <section className="space-y-2">
      <h2 className="text-sm font-medium text-muted">
        {title} <span className="font-normal">({recipes.length})</span>
      </h2>
      <ul className="list text-sm">{items(head)}</ul>
      {rest.length > 0 && (
        <details className="group">
          <summary className="cursor-pointer px-1 py-1 text-sm text-gold">
            <span className="group-open:hidden">Ver las {rest.length} restantes</span>
            <span className="hidden group-open:inline">Ocultar</span>
          </summary>
          <ul className="list mt-2 text-sm">{items(rest)}</ul>
        </details>
      )}
    </section>
  );
}

/**
 * Coste por unidad de cada receta que fabrica el objeto, con los materiales al mejor precio entre subasta
 * y vendedor (el mismo craftEconomics de Profesiones; sin fabricar los materiales intermedios).
 */
async function craftCostFor(makes: RecipeLink[], house: { id: number; faction: string }) {
  const out = new Map<number, { unit: number | null }>();
  if (makes.length === 0) return out;
  const wanted = new Set(makes.map((r) => r.id));
  const recipes = (await cachedRecipesFor([...new Set(makes.map((r) => r.slug))])).filter((r) => wanted.has(r.id));
  const ids = new Set<number>();
  for (const r of recipes) {
    if (r.yields_item !== null) ids.add(r.yields_item);
    for (const g of r.recipe_reagents) ids.add(g.item_id);
  }
  const [{ markets }, settings] = await Promise.all([marketData(house.id, [...ids]), economySettings(house.faction, null)]);
  for (const r of recipes) {
    const calc = craftEconomics(toRecipeInput(r), markets, new Map(), settings.cut);
    const qty = Number(r.yields_qty) || 1;
    out.set(r.id, { unit: calc.cost === null ? null : Math.round(calc.cost / qty) });
  }
  return out;
}

const WATCH_MSG: Record<string, { text: string; ok: boolean }> = {
  aviso: { text: "Aviso guardado: te llegará por Telegram.", ok: true },
  quitado: { text: "Aviso quitado.", ok: true },
  guardado: { text: "Añadida a tu lista de deseos.", ok: true },
  token: { text: "La contraseña de administración no es correcta.", ok: false },
  invalid: { text: "Precio no válido. Escríbelo como 1g 20s, 35s o 1,5.", ok: false },
};

/** "Avísame cuando el mínimo baje de / suba de X" (lista de seguimiento, se avisa por Telegram). */
async function WatchForm({ itemId, back, msg, current }: { itemId: number; back: string; msg?: string; current: number | null }) {
  const { data } = await supabaseAdmin().from("watchlist").select("target_price, direction").eq("item_id", itemId).maybeSingle();
  const needToken = adminTokenRequired();
  const m = msg ? WATCH_MSG[msg] : undefined;
  return (
    <details className="card space-y-2 text-sm" open={Boolean(data || m)}>
      <summary className="cursor-pointer font-medium">🔔 Avísame por Telegram{data ? ` (${data.direction === "below" ? "si baja de" : "si sube de"} ${formatMoney(Number(data.target_price))})` : ""}</summary>
      <p className="text-xs text-muted">Te llega un mensaje al móvil cuando el más barato baje (o suba) del precio que pongas. Se revisa cada hora.</p>
      {m && <p className={m.ok ? "text-good" : "text-bad"}>{m.text}</p>}
      {data && (
        <form action={removeWatch} className="flex items-center justify-between gap-2">
          <span className="text-muted">
            Ahora: {data.direction === "below" ? "si baja de" : "si sube de"} {formatMoney(Number(data.target_price))}
          </span>
          <input type="hidden" name="itemId" value={itemId} />
          <input type="hidden" name="back" value={back} />
          {needToken && <input name="token" type="password" required placeholder="Contraseña" className="input w-32" aria-label="Contraseña de administración" />}
          <button className="btn-ghost shrink-0 text-muted">Quitar</button>
        </form>
      )}
      <form action={addWatch} className="grid grid-cols-[auto_1fr] gap-2">
        <input type="hidden" name="itemId" value={itemId} />
        <input type="hidden" name="back" value={back} />
        <select name="direction" defaultValue={data?.direction ?? "below"} className="input w-auto" aria-label="Cuándo avisar">
          <option value="below">Si baja de</option>
          <option value="above">Si sube de</option>
        </select>
        <input
          name="target"
          className="input"
          placeholder={current ? `p. ej. ${formatMoney(Math.round(current * 0.85))}` : "p. ej. 1g 20s"}
          defaultValue={data ? formatMoney(Number(data.target_price)) : ""}
          required
          aria-label="Precio por unidad (p. ej. 1g 20s)"
        />
        {needToken && <input name="token" type="password" required placeholder="Contraseña" className="input col-span-2" aria-label="Contraseña de administración" />}
        <button className="btn col-span-2">{data ? "Cambiar aviso" : "Guardar aviso"}</button>
      </form>
      <Link href="/alerts" className="inline-block text-xs text-gold underline">
        Ver todas las alertas
      </Link>
    </details>
  );
}
