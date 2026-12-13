/**
 * Diferencia frente al precio normal, p. ej. «▼ 6 %». La flecha y el texto oculto
 * dicen lo mismo que el color, así no hace falta distinguir verde de rojo.
 * `pct` negativo = más barato de lo normal (bueno para comprar).
 */
export function PriceDelta({ pct, suffix, className = "" }: { pct: number; suffix?: string; className?: string }) {
  const cheaper = pct < 0;
  return (
    <span className={`badge ${cheaper ? "border-good/40 bg-good/10 text-good" : "border-bad/40 bg-bad/10 text-bad"} ${className}`}>
      <span aria-hidden>{cheaper ? "▼" : "▲"}</span>
      {Math.abs(pct)}%<span className="sr-only">{cheaper ? " más barato" : " más caro"}</span>
      {suffix && <> {suffix}</>}
    </span>
  );
}
