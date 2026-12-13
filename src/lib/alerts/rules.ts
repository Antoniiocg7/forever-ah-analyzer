import { formatMoney } from "../money";
import { esc } from "../telegram";

/** Qué avisar y cuándo (settings.alerts). */
export type AlertSettings = {
  enabled: boolean;
  /** Beneficio mínimo de un chollo para avisar, en cobre. */
  minDealProfit: number;
  /** Máximo de avisos de chollos por ejecución (las demás se quedan para el resumen). */
  maxPerRun: number;
  /** Hora (Polonia) del resumen diario. */
  dailyHour: number;
  lang: "en" | "es";
  /** Profesiones a vigilar: avisa si subir de `from` a `to` está barato. */
  leveling: { slug: string; from: number; to: number }[];
};

export const DEFAULT_ALERTS: AlertSettings = { enabled: true, minDealProfit: 50000, maxPerRun: 5, dailyHour: 9, lang: "en", leveling: [] };

/** Horas de antispam por tipo (CLAUDE.md: como mucho una alerta por objeto cada 6 h). */
export const COOLDOWN_HOURS = { deal: 6, watch: 6, leveling: 24, reset: 12, event: 72, wish: 24, undercut: 6 } as const;

export type Alert = { key: string; kind: "deal" | "watch" | "leveling" | "reset" | "event" | "wish" | "undercut" | "digest" | "test"; itemId?: number; html: string };

export type DealCandidate = {
  itemId: number;
  name: string;
  min: number;
  market7d: number;
  units: number;
  cost: number;
  depthProfit: number;
  soldPerDay: number;
  /** Precio máximo por unidad al que sigue compensando. */
  maxBuy?: number;
};

export type WatchCandidate = { itemId: number; name: string; target: number; direction: "below" | "above"; min: number | null };

export type LevelingCandidate = { slug: string; name: string; from: number; to: number; cost: number; medianCost: number };

const link = (base: string, path: string, text: string) => `<a href="${esc(base + path)}">${esc(text)}</a>`;

/** Chollos para revender que superan el beneficio mínimo y no se han avisado en 6 h. */
export function dealAlerts(deals: DealCandidate[], s: AlertSettings, recent: ReadonlySet<string>, base: string): Alert[] {
  return deals
    .filter((d) => d.depthProfit >= s.minDealProfit && !recent.has(`deal:${d.itemId}`))
    .sort((a, b) => b.depthProfit - a.depthProfit)
    .slice(0, s.maxPerRun)
    .map((d) => ({
      key: `deal:${d.itemId}`,
      kind: "deal",
      itemId: d.itemId,
      html:
        `💰 <b>Chollo</b>: ${link(base, `/item/${d.itemId}`, d.name)}\n` +
        `Compra ${d.units} por ${formatMoney(d.cost)} (desde ${formatMoney(d.min)}${d.maxBuy ? `, no pagues más de ${formatMoney(d.maxBuy)}/ud` : ""}) y revende a ${formatMoney(d.market7d)}.\n` +
        `Beneficio estimado: <b>+${formatMoney(d.depthProfit)}</b> · ≈${d.soldPerDay} vendidos/día`,
    }));
}

export type UndercutCandidate = { itemId: number; name: string; qty: number; myPrice: number; currentMin: number; suggested: number | null };

/** Alguien ha publicado más barato que una subasta tuya (según tu libro de AHledger). */
export function undercutAlerts(items: UndercutCandidate[], recent: ReadonlySet<string>, base: string): Alert[] {
  return items
    .filter((u) => u.currentMin < u.myPrice && !recent.has(`undercut:${u.itemId}`))
    .map((u) => ({
      key: `undercut:${u.itemId}`,
      kind: "undercut",
      itemId: u.itemId,
      html:
        `✂️ Te han rebajado ${link(base, `/item/${u.itemId}`, u.name)} (${u.qty} uds)\n` +
        `Tú: ${formatMoney(u.myPrice)} · ahora: <b>${formatMoney(u.currentMin)}</b>` +
        (u.suggested !== null ? ` · vuelve a publicar a ${formatMoney(u.suggested)}` : ""),
    }));
}

