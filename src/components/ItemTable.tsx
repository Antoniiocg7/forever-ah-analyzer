import Link from "next/link";
import type { ReactNode } from "react";
import { ItemIcon } from "@/components/ItemIcon";

/**
 * Lista de objetos con columnas: en escritorio es una tabla (cabeceras que ordenan, cifras alineadas
 * a la derecha); en el móvil, cada fila enseña el nombre, la cifra principal y las columnas marcadas `mobile`.
 */
export type Column = {
  label: string;
  /** Enlace que ordena por esta columna (si se puede). */
  sortHref?: string;
  active?: boolean;
  /** Sentido del orden activo (por defecto, de mayor a menor). */
  dir?: "asc" | "desc";
  title?: string;
};

export type Cell = {
  value: ReactNode;
  /** En el móvil se ve debajo del nombre, como «etiqueta valor». */
  mobile?: boolean;
  /** En el móvil, sin la etiqueta delante (cuando el valor ya se explica solo). */
  bare?: boolean;
  className?: string;
};

const template = (n: number) => `minmax(0,1fr) repeat(${n}, minmax(5.5rem, auto)) minmax(7.5rem, auto)`;

export function ItemTable({ columns, primary, children }: { columns: Column[]; primary: Column; children: ReactNode }) {
  return (
    <div className="list">
      <div
        className="hidden items-end gap-4 bg-surface-2/60 px-4 py-2 text-xs text-muted sm:grid"
        style={{ gridTemplateColumns: template(columns.length) }}
        role="presentation"
      >
        <span>Objeto</span>
        {[...columns, primary].map((c) => (
          <HeaderCell key={c.label} col={c} />
        ))}
      </div>
      <ul className="divide-y divide-line">{children}</ul>
    </div>
  );
}

function HeaderCell({ col }: { col: Column }) {
  const cls = `text-right whitespace-nowrap ${col.active ? "font-semibold text-gold" : ""}`;
  if (!col.sortHref)
    return (
      <span className={cls} title={col.title}>
        {col.label}
      </span>
    );
  return (
    <Link href={col.sortHref} scroll={false} className={`${cls} underline-offset-2 hover:text-fg hover:underline`} title={col.title ?? `Ordenar por ${col.label.toLowerCase()}`} aria-current={col.active ? "true" : undefined}>
      {col.label}
      {col.active && <span aria-hidden> {col.dir === "asc" ? "↑" : "↓"}</span>}
    </Link>
  );
}

export function ItemTableRow({
  href,
  icon,
  quality,
  name,
  tags,
  columns,
  cells,
  primary,
  primarySub,
  rank,
}: {
  href: string;
  icon: string | null | undefined;
  quality: string | null | undefined;
  name: ReactNode;
  tags?: ReactNode;
  columns: Column[];
  cells: Cell[];
  primary: ReactNode;
  /** Solo en el móvil, bajo la cifra principal (en escritorio ya están las columnas). */
  primarySub?: ReactNode;
  /** Puesto en un ranking (se ve delante del icono). */
  rank?: number;
}) {
  const q = quality ?? "COMMON";
  const mobileCells = cells.map((c, i) => ({ ...c, label: columns[i]?.label })).filter((c) => c.mobile);
  return (
    <li>
      <Link href={href} className="row block px-4 py-3 sm:grid sm:items-center sm:gap-4" style={{ gridTemplateColumns: template(columns.length) }}>
        <div className="flex min-w-0 items-center gap-3">
          {rank !== undefined && (
            <span className={`w-7 shrink-0 text-right font-mono text-sm tabular-nums ${rank <= 3 ? "font-semibold text-gold" : "text-muted"}`} aria-label={`Puesto ${rank}`}>
              {rank}
            </span>
          )}
          <ItemIcon src={icon} quality={q} />
          <div className="min-w-0 flex-1">
            <p className={`line-clamp-2 leading-snug font-medium q-${q}`}>{name}</p>
            {tags && <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted">{tags}</div>}
            {mobileCells.length > 0 && (
              <p className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted sm:hidden">
                {mobileCells.map((c) => (
                  <span key={c.label}>
                    {!c.bare && <>{c.label} </>}
                    <span className={`font-mono text-fg tabular-nums ${c.className ?? ""}`}>{c.value}</span>
                  </span>
                ))}
              </p>
            )}
          </div>
          <div className="shrink-0 text-right sm:hidden">
            <div className="font-mono text-sm">{primary}</div>
            {primarySub && <div className="text-xs text-muted">{primarySub}</div>}
          </div>
        </div>
        {cells.map((c, i) => (
          <div key={i} className={`hidden text-right font-mono text-sm tabular-nums sm:block ${c.className ?? ""}`}>
            {c.value}
          </div>
        ))}
        <div className="hidden text-right font-mono text-sm sm:block">{primary}</div>
      </Link>
    </li>
  );
}
