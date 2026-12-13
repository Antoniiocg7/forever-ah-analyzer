import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-lg space-y-5 py-10 text-center">
      <p className="eyebrow">No encontrado</p>
      <h1 className="text-2xl font-semibold tracking-tight">No conozco esta página u objeto</h1>
      <p className="text-sm text-muted">
        Puede que el ID no exista en WoW Forever o que nunca haya salido en esta casa de subastas. Búscalo por su nombre:
      </p>
      <form action="/precios" className="flex gap-2">
        <input className="input" type="search" name="q" placeholder="Nombre o ID del objeto" aria-label="Buscar objeto" enterKeyHint="search" autoFocus />
        <button className="btn shrink-0">Buscar</button>
      </form>
      <div className="flex flex-wrap justify-center gap-2 text-sm">
        <Link href="/precios" className="btn-ghost">
          Precios
        </Link>
        <Link href="/deals" className="btn-ghost">
          Chollos
        </Link>
        <Link href="/professions" className="btn-ghost">
          Profesiones
        </Link>
      </div>
    </div>
  );
}
