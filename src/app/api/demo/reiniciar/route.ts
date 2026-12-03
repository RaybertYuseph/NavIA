import { withDemoFiscal } from '@/lib/demoDay';
import { createServerClient } from '@/lib/supabase/server';

const DEMO = process.env.NEXT_PUBLIC_DEMO === '1';

/**
 * Solo en la demo: borra las salidas y esperas de hoy. Si quien pide es un fiscal (por ejemplo el
 * de la línea privada del presentador), reinicia SU línea con su propia sesión. Si no, lo hace con
 * la sesión del fiscal de la demo pública, para poder reiniciar desde la pantalla de entrada o el
 * menú de cualquier vista (las cuentas de la demo son públicas). Fuera de la demo no existe.
 */
export async function POST() {
  if (!DEMO) return new Response('No encontrado', { status: 404 });
  try {
    const own = await ownFiscal();
    const reset = async (fiscal: NonNullable<typeof own>) => {
      const { data, error } = await fiscal.rpc('reset_demo_today');
      if (error) throw error;
      return data as number;
    };
    const deleted = own ? await reset(own) : await withDemoFiscal(reset);
    return Response.json({ deleted: deleted ?? 0 });
  } catch (e) {
    return Response.json({ error: (e as { message?: string }).message ?? 'No se pudo reiniciar' }, { status: 500 });
  }
}

/** La sesión de quien pide, si es fiscal o admin; si no, null. */
async function ownFiscal() {
  const supabase = await createServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: me } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle();
  return me?.role === 'coordinator' || me?.role === 'admin' ? supabase : null;
}
