import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Qué líneas ve cada quien. Conductores y fiscales (y el estudiante de una línea privada) ven solo
 * la suya; los demás ven las líneas públicas. Así la línea privada del presentador (migración 0021,
 * operators.private) no se mezcla con la demo pública en la feria. Es una separación de pantallas,
 * no de seguridad: la lectura sigue abierta por RLS. Sin la 0021, o si algo falla, no se filtra.
 */
const cache = new WeakMap<SupabaseClient, Promise<{ operators: string[]; routes: string[] } | null>>();

export function lineScope(supabase: SupabaseClient) {
  let scope = cache.get(supabase);
  if (!scope) {
    scope = load(supabase);
    cache.set(supabase, scope);
    // Un fallo de red no se queda guardado: la próxima consulta lo intenta de nuevo.
    void scope.then((s) => s ?? cache.delete(supabase));
  }
  return scope;
}

async function load(supabase: SupabaseClient) {
  try {
    const { data: auth } = await supabase.auth.getSession();
    const userId = auth.session?.user.id;
    if (!userId) return null;
    const { data: me } = await supabase.from('profiles').select('operator_id').eq('id', userId).maybeSingle();
    let operators: string[];
    if (me?.operator_id) operators = [me.operator_id as string];
    else {
      const { data, error } = await supabase.from('operators').select('id').eq('private', false);
      if (error || !data) return null;
      operators = data.map((o: { id: string }) => o.id);
    }
    const { data: routes, error } = await supabase.from('routes').select('id').in('operator_id', operators);
    if (error || !routes) return null;
    return { operators, routes: routes.map((r: { id: string }) => r.id) };
  } catch {
    return null;
  }
}
