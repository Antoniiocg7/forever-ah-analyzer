import { Hint } from "@/components/Hint";
import type { Bucket, TimeProfile } from "@/lib/pricing/time-profile";

const DAYS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const DAYS_LONG = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];

const pct = (x: number) => `${x > 0 ? "+" : x < 0 ? "−" : ""}${Math.abs(Math.round(x * 100))}%`;

/** Color de una casilla: verde si se vende más caro que lo normal, rojo si más barato. */
function cellStyle(b: Bucket, scale: number) {
  if (b.price === null) return { backgroundColor: "var(--color-surface-3)", opacity: 0.4 };
  const strength = Math.min(1, Math.abs(b.price) / scale);
  const color = b.price >= 0 ? "var(--color-good)" : "var(--color-bad)";
  return { backgroundColor: `color-mix(in srgb, ${color} ${Math.round(10 + strength * 70)}%, transparent)` };
}

function title(b: Bucket, label: string) {
  if (b.price === null) return `${label}: pocos datos`;
  return `${label}: precio ${pct(b.price)}, stock ${pct(b.stock ?? 0)} frente a lo normal${b.sold !== null ? ` · ≈${Math.round(b.sold)} ventas` : ""} (${b.samples} muestras)`;
}

/** Mejor momento para vender: precio por hora (Polonia) y por día de la semana frente a lo normal. */
export function BestTime({ profile }: { profile: TimeProfile }) {
  const { hours, weekdays, bestHour, bestDay } = profile;
  if (bestHour === null && bestDay === null) return null;
  const scale = Math.max(0.03, ...[...hours, ...weekdays].map((b) => Math.abs(b.price ?? 0)));
  const cheapestHour = hours.reduce<number | null>((best, b, i) => (b.price !== null && (best === null || b.price < hours[best].price!) ? i : best), null);

  return (
    <section className="card space-y-3">
      <div className="flex items-center gap-1">
        <h2 className="text-sm font-semibold">Mejor momento para vender</h2>
        <Hint label="Cómo leerlo">
          Cada casilla compara el precio de mercado a esa hora (hora de Polonia) o ese día con lo normal de su entorno, para no confundirlo con la
          tendencia. <b>Verde</b>: más caro (buen momento para publicar). <b>Rojo</b>: más barato (buen momento para comprar). Pasa el dedo o el ratón por
          encima para ver el stock y las ventas. Con 7 días de datos por hora y unas semanas por día, es orientativo.
        </Hint>
      </div>
      <p className="text-sm text-muted">
        {bestHour !== null && hours[bestHour].price! > 0.01 ? (
          <>
            Más caro hacia las <b className="text-fg">{bestHour}:00</b> ({pct(hours[bestHour].price!)})
            {cheapestHour !== null && hours[cheapestHour].price! < -0.01 && (
              <>
                , más barato hacia las <b className="text-fg">{cheapestHour}:00</b> ({pct(hours[cheapestHour].price!)})
              </>
            )}
            .
          </>
        ) : (
          "La hora apenas cambia el precio."
        )}{" "}
        {bestDay !== null && weekdays[bestDay].price! > 0.01 && (
          <>
            El mejor día suele ser el <b className="text-fg">{DAYS_LONG[bestDay]}</b> ({pct(weekdays[bestDay].price!)}).
          </>
        )}
      </p>
      <div>
        <div className="grid grid-cols-12 gap-0.5 sm:grid-cols-24" role="img" aria-label="Precio por hora del día frente a lo normal">
          {hours.map((b, h) => (
            <div key={h} className="flex h-7 items-end justify-center rounded-sm text-[9px] text-muted" style={cellStyle(b, scale)} title={title(b, `${h}:00`)}>
              {h % 3 === 0 ? h : ""}
            </div>
          ))}
        </div>
        <p className="mt-1 text-[11px] text-faint">Por hora (Polonia)</p>
      </div>
      <div>
        <div className="grid grid-cols-7 gap-0.5" role="img" aria-label="Precio por día de la semana frente a lo normal">
          {weekdays.map((b, d) => (
            <div key={d} className="flex h-7 items-center justify-center rounded-sm text-[11px]" style={cellStyle(b, scale)} title={title(b, DAYS_LONG[d])}>
              {DAYS[d]}
            </div>
          ))}
        </div>
        <p className="mt-1 text-[11px] text-faint">Por día de la semana</p>
      </div>
    </section>
  );
}
