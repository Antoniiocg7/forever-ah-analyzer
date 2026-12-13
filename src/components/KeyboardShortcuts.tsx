"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { isTyping } from "@/components/GlobalSearch";

/** «g» y luego una letra lleva a cada apartado. */
const GO: Record<string, { href: string; label: string }> = {
  i: { href: "/", label: "Inicio" },
  p: { href: "/precios", label: "Precios" },
  c: { href: "/deals", label: "Chollos" },
  f: { href: "/reponer", label: "Qué fabricar hoy" },
  r: { href: "/professions", label: "Profesiones (recetas)" },
  v: { href: "/vendidos", label: "Más vendidos" },
  d: { href: "/deseos", label: "Deseos" },
  o: { href: "/cuenta", label: "Mi oro" },
};

/** Atajos de teclado globales y su chuleta (tecla «?»). */
export function KeyboardShortcuts() {
  const router = useRouter();
  const [help, setHelp] = useState(false);
  const pendingG = useRef(0);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e)) return;
      if (e.key === "Escape") return setHelp(false);
      if (e.key === "?") {
        e.preventDefault();
        return setHelp((h) => !h);
      }
      if (Date.now() - pendingG.current < 1200 && GO[e.key]) {
        e.preventDefault();
        pendingG.current = 0;
        setHelp(false);
        router.push(GO[e.key].href);
        return;
      }
      pendingG.current = e.key === "g" ? Date.now() : 0;
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [router]);

  if (!help) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4 backdrop-blur-sm" onPointerDown={(e) => e.target === e.currentTarget && setHelp(false)}>
      <div role="dialog" aria-modal="true" aria-label="Atajos de teclado" className="w-full max-w-sm space-y-3 rounded-2xl border border-line-strong bg-surface p-5 shadow-2xl">
        <h2 className="font-semibold">Atajos de teclado</h2>
        <dl className="space-y-1.5 text-sm">
          <Row keys={["/"]} label="Buscar un objeto" />
          <Row keys={["Ctrl", "K"]} label="Buscar (también ⌘K)" />
          {Object.entries(GO).map(([k, v]) => (
            <Row key={k} keys={["g", k]} label={v.label} />
          ))}
          <Row keys={["?"]} label="Mostrar u ocultar esta ayuda" />
        </dl>
        <button type="button" className="btn-ghost w-full text-sm" onClick={() => setHelp(false)}>
          Cerrar
        </button>
      </div>
    </div>
  );
}

function Row({ keys, label }: { keys: string[]; label: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-muted">{label}</dt>
      <dd className="flex gap-1">
        {keys.map((k) => (
          <kbd key={k} className="min-w-6 rounded border border-line bg-surface-2 px-1.5 text-center font-mono text-xs">
            {k}
          </kbd>
        ))}
      </dd>
    </div>
  );
}
