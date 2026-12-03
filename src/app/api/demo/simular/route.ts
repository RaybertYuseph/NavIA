import { z } from 'zod';
import { withDemoFiscal } from '@/lib/demoDay';
import { createServerClient } from '@/lib/supabase/server';

const DEMO = process.env.NEXT_PUBLIC_DEMO === '1';
const body = z.object({ action: z.enum(['start', 'tick']) });

/**
 * Solo en la demo. `start` crea las salidas de ejemplo de hoy (si aún no hay); lo hace el fiscal que
 * pide (su propia línea) o, si no, el fiscal de la demo pública, y si quien pide es conductor, una de esas salidas es suya. `tick` mueve las simuladas.
 */
export async function POST(req: Request) {
  if (!DEMO) return new Response('No encontrado', { status: 404 });
  const supabase = await createServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return new Response('No autorizado', { status: 401 });

  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: 'Datos inválidos' }, { status: 400 });

  if (parsed.data.action === 'tick') {
    const { data, error } = await supabase.rpc('demo_tick');
    if (error) return Response.json({ error: error.message }, { status: 500 });
    return Response.json({ moved: data });
  }

  const { data: me } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle();
  const driver = me?.role === 'driver' ? user.id : null;
  // Un fiscal (como el de la línea privada del presentador) simula SU línea con su propia sesión.
  const own = me?.role === 'coordinator' || me?.role === 'admin';
  const simulate = async (fiscal: typeof supabase) => {
    const { data, error } = await fiscal.rpc('simulate_demo_day', { p_driver_id: driver });
    if (error) throw error;
    return data as number;
  };
  try {
    const created = own ? await simulate(supabase) : await withDemoFiscal(simulate);
    return Response.json({ created });
  } catch (e) {
    return Response.json({ error: (e as { message?: string }).message ?? 'No se pudo simular' }, { status: 500 });
  }
}
