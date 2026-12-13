import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { supabaseEnv } from "./env";

let client: SupabaseClient | null = null;

/** Cliente con la service key. Solo para servidor y scripts: nunca lo importes en un componente cliente. */
export function supabaseAdmin(): SupabaseClient {
  // Guarda: si por error acabara en el navegador, mejor fallar que exponer la service key.
  if (typeof window !== "undefined") throw new Error("supabaseAdmin() solo puede usarse en el servidor");
  if (!client) {
    const env = supabaseEnv();
    client = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return client;
}

export type HouseRow = {
  id: number;
  region: string;
  name: string;
  faction: "alliance" | "horde" | "neutral" | "unknown";
  ruleset_guess: string | null;
  label: string | null;
  tracked: boolean;
  auction_count: number | null;
  probed_at: string | null;
};

export type LatestPriceRow = {
  house_id: number;
  fetched_at: string;
  item_id: number;
  min_buyout: number;
  p15_market: number;
  qty: number;
  num_auctions: number;
  /** Mediana del precio de mercado de los últimos 7 días. */
  market_7d: number | null;
  /** ESTIMACIÓN de ventas por día (media de 7 días). */
  sold_per_day: number | null;
  name_en: string | null;
  name_es: string | null;
  quality: string | null;
  icon_url: string | null;
  vendor_sell: number | null;
  vendor_buy: number | null;
  vendor_sold: boolean | null;
  /** 1 − mínimo / mediana de 7 días: 0,2 = un 20% más barato de lo normal. */
  discount: number | null;
  /** Unidades a ≤ 85% de la mediana y lo que cuestan (profundidad del chollo). */
  deal_units: number;
  deal_cost: number;
  /** Unidades por debajo de lo que paga el vendedor y la ganancia segura. */
  vendor_units: number;
  vendor_profit: number;
  /** Variación de la mediana diaria en la semana (0,1 = +10%). null con menos de 3 días. */
  trend: number | null;
  class: string | null;
  subclass: string | null;
  /** De dónde salen las ventas/día: media de la semana o últimas 24 h. */
  sold_source: "week" | "24h" | null;
  sold_hours: number | null;
  activity: "high" | "normal" | "low" | null;
  /** ESTIMACIÓN de unidades nuevas publicadas al día (reposición). */
  listed_per_day: number | null;
  /** Cebo: unidades sueltas muy baratas delante del mercado real, y el primer precio real. */
  bait_units: number | null;
  real_min: number | null;
  /** Oro que mueve al día: vendidos/día × precio normal (estimación). */
  gold_per_day: number | null;
};
