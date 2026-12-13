/** Minigráfica del precio de los últimos días. La tendencia va también en texto (para lectores de pantalla y por si no se distingue el color). */
export function Sparkline({ values, width = 64, height = 18 }: { values: number[] | undefined; width?: number; height?: number }) {
  if (!values || values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => [(i / (values.length - 1)) * (width - 2) + 1, height - 1 - ((v - min) / span) * (height - 2)] as const);
  const change = values[0] > 0 ? (values.at(-1)! - values[0]) / values[0] : 0;
  const pct = Math.round(change * 100);
  const tone = pct <= -3 ? "text-good" : pct >= 3 ? "text-bad" : "text-muted";
  const label = `Precio en ${values.length} días: ${pct === 0 ? "estable" : `${pct > 0 ? "sube" : "baja"} ${Math.abs(pct)}%`}`;
  return (
    <span className={`inline-flex items-center gap-1 ${tone}`} title={label}>
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label} className="overflow-visible">
        <polyline points={pts.map((p) => p.join(",")).join(" ")} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" opacity="0.85" />
        <circle cx={pts.at(-1)![0]} cy={pts.at(-1)![1]} r="1.8" fill="currentColor" />
      </svg>
    </span>
  );
}
