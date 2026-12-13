/** Ayudas comunes para las respuestas de Supabase. */

type Result<T> = { data: T | null; error: { message: string } | null };

/** Devuelve los datos o lanza el error de Supabase. */
export function unwrap<T>(res: Result<T>): T {
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
}

/** Como unwrap, esperando la consulta. */
export async function must<T>(p: PromiseLike<{ data: T; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await p;
  if (error) throw new Error(error.message);
  return data;
}

/** Parte una lista en trozos (las consultas `in` y los insert tienen límite de tamaño). */
export function chunks<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}
