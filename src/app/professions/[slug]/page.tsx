import Link from "next/link";
import { Suspense } from "react";
import { Hint } from "@/components/Hint";
import { HouseTabs } from "@/components/HouseTabs";
import { ItemIcon } from "@/components/ItemIcon";
import { Money } from "@/components/Money";
import { PageIntro } from "@/components/PageIntro";
import { Loading, NoHousesNotice, NoRecipesNotice, SetupNotice } from "@/components/notices";
import { adminTokenRequired } from "@/lib/admin";
import { isConfigured } from "@/lib/env";
import { pick, type Lang } from "@/lib/lang";
import { nameLang } from "@/lib/lang-server";
import { formatMoney } from "@/lib/money";
import { craftCosts, craftEconomics, type CraftResult, type Liquidity } from "@/lib/professions/craft";
import { colorsFor, type ColorOffsets } from "@/lib/professions/leveling";
import { economySettings, marketData, toRecipeInput, type ItemInfo, type RecipeRow } from "@/lib/professions/queries";
import { cachedRecipesFor } from "@/lib/professions/cached";
import { browserProfessions } from "@/lib/prefs";
import { trackedHouses } from "@/lib/queries";
import { saveRecipeSkill } from "../actions";

const SORTS = { profit: "Beneficio", margin: "Margen", cost: "Coste", name: "Nombre" } as const;
type Sort = keyof typeof SORTS;
const SORT_TIPS: Record<Sort, string> = {
  profit: "Las que más oro dejan por cada fabricación",
  margin: "Las que más ganan en proporción a lo que cuestan (rentabilidad %)",
  cost: "Las más baratas de fabricar primero",
  name: "Por orden alfabético",
};

const LIQUIDITY: Record<Liquidity, { label: string; className: string } | null> = {
  high: { label: "mucho mercado", className: "border-good/60 text-good" },
  ok: null,
  unknown: null,
  thin: { label: "poco mercado", className: "border-bad text-bad" },
  none: { label: "sin mercado", className: "border-line text-muted" },
};

const VIA = { ah: "subasta", vendor: "vendedor", craft: "fabricando" } as const;
const SOURCE: Record<string, string> = { item: "oficial", manual: "corregido por ti", classic: "aprox. (Classic)", estimate: "aprox." };
const MESSAGES: Record<string, { text: string; ok: boolean }> = {
  ok: { text: "Nivel guardado. El planificador ya lo usa.", ok: true },
  reset: { text: "Corrección quitada. Se volverá a estimar con pnpm sync-skills.", ok: true },
  token: { text: "La contraseña de administración no es correcta.", ok: false },
  invalid: { text: "Niveles no válidos: tienen que ir de menor a mayor (naranja ≤ amarillo ≤ verde ≤ gris).", ok: false },
};

export default function Page(props: PageProps<"/professions/[slug]">) {
  return (
    <div className="space-y-4">
      <Link href="/professions" className="text-sm text-muted">
        ← Profesiones
      </Link>
      <Suspense fallback={<Loading />}>
        <Recipes {...props} />
      </Suspense>
    </div>
  );
}

const PAGE = 50;

/** Los nulos van siempre al final, sea cual sea el orden. */
function byNumber(pick: (c: CraftResult) => number | null, dir: 1 | -1) {
  return (a: { calc: CraftResult }, b: { calc: CraftResult }) => {
    const x = pick(a.calc);
    const y = pick(b.calc);
    if (x === null || y === null) return Number(x === null) - Number(y === null);
    return (x - y) * dir;
  };
}

