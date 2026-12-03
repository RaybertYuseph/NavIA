import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { lineScope } from '@/lib/lineScope';
import { caracasDayRange } from '@/lib/time';

const DEMO = process.env.NEXT_PUBLIC_DEMO === '1';
const DEMO_FISCAL = 'fiscal@navia.test';

/** Día (inicio en UTC) ya preparado por esta instancia del servidor. */
let readyDay: string | null = null;

/**
 * Solo en modo demo: si hoy todavía no hay salidas, entra como el fiscal de la demo y llama a
 * reset_demo_today(), que deja las unidades sin activar para empezar el día (desde 0010 las
 * salidas no se copian: aparecen cuando un conductor se activa en la parada). Si hoy ya hay
 * salidas no toca nada, para no borrar una demo en curso. Si algo falla, la página sigue igual.
 */
export async function ensureDemoDay() {
  const { from, to } = caracasDayRange();
  if (readyDay === from) return;
  try {
    await withDemoFiscal(async (supabase) => {
      // Solo la línea de la demo pública: la línea privada del presentador no cuenta.
      const scope = await lineScope(supabase);
      let today = supabase.from('trips').select('id', { count: 'exact', head: true }).gte('scheduled_at', from).lt('scheduled_at', to);
      if (scope) today = today.in('route_id', scope.routes);
      const { count, error: countError } = await today;
      if (countError) throw countError;
      if (!count) {
        const { error: resetError } = await supabase.rpc('reset_demo_today');
        if (resetError) throw resetError;
      }
    });
    readyDay = from;
  } catch (e) {
    console.error('No se pudo preparar el día de la demo', e);
  }
}

/**
 * Solo en modo demo: corre `fn` con una sesión del fiscal de la demo (para lo que solo el fiscal
 * puede hacer, como reiniciar o simular el día). Fuera de la demo no hace nada y devuelve null.
 */
export async function withDemoFiscal<T>(fn: (supabase: SupabaseClient) => Promise<T>): Promise<T | null> {
  const password = (process.env.NEXT_PUBLIC_DEMO_PASSWORD ?? '').trim();
  if (!DEMO || !password) return null;
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!.trim(),
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!.trim(),
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const { error: authError } = await supabase.auth.signInWithPassword({ email: DEMO_FISCAL, password });
  if (authError) throw authError;
  try {
    return await fn(supabase);
  } finally {
    await supabase.auth.signOut({ scope: 'local' });
  }
}
