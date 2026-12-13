import type { LedgerRow } from "../ledger-stats";

export type PostMarket = {
  min: number | null;
  /** Primer precio con volumen si el mínimo es un cebo. */
  realMin: number | null;
  market7d: number | null;
};

/** Si el mínimo está por debajo de esta parte del precio normal, el mercado está hundido. */
export const DUMP_RATIO = 0.85;

export type PostSuggestion =
  | { kind: "undercut"; price: number }
  | { kind: "bait"; price: number }
  | { kind: "alone"; price: number }
  | { kind: "dumped"; price: number; normal: number }
  | { kind: "unknown" };

/**
 * A cuánto publicar.
 * - Normal: 1 cobre por debajo del más barato (o del primer precio con volumen, si hay un cebo).
 * - Nadie vende: al precio normal (mediana de 7 días).
 * - Mercado hundido (mínimo < 85% de lo normal): igual se propone rebajar, pero avisando de que esperar
 *   puede rendir más (`normal`). La decisión depende de cuánto tarde en recuperarse.
 */
export function suggestPost(m: PostMarket | undefined): PostSuggestion {
  if (!m) return { kind: "unknown" };
  const base = m.realMin ?? m.min;
  if (base === null || base <= 0) return m.market7d ? { kind: "alone", price: m.market7d } : { kind: "unknown" };
  const price = Math.max(1, base - 1);
  if (m.market7d && base < m.market7d * DUMP_RATIO) return { kind: "dumped", price, normal: m.market7d };
  return m.realMin !== null ? { kind: "bait", price } : { kind: "undercut", price };
}

export type OpenAuction = { itemId: number; name: string | null; qty: number; unitPrice: number; at: string };

/** Lo más que dura una subasta: 24 h (duraciones 2/8/24 h, CLAUDE.md). */
export const MAX_AUCTION_HOURS = 24;

/**
 * Tus subastas que probablemente siguen publicadas, a partir del libro de AHledger: cada publicación
 * de las últimas 24 h menos lo que después se vendió, se canceló o caducó de ese objeto (por orden,
 * primero lo más antiguo). Es aproximado: el libro no une cada venta con su publicación.
 */
export function openAuctions(ledger: LedgerRow[], now = new Date()): OpenAuction[] {
  const cutoff = now.getTime() - MAX_AUCTION_HOURS * 3_600_000;
  const byItem = new Map<number, LedgerRow[]>();
  for (const r of ledger) {
    if (r.item_id === null) continue;
    let list = byItem.get(r.item_id);
    if (!list) byItem.set(r.item_id, (list = []));
    list.push(r);
  }
  const out: OpenAuction[] = [];
  for (const [itemId, rows] of byItem) {
    const sorted = [...rows].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
    const queue: OpenAuction[] = [];
    for (const r of sorted) {
      if (r.kind === "post") {
        queue.push({ itemId, name: r.name, qty: r.qty, unitPrice: Math.round(r.price / Math.max(1, r.qty)), at: r.at });
      } else if (r.kind === "sale" || r.kind === "cancel" || r.kind === "expire") {
        let left = r.qty;
        while (left > 0 && queue.length) {
          const take = Math.min(left, queue[0].qty);
          queue[0].qty -= take;
          left -= take;
          if (queue[0].qty === 0) queue.shift();
        }
      }
    }
    out.push(...queue.filter((q) => Date.parse(q.at) >= cutoff));
  }
  return out.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

export type UndercutStatus = { kind: "cheapest" } | { kind: "undercut"; currentMin: number; suggestion: PostSuggestion } | { kind: "unknown" };

/** ¿Te han rebajado? Compara tu precio con el más barato de ahora (sin cebos). */
export function undercutStatus(a: OpenAuction, m: PostMarket | undefined): UndercutStatus {
  const base = m ? (m.realMin ?? m.min) : null;
  if (base === null) return { kind: "unknown" };
  if (base >= a.unitPrice) return { kind: "cheapest" };
  return { kind: "undercut", currentMin: base, suggestion: suggestPost(m) };
}
