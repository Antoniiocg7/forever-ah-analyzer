import { NextResponse, type NextRequest } from "next/server";
import { isConfigured } from "@/lib/env";
import { pick } from "@/lib/lang";
import { nameLang } from "@/lib/lang-server";
import { searchPrices, trackedHouses } from "@/lib/queries";

/** Autocompletar del buscador global: los 8 objetos en venta que más se venden y coinciden. */
export async function GET(req: NextRequest) {
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 60);
  if (q.length < 2 || !isConfigured()) return NextResponse.json({ items: [] });
  const [houses, lang] = await Promise.all([trackedHouses(), nameLang()]);
  const house = houses[0];
  if (!house) return NextResponse.json({ items: [] });
  const rows = await searchPrices(house.id, { q, sort: "sold", lang });
  const items = rows.slice(0, 8).map((r) => ({
    id: r.item_id,
    name: pick(r.name_en, r.name_es, lang) ?? `Objeto #${r.item_id}`,
    icon: r.icon_url,
    quality: r.quality,
    min: r.min_buyout,
  }));
  return NextResponse.json({ items }, { headers: { "Cache-Control": "private, max-age=60" } });
}
