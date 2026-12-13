"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { formatMoney } from "@/lib/money";

type Hit = { id: number; name: string; icon: string | null; quality: string | null; min: number | null };

/** Escribiendo en un campo de texto no saltan los atajos. */
export function isTyping(e: KeyboardEvent) {
  const t = e.target as HTMLElement | null;
  return !!t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName));
}

/**
 * Buscador global: botón en la cabecera y paleta con autocompletar.
 * Se abre con «/» o Ctrl/⌘ + K. Enter abre el objeto marcado o, si no hay, la búsqueda en Precios.
 */
export function GlobalSearch() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [sel, setSel] = useState(-1);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === "k" && (e.metaKey || e.ctrlKey)) || (e.key === "/" && !isTyping(e))) {
        e.preventDefault();
        setOpen(true);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) return;
    const ctl = new AbortController();
    const t = setTimeout(() => {
      fetch(`/api/buscar?q=${encodeURIComponent(term)}`, { signal: ctl.signal })
        .then((r) => r.json())
        .then((d: { items: Hit[] }) => {
          setHits(d.items);
          setSel(d.items.length ? 0 : -1);
        })
        .catch(() => {});
    }, 180);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
  }, [q]);

  const shown = q.trim().length < 2 ? [] : hits;
  const close = () => {
    setOpen(false);
    setQ("");
    setHits([]);
    setSel(-1);
  };
  const go = (href: string) => {
    close();
    router.push(href);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex h-9 items-center gap-2 rounded-full border border-line bg-surface/70 px-3 text-sm text-muted transition-colors hover:border-line-strong hover:text-fg"
        aria-label="Buscar objeto"
        title="Buscar objeto ( / o Ctrl+K )"
      >
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" strokeLinecap="round" />
        </svg>
        <kbd className="hidden rounded border border-line px-1.5 font-sans text-xs xl:inline">/</kbd>
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 px-3 pt-[12vh] backdrop-blur-sm" onPointerDown={(e) => e.target === e.currentTarget && close()}>
          <div role="dialog" aria-modal="true" aria-label="Buscar objeto" className="w-full max-w-lg overflow-hidden rounded-2xl border border-line-strong bg-surface shadow-2xl">
            <form
              role="search"
              onSubmit={(e) => {
                e.preventDefault();
                const hit = shown[sel];
                if (hit) go(`/item/${hit.id}`);
                else if (q.trim()) go(`/precios?q=${encodeURIComponent(q.trim())}`);
              }}
              className="flex items-center gap-2 border-b border-line px-4"
            >
              <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0 text-muted" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.5-3.5" strokeLinecap="round" />
              </svg>
              <input
                ref={input}
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") close();
                  else if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setSel((s) => Math.min(shown.length - 1, s + 1));
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setSel((s) => Math.max(-1, s - 1));
                  }
                }}
                placeholder="Nombre o ID del objeto"
                className="h-14 w-full bg-transparent text-base text-fg placeholder:text-faint focus:outline-none"
                role="combobox"
                aria-expanded={shown.length > 0}
                aria-controls="buscador-resultados"
                aria-activedescendant={sel >= 0 ? `hit-${shown[sel]?.id}` : undefined}
                autoComplete="off"
                enterKeyHint="search"
              />
              <kbd className="hidden shrink-0 rounded border border-line px-1.5 text-xs text-muted sm:inline">Esc</kbd>
            </form>
            <ul id="buscador-resultados" role="listbox" className="max-h-[50vh] overflow-y-auto py-1">
              {shown.map((h, i) => (
                <li key={h.id} id={`hit-${h.id}`} role="option" aria-selected={i === sel}>
                  <button
                    type="button"
                    onClick={() => go(`/item/${h.id}`)}
                    onMouseEnter={() => setSel(i)}
                    className={`flex w-full items-center gap-3 px-4 py-2 text-left ${i === sel ? "bg-surface-2" : ""}`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {h.icon ? <img src={h.icon} alt="" width={28} height={28} className={`rounded-md border q-border-${h.quality ?? "COMMON"}`} /> : <span className="h-7 w-7 rounded-md bg-surface-3" />}
                    <span className={`min-w-0 flex-1 truncate q-${h.quality ?? "COMMON"}`}>{h.name}</span>
                    <span className="shrink-0 font-mono text-xs text-muted">{formatMoney(h.min)}</span>
                  </button>
                </li>
              ))}
              {q.trim().length >= 2 && (
                <li>
                  <button
                    type="button"
                    onClick={() => go(`/precios?q=${encodeURIComponent(q.trim())}`)}
                    className="flex w-full items-center gap-2 px-4 py-2.5 text-left text-sm text-gold hover:bg-surface-2"
                  >
                    Ver todos los resultados de «{q.trim()}» en Precios →
                  </button>
                </li>
              )}
              {q.trim().length < 2 && <li className="px-4 py-3 text-sm text-muted">Escribe al menos 2 letras. ↑↓ para elegir, Enter para abrir.</li>}
            </ul>
          </div>
        </div>
      )}
    </>
  );
}