async function Recipes({ params, searchParams }: PageProps<"/professions/[slug]">) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  if (!isConfigured()) return <SetupNotice />;

  const [houses, recipes] = await Promise.all([trackedHouses(), cachedRecipesFor([slug])]);
  if (recipes.length === 0) return <NoRecipesNotice />;
  if (houses.length === 0) return <NoHousesNotice />;

  const house = houses.find((h) => String(h.id) === sp.house) ?? houses[0];
  const sort: Sort = typeof sp.sort === "string" && sp.sort in SORTS ? (sp.sort as Sort) : "profit";
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const reliable = sp.fiables === "1";
  // Pintar las 500 recetas de golpe pesaba ~8 MB de HTML: se enseñan de PAGE en PAGE.
  const shown = Math.min(Math.max(Number(sp.n) || PAGE, PAGE), 1000);

  const [settings, lang] = await Promise.all([browserProfessions().then((b) => economySettings(house.faction, b)), nameLang()]);
  const recipeTitle = (r: RecipeRow) => pick(r.name_en, r.name_es, lang) ?? r.name_en;
  // Para abaratar materiales se pueden fabricar con tus profesiones (p. ej. fundir barras).
  const craftable = await cachedRecipesFor([...new Set([...settings.myProfessions, slug])]);
  const craftInputs = craftable.map(toRecipeInput);

  const itemIds = new Set<number>();
  for (const r of [...recipes, ...craftable]) {
    if (r.yields_item !== null) itemIds.add(r.yields_item);
    for (const g of r.recipe_reagents) itemIds.add(g.item_id);
  }
  const { markets, info, updatedAt } = await marketData(house.id, [...itemIds]);
  const crafted = craftCosts(craftInputs, markets);
  const recipeName = new Map(craftable.map((r) => [r.id, recipeTitle(r)]));

  const all = recipes.map((recipe) => ({
    recipe,
    calc: craftEconomics(toRecipeInput(recipe), markets, crafted, settings.cut, settings.deposit),
  }));
  const rows = all.filter(
    ({ recipe, calc }) =>
      (!q || [recipe.name_en, recipe.name_es].some((n) => n?.toLowerCase().includes(q.toLowerCase()))) &&
      (!reliable || (calc.profit !== null && calc.profit > 0 && (calc.liquidity === "high" || calc.liquidity === "ok" || calc.liquidity === "unknown"))),
  );

  if (sort === "name") rows.sort((a, b) => recipeTitle(a.recipe).localeCompare(recipeTitle(b.recipe)));
  else if (sort === "cost") rows.sort(byNumber((c) => c.cost, 1));
  else if (sort === "margin") rows.sort(byNumber((c) => c.margin, -1));
  else rows.sort(byNumber((c) => c.profit, -1));

  const profitable = all.filter((r) => (r.calc.profit ?? 0) > 0).length;
  const href = (over: { house?: number; sort?: Sort; fiables?: boolean }) => {
    const p = new URLSearchParams({ house: String(over.house ?? house.id), sort: over.sort ?? sort });
    if (q) p.set("q", q);
    if (over.fiables ?? reliable) p.set("fiables", "1");
    return `/professions/${slug}?${p}`;
  };
  const chip = (active: boolean) => (active ? "chip chip-active" : "chip");

  return (
    <div className="space-y-5">
      <PageIntro
        eyebrow="Profesión"
        title={pick(recipes[0].profession, recipes[0].profession_es, lang)}
        summary={
          <>
            Coste de fabricar cada receta y lo que ganas vendiendo el resultado.{" "}
            <span className="text-faint">
              {recipes.length.toLocaleString("es-ES")} recetas · <span className="text-good">{profitable} con beneficio</span>
              {updatedAt && ` · ${new Date(updatedAt).toLocaleString("es-ES", { timeZone: "Europe/Warsaw", dateStyle: "short", timeStyle: "short" })}`}
            </span>
          </>
        }
        actions={
          <Link
            href={`/professions/${slug}/plan?house=${house.id}`}
            className="btn text-sm"
            title="Calcula la forma más barata de subir de tu nivel actual al que quieras, con la lista de la compra"
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <path d="M3 17l6-6 4 4 8-8M14 7h7v7" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span className="hidden sm:inline">Planificar subida</span>
            <span className="sm:hidden">Subir</span>
          </Link>
        }
      />

      <form action={`/professions/${slug}`} className="flex gap-2">
        <input type="hidden" name="house" value={house.id} />
        <input type="hidden" name="sort" value={sort} />
        {reliable && <input type="hidden" name="fiables" value="1" />}
        <input className="input" type="search" name="q" defaultValue={q} placeholder="Nombre de la receta" enterKeyHint="search" aria-label="Buscar receta" />
        <button className="btn shrink-0">Buscar</button>
      </form>

      <HouseTabs houses={houses} current={house.id} hrefFor={(id) => href({ house: id })} />

      <div className="scroller text-sm">
        <Link
          href={href({ fiables: !reliable })}
          className={chip(reliable)}
          aria-pressed={reliable}
          title="Oculta las recetas que dan pérdidas y las que fabrican algo que casi no se vende"
        >
          {reliable ? "✓ " : ""}Solo rentables y que se venden
        </Link>
        <span className="shrink-0 pl-1 text-xs text-muted">Ordenar por</span>
        {(Object.keys(SORTS) as Sort[]).map((s) => (
          <Link key={s} href={href({ sort: s })} className={chip(s === sort)} title={SORT_TIPS[s]}>
            {SORTS[s]}
          </Link>
        ))}
      </div>
      <p className="flex items-center gap-1 text-xs text-muted">
        Toca una receta para ver sus materiales
        <Hint label="Cómo leer cada receta">
          <b>Derecha arriba</b>: lo que ganas por fabricarla y venderla (en verde si ganas, en rojo si pierdes) y el margen en %.
          <br />
          <b>Derecha abajo</b>: lo que cuestan los materiales.
          <br />
          <b>Izquierda</b>: si el producto se vende mucho o poco, ventas al día y el nivel de profesión que pide la receta.
        </Hint>
      </p>

      {typeof sp.msg === "string" && MESSAGES[sp.msg] && (
        <p className={`card text-sm ${MESSAGES[sp.msg].ok ? "text-good" : "text-bad"}`}>{MESSAGES[sp.msg].text}</p>
      )}
      {!settings.cutConfirmed && (
        <p className="card text-sm text-bad">La comisión de venta de esta casa está sin confirmar: el beneficio se calcula con un 5% provisional.</p>
      )}
      {!updatedAt && <p className="card text-sm text-muted">Aún no hay precios de esta casa. Ejecuta pnpm ingest.</p>}

      {rows.length === 0 ? (
        <p className="card text-sm text-muted">{q ? `Ninguna receta coincide con “${q}”.` : "Ninguna receta cumple el filtro ahora mismo."}</p>
      ) : (
        <ul className="list">
          {rows.slice(0, shown).map(({ recipe, calc }) => (
            <li key={recipe.id}>
              <RecipeItem
                recipe={recipe}
                calc={calc}
                houseId={house.id}
                info={info}
                recipeName={recipeName}
                lang={lang}
                offsets={settings.colorOffsets}
                back={href({})}
                needToken={adminTokenRequired()}
              />
            </li>
          ))}
        </ul>
      )}
      {rows.length > shown && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
          <span>
            Mostrando {shown} de {rows.length.toLocaleString("es-ES")} recetas
          </span>
          <Link href={`${href({})}&n=${shown + PAGE}`} scroll={false} className="btn-ghost text-sm">
            Ver {Math.min(PAGE, rows.length - shown)} más
          </Link>
        </div>
      )}

      <div className="space-y-1 text-xs text-muted">
        <p>
          <b>Coste</b>: cada material al precio más bajo entre la subasta (mercado actual), un vendedor y fabricarlo tú con tus
          profesiones ({settings.myProfessions.join(", ") || "ninguna elegida"}; se cambian en{" "}
          <Link href="/professions" className="underline">
            Profesiones → Mis profesiones
          </Link>
          ).
        </p>
        <p>
          <b>Venta</b>: el menor entre el mínimo actual y la mediana de 7 días, menos la comisión del {Math.round(settings.cut * 100)}%; o a un
          vendedor si paga más. El depósito no se resta porque se recupera al vender.
        </p>
        <p>
          <b>Mucho mercado</b>: el producto se vende mucho (≥ 500 al día, o ≥ 20 y rota la mitad de su stock al día). <b>Poco mercado</b>:
          menos de 5 ventas al día, o 1–2 subastas sin datos de ventas; su precio puede ser el de un solo vendedor. Las ventas son estimadas.
        </p>
      </div>
    </div>
  );
}