/** Objetos de la lista de seguimiento que cruzan su precio objetivo. */
export function watchAlerts(items: WatchCandidate[], recent: ReadonlySet<string>, base: string): Alert[] {
  return items
    .filter((w) => w.min !== null && (w.direction === "below" ? w.min <= w.target : w.min >= w.target) && !recent.has(`watch:${w.itemId}`))
    .map((w) => ({
      key: `watch:${w.itemId}`,
      kind: "watch",
      itemId: w.itemId,
      html:
        `🔔 ${link(base, `/item/${w.itemId}`, w.name)} está a <b>${formatMoney(w.min)}</b>\n` +
        `Tu aviso: ${w.direction === "below" ? "por debajo de" : "por encima de"} ${formatMoney(w.target)}`,
    }));
}

/** Avisa si subir una profesión cuesta un 15% menos que en una semana normal (CLAUDE.md, Fase 4). */
export function levelingAlerts(results: LevelingCandidate[], recent: ReadonlySet<string>, base: string): Alert[] {
  return results
    .filter((r) => r.medianCost > 0 && r.cost <= r.medianCost * 0.85 && !recent.has(`leveling:${r.slug}`))
    .map((r) => ({
      key: `leveling:${r.slug}`,
      kind: "leveling",
      html:
        `📉 <b>Buen momento para subir ${esc(r.name)}</b> (${r.from} → ${r.to})\n` +
        `Ahora cuesta ${formatMoney(r.cost)}, un ${Math.round((1 - r.cost / r.medianCost) * 100)}% menos que una semana normal (${formatMoney(r.medianCost)}).\n` +
        link(base, `/professions/${r.slug}/plan?from=${r.from}&to=${r.to}`, "Ver la ruta y la lista de la compra"),
    }));
}

export type ResetCandidateAlert = { itemId: number; name: string; prevMin: number; newMin: number; market: number; units: number; cost: number; minNow: number | null };

/**
 * Resets de otros recién detectados (en la última descarga) en los que se ha movido al menos el
 * beneficio mínimo de chollo. Sirve para vender lo que tengas mientras el precio está alto.
 */
export function resetAlerts(events: ResetCandidateAlert[], s: AlertSettings, recent: ReadonlySet<string>, base: string): Alert[] {
  return events
    .filter((e) => e.cost >= s.minDealProfit && !recent.has(`reset:${e.itemId}`))
    .sort((a, b) => b.cost - a.cost)
    .slice(0, s.maxPerRun)
    .map((e) => {
      const sellAt = (e.minNow ?? e.newMin) - 1;
      return {
        key: `reset:${e.itemId}`,
        kind: "reset",
        itemId: e.itemId,
        html:
          `🚨 <b>Reset</b> en ${link(base, `/item/${e.itemId}`, e.name)}
` +
          `Alguien compró ${e.units} por ${formatMoney(e.cost)}. Mínimo ${formatMoney(e.prevMin)} → <b>${formatMoney(e.newMin)}</b> ` +
          `(normal ${formatMoney(e.market)}).
` +
          `Si tienes, vende a ${formatMoney(sellAt)}. Si no, no compres caro: puede caerse.`,
      };
    });
}

export type EventAlertInput = {
  slug: string;
  name: string;
  starts: string;
  phase: "during" | "soon" | "far" | "past";
  daysUntil: number;
  daysLeft: number;
  /** Días desde que empezó (0 = el primer día). */
  daysSinceStart: number;
  items: { itemId: number; name: string; min: number | null; action: "buy" | "sell" | "wait" | "watch" }[];
};

/**
 * Eventos de temporada: un aviso a 13–14 días ("compra lo que esté a precio normal") y otro el
 * primer día ("vende"). La clave incluye la fecha de inicio, así que cada aparición avisa una vez.
 */
export function eventAlerts(events: EventAlertInput[], recent: ReadonlySet<string>, base: string): Alert[] {
  const out: Alert[] = [];
  const line = (i: EventAlertInput["items"][number]) => `• ${link(base, `/item/${i.itemId}`, i.name)}${i.min !== null ? ` · ${formatMoney(i.min)}` : ""}`;
  for (const e of events) {
    if (e.phase === "soon" && e.daysUntil >= 13 && e.daysUntil <= 14) {
      const buys = e.items.filter((i) => i.action === "buy");
      const key = `event:${e.slug}:${e.starts}:buy`;
      if (buys.length === 0 || recent.has(key)) continue;
      out.push({
        key,
        kind: "event",
        html: [
          `📅 <b>${esc(e.name)}</b> en ${e.daysUntil} días`,
          "Aún a precio normal, buen momento para comprar:",
          ...buys.map(line),
          link(base, "/deals?tab=events", "Ver el evento"),
        ].join("\n"),
      });
    }
    if (e.phase === "during" && e.daysSinceStart <= 1 && e.items.length > 0) {
      const key = `event:${e.slug}:${e.starts}:sell`;
      if (recent.has(key)) continue;
      out.push({
        key,
        kind: "event",
        html: [
          `🎉 <b>${esc(e.name)}</b> ha empezado (quedan ${e.daysLeft} días)`,
          "Es cuando más se piden; si tienes, vende:",
          ...e.items.map(line),
          link(base, "/deals?tab=events", "Ver el evento"),
        ].join("\n"),
      });
    }
  }
  return out;
}

