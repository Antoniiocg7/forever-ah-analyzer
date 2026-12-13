// Vuelve a pedir a Blizzard todas las fichas de objeto guardadas (precio de vendedor, nombre, calidad…).
// La ingesta horaria ya renueva 200 por hora; esto sirve para ponerlas todas al día de una vez.
// Uso: pnpm refresh-items
import { refreshStaleItems } from "../src/lib/ingest";
import { setup } from "./_setup";

async function main() {
  const { db, blizzard } = await setup();
  const { count } = await db.from("items").select("id", { count: "exact", head: true }).in("source", ["blizzard", "classic"]);
  const total = count ?? 0;
  console.log(`${total} fichas que renovar…`);
  let done = 0;
  for (let round = 0; round * 500 < total; round++) {
    done += await refreshStaleItems(db, blizzard, 500);
    console.log(`  ${done}/${total}`);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