function RecipeItem({
  recipe,
  calc,
  houseId,
  info,
  recipeName,
  lang,
  offsets,
  back,
  needToken,
}: {
  recipe: RecipeRow;
  calc: CraftResult;
  houseId: number;
  info: ReadonlyMap<number, ItemInfo>;
  recipeName: ReadonlyMap<number, string>;
  lang: Lang;
  offsets: ColorOffsets;
  back: string;
  needToken: boolean;
}) {
  const profitClass = calc.profit === null ? "text-muted" : calc.profit > 0 ? "text-good" : "text-bad";
  const qty = Number(recipe.yields_qty);
  const product = recipe.yields_item === null ? null : info.get(recipe.yields_item);
  const itemName = (id: number) => pick(info.get(id)?.name, info.get(id)?.nameEs, lang) ?? `Objeto #${id}`;
  const badge = LIQUIDITY[calc.liquidity];
  const approx = recipe.skill_source === "estimate" || recipe.skill_source === "classic";
  const meta = [pick(recipe.category, recipe.category_es, lang), recipe.skill_req ? `nivel ${recipe.skill_req}${approx ? " aprox." : ""}` : null].filter(Boolean).join(" · ");
  const colors = recipe.skill_req
    ? colorsFor({ skillReq: recipe.skill_req, orange: recipe.orange, yellow: recipe.yellow, green: recipe.green, grey: recipe.grey }, offsets)
    : null;
  const isEnchant = recipe.yields_item === null && recipe.profession_slug === "enchanting";

  return (
    <details className="group">
      <summary className="row flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <ItemIcon src={product?.icon} quality={product?.quality} />
          <div className="min-w-0">
            <p className={`line-clamp-2 leading-snug font-medium q-${product?.quality ?? "COMMON"}`}>
              {pick(recipe.name_en, recipe.name_es, lang)}
              {qty !== 1 && <span className="text-muted"> ×{qty}</span>}
            </p>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
              {badge && <span className={`badge ${badge.className}`}>{badge.label}</span>}
              {calc.product?.soldPerDay != null && (
                <span>
                  <span className="font-mono text-fg tabular-nums">≈{calc.product.soldPerDay.toLocaleString("es-ES")}</span>/día
                </span>
              )}
              <span className="truncate">{meta}</span>
            </p>
          </div>
        </div>
        <div className="shrink-0 text-right font-mono text-sm" title="Arriba: lo que ganas por fabricación (margen %). Abajo: coste de los materiales.">
          <p className={profitClass}>
            {calc.profit === null ? "—" : `${calc.profit > 0 ? "+" : ""}${formatMoney(calc.profit)}`}
            {calc.margin !== null && <span className="text-xs"> ({Math.round(calc.margin * 100)}%)</span>}
          </p>
          <p className="mt-0.5 text-[11px] text-muted">
            coste {calc.cost === null ? (calc.knownCost > 0 ? <>&gt; <Money value={calc.knownCost} /></> : "—") : <Money value={calc.cost} />}
          </p>
        </div>
      </summary>

      <div className="space-y-2 border-t border-line bg-surface-2 px-4 py-3 text-sm">
        {calc.lines.length === 0 ? (
          <p className="text-muted">La API no indica los materiales de esta receta.</p>
        ) : (
          <ul className="space-y-1.5">
            {calc.lines.map((l) => (
              <li key={l.itemId} className="flex items-center justify-between gap-3">
                <Link href={`/item/${l.itemId}?house=${houseId}`} className="flex min-w-0 items-center gap-2">
                  <ItemIcon src={info.get(l.itemId)?.icon} quality={info.get(l.itemId)?.quality} size={20} />
                  <span className="truncate underline decoration-line underline-offset-2">
                    {l.qty} × {itemName(l.itemId)}
                  </span>
                </Link>
                <span className="shrink-0 text-right font-mono">
                  {l.total === null ? (
                    <span className="text-bad">sin precio</span>
                  ) : (
                    <>
                      {formatMoney(l.total)}
                      <span className="block text-[11px] text-muted">
                        {l.acquire?.via === "craft" && l.acquire.recipeId ? `fabricando (${recipeName.get(l.acquire.recipeId) ?? "receta"})` : VIA[l.acquire!.via]}
                      </span>
                    </>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}

        {isEnchant ? (
          <p className="border-t border-line pt-2 text-xs text-muted">Los encantamientos se aplican a un objeto: no se venden en la subasta, solo su coste es útil.</p>
        ) : (
          <dl className="space-y-1 border-t border-line pt-2">
            <Row label="Precio de venta (unidad)" value={calc.sellUnit === null ? "sin datos" : formatMoney(calc.sellUnit)} />
            {calc.product && <Row label="Mínimo ahora · mediana 7 d" value={`${formatMoney(calc.product.min)} · ${formatMoney(calc.product.market7d)}`} />}
            {calc.product && <Row label="En venta" value={`${calc.product.qty} uds en ${calc.product.numAuctions} subastas`} />}
            <Row label="Vender en la subasta (neto)" value={calc.ahRevenue === null ? "sin datos" : formatMoney(calc.ahRevenue)} />
            <Row label="Vender a un vendedor" value={formatMoney(calc.vendorRevenue)} />
            {calc.deposit && <Row label="Depósito 2 h · 24 h" value={`${formatMoney(calc.deposit.h2)} · ${formatMoney(calc.deposit.h24)}`} />}
          </dl>
        )}

        {recipe.yields_item !== null && (
          <Link href={`/item/${recipe.yields_item}?house=${houseId}`} className="inline-block py-1 text-xs text-gold underline">
            Ver historial de {itemName(recipe.yields_item)}
          </Link>
        )}
        {recipe.yields_item === null && !isEnchant && (
          <p className="text-xs text-muted">La API no indica qué objeto fabrica esta receta, así que no se puede calcular el beneficio.</p>
        )}

        <SkillEditor recipe={recipe} colors={colors} back={back} needToken={needToken} />
      </div>
    </details>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-muted">{label}</dt>
      <dd className="text-right font-mono">{value}</dd>
    </div>
  );
}

const COLOR_FIELDS = [
  { key: "orange", label: "Naranja", className: "text-[#f0933f]" },
  { key: "yellow", label: "Amarillo", className: "text-[#e5d35b]" },
  { key: "green", label: "Verde", className: "text-good" },
  { key: "grey", label: "Gris", className: "text-muted" },
] as const;

/** Niveles de la receta y formulario para corregirlos con lo que ves en el juego. */
function SkillEditor({
  recipe,
  colors,
  back,
  needToken,
}: {
  recipe: RecipeRow;
  colors: { orange: number; yellow: number; green: number; grey: number } | null;
  back: string;
  needToken: boolean;
}) {
  return (
    <details className="border-t border-line pt-2 text-xs">
      <summary className="cursor-pointer py-1 text-muted">
        Niveles de color:{" "}
        {colors ? (
          <>
            {COLOR_FIELDS.map((f, i) => (
              <span key={f.key} className={f.className}>
                {colors[f.key]}
                {i < 3 ? " · " : ""}
              </span>
            ))}{" "}
            ({SOURCE[recipe.skill_source ?? "estimate"]}) · <span className="text-gold">✎ corregir</span>
          </>
        ) : (
          <>
            desconocido · <span className="text-gold">✎ añadir</span>
          </>
        )}
      </summary>
      <form action={saveRecipeSkill} className="mt-2 space-y-2">
        <input type="hidden" name="recipeId" value={recipe.id} />
        <input type="hidden" name="back" value={back} />
        <p className="text-muted">
          Si en el juego no coincide, pon el nivel de profesión a partir del cual la receta se ve naranja, amarillo, verde y gris. El
          planificador usará tus números.
        </p>
        <div className="grid grid-cols-4 gap-2">
          {COLOR_FIELDS.map((f) => (
            <label key={f.key}>
              <span className={f.className}>{f.label}</span>
              <input className="input mt-1 px-2" type="number" name={f.key} min={1} max={375} defaultValue={colors?.[f.key]} inputMode="numeric" required />
            </label>
          ))}
        </div>
        {needToken && <input name="token" type="password" required placeholder="Contraseña" className="input" autoComplete="current-password" aria-label="Contraseña de administración" />}
        <div className="flex gap-2">
          <button className="btn flex-1">Guardar niveles</button>
          {recipe.skill_source === "manual" && (
            <button name="reset" value="1" formNoValidate className="btn-ghost min-h-11 text-muted">
              Quitar corrección
            </button>
          )}
        </div>
      </form>
    </details>
  );
}
