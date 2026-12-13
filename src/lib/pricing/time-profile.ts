import type { PricePoint } from "../queries";

/** Hora de Polonia (CLAUDE.md, Fase 5). */
const TZ = "Europe/Warsaw";
const fmt = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23", weekday: "short" });
const DOW: Record<string, number> = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };

function warsaw(t: number): { date: string; hour: number; dow: number } {
  const p = Object.fromEntries(fmt.formatToParts(new Date(t)).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour), dow: DOW[p.weekday] ?? 0 };
}

function median(xs: number[]): number | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

export type Bucket = {
  /** Precio frente a lo normal de ese día (o de esa semana): +0,05 = un 5% más caro. null = pocos datos. */
  price: number | null;
  /** Stock en venta frente a lo normal. */
  stock: number | null;
  /** Ventas estimadas medias (por hora o por día). */
  sold: number | null;
  samples: number;
};

export type TimeProfile = { hours: Bucket[]; weekdays: Bucket[]; bestHour: number | null; bestDay: number | null };

/** Muestras mínimas para fiarse de una casilla. */
const MIN_HOUR_SAMPLES = 3;
const MIN_DAY_SAMPLES = 2;

/**
 * ¿A qué hora y qué día se vende más caro? Para quitar la tendencia (un objeto que sube toda la semana),
 * cada precio se compara con lo normal de su entorno: por hora, la mediana de ese mismo día; por día,
 * la mediana de los 3 días de antes y de después. Después se promedia por hora (Polonia) y por día de la
 * semana. Con 7 días de datos horarios y unas semanas de diarios, es orientativo.
 */
export function timeProfile(hourly: PricePoint[], daily: PricePoint[]): TimeProfile {
  // Por hora.
  const byDate = new Map<string, PricePoint[]>();
  for (const p of hourly) {
    const { date } = warsaw(p.t);
    let list = byDate.get(date);
    if (!list) byDate.set(date, (list = []));
    list.push(p);
  }
  const hourAcc = Array.from({ length: 24 }, () => ({ price: [] as number[], stock: [] as number[], sold: [] as number[] }));
  for (const points of byDate.values()) {
    const mPrice = median(points.flatMap((p) => (p.market ? [p.market] : [])));
    const mQty = median(points.map((p) => p.qty));
    for (const p of points) {
      const b = hourAcc[warsaw(p.t).hour];
      if (p.market && mPrice) b.price.push(p.market / mPrice - 1);
      if (mQty) b.stock.push(p.qty / mQty - 1);
      if (p.sold !== null) b.sold.push(p.sold);
    }
  }
  const hours = hourAcc.map((b) => bucket(b, MIN_HOUR_SAMPLES));

  // Por día de la semana.
  const dayAcc = Array.from({ length: 7 }, () => ({ price: [] as number[], stock: [] as number[], sold: [] as number[] }));
  daily.forEach((p, i) => {
    const near = daily.slice(Math.max(0, i - 3), i + 4);
    const mPrice = median(near.flatMap((q) => (q.market ? [q.market] : [])));
    const mQty = median(near.map((q) => q.qty));
    const b = dayAcc[warsaw(p.t).dow];
    if (p.market && mPrice) b.price.push(p.market / mPrice - 1);
    if (mQty) b.stock.push(p.qty / mQty - 1);
    if (p.sold !== null) b.sold.push(p.sold);
  });
  const weekdays = dayAcc.map((b) => bucket(b, MIN_DAY_SAMPLES));

  return { hours, weekdays, bestHour: argmax(hours), bestDay: argmax(weekdays) };
}

function bucket(b: { price: number[]; stock: number[]; sold: number[] }, min: number): Bucket {
  const ok = b.price.length >= min;
  return { price: ok ? mean(b.price) : null, stock: ok ? mean(b.stock) : null, sold: ok ? mean(b.sold) : null, samples: b.price.length };
}

function argmax(bs: Bucket[]): number | null {
  let best: number | null = null;
  bs.forEach((b, i) => {
    if (b.price !== null && (best === null || b.price > bs[best].price!)) best = i;
  });
  return best;
}
