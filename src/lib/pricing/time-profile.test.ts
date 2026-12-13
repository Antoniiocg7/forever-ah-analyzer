import { describe, expect, it } from "vitest";
import type { PricePoint } from "../queries";
import { timeProfile } from "./time-profile";

// 7 días de datos horarios (diciembre: Polonia = UTC+1). A las 20:00 de Polonia se vende un 10% más caro,
// y el precio sube un 1% cada día (tendencia que no debe confundirse con la hora).
const start = Date.UTC(2026, 11, 6, 23); // 7-12 00:00 en Polonia
const hourly: PricePoint[] = [];
for (let d = 0; d < 7; d++) {
  for (let h = 0; h < 24; h++) {
    const t = start + (d * 24 + h) * 3_600_000;
    const base = 1000 * (1 + d * 0.01);
    hourly.push({ t, min: null, market: h === 20 ? base * 1.1 : base, qty: h === 20 ? 50 : 100, sold: h === 20 ? 9 : 3 });
  }
}

// 4 semanas de diarios: los sábados un 8% más caro.
const daily: PricePoint[] = [];
for (let d = 0; d < 28; d++) {
  const t = Date.UTC(2026, 10, 16, 12) + d * 86_400_000; // 16-11-2026 es lunes
  const sat = new Date(t).getUTCDay() === 6;
  daily.push({ t, min: null, market: sat ? 1080 : 1000, qty: 500, sold: sat ? 200 : 100 });
}

describe("timeProfile", () => {
  const p = timeProfile(hourly, daily);

  it("encuentra la hora más cara en hora de Polonia, sin confundirla con la tendencia", () => {
    expect(p.bestHour).toBe(20);
    expect(p.hours[20].price).toBeCloseTo(0.1, 2);
    expect(Math.abs(p.hours[3].price!)).toBeLessThan(0.01);
    expect(p.hours[20].stock).toBeCloseTo(-0.5, 2);
    expect(p.hours[20].sold).toBe(9);
  });

  it("encuentra el día de la semana más caro (lunes = 0)", () => {
    expect(p.bestDay).toBe(5);
    expect(p.weekdays[5].price).toBeCloseTo(0.08, 2);
    expect(p.weekdays[5].sold).toBe(200);
  });

  it("sin datos suficientes no se inventa nada", () => {
    const q = timeProfile(hourly.slice(0, 30), daily.slice(0, 3));
    expect(q.hours[10].price).toBeNull();
    expect(q.bestDay).toBeNull();
  });
});