export type WishCandidate = { itemId: number; name: string; min: number | null; maxPrice: number | null; obtained: boolean };

/** Piezas de la lista de deseos que bajan de tu precio máximo (una vez al día como mucho). */
export function wishAlerts(items: WishCandidate[], recent: ReadonlySet<string>, base: string): Alert[] {
  return items
    .filter((w) => !w.obtained && w.min !== null && w.maxPrice !== null && w.min <= w.maxPrice && !recent.has(`wish:${w.itemId}`))
    .map((w) => ({
      key: `wish:${w.itemId}`,
      kind: "wish",
      itemId: w.itemId,
      html:
        `♥ <b>Lista de deseos</b>: ${link(base, `/item/${w.itemId}`, w.name)} está a <b>${formatMoney(w.min)}</b>\n` +
        `Tu máximo: ${formatMoney(w.maxPrice)}. ¡Cómprala!`,
    }));
}

/** Fecha y hora en Polonia. */
export function warsawNow(now: Date): { date: string; hour: number } {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Warsaw", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return { date: `${get("year")}-${get("month")}-${get("day")}`, hour: Number(get("hour")) };
}

/** Clave del resumen de hoy si ya toca enviarlo (a partir de la hora elegida, una vez al día). */
export function digestKeyDue(now: Date, dailyHour: number, sent: ReadonlySet<string>): string | null {
  const { date, hour } = warsawNow(now);
  const key = `digest:${date}`;
  return hour >= dailyHour && !sent.has(key) ? key : null;
}

export function digestHtml(args: {
  base: string;
  day: number | null;
  next: { name: string; daysUntil: number } | null;
  deals: DealCandidate[];
  buys: { itemId: number; name: string; min: number; market7d: number }[];
  leveling: LevelingCandidate[];
  hoursSinceIngest: number | null;
}): string {
  const { base } = args;
  const lines: string[] = ["☀️ <b>Resumen de la subasta</b>"];
  if (args.day !== null || args.next) {
    lines.push([args.day !== null ? `Día ${args.day}` : null, args.next ? `${esc(args.next.name)} en ${args.next.daysUntil} días` : null].filter(Boolean).join(" · "));
  }
  if (args.hoursSinceIngest !== null && args.hoursSinceIngest > 2.5) lines.push(`⚠️ La última descarga fue hace ${Math.round(args.hoursSinceIngest)} h.`);

  lines.push("", "<b>Mejores chollos para revender</b>");
  if (args.deals.length === 0) lines.push("Ninguno ahora mismo.");
  for (const d of args.deals.slice(0, 5)) lines.push(`• ${link(base, `/item/${d.itemId}`, d.name)}: +${formatMoney(d.depthProfit)} (${d.units} uds)`);

  if (args.buys.length) {
    lines.push("", "<b>Para las raids: comprar ahora</b>");
    for (const b of args.buys.slice(0, 5)) lines.push(`• ${link(base, `/item/${b.itemId}`, b.name)}: ${formatMoney(b.min)} (mediana ${formatMoney(b.market7d)})`);
  }
  if (args.leveling.length) {
    lines.push("", "<b>Subir profesiones</b>");
    for (const l of args.leveling) {
      const pct = l.medianCost > 0 ? Math.round((l.cost / l.medianCost - 1) * 100) : 0;
      lines.push(`• ${esc(l.name)} ${l.from}→${l.to}: ${formatMoney(l.cost)} (${pct > 0 ? "+" : ""}${pct}% frente a lo normal)`);
    }
  }
  lines.push("", link(base, "/deals", "Abrir chollos"));
  return lines.join("\n");
}
