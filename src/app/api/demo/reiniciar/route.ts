import { withDemoFiscal } from '@/lib/demoDay';
import { createServerClient } from '@/lib/supabase/server';

const DEMO = process.env.NEXT_PUBLIC_DEMO === '1';

type Client = Awaited<ReturnType<typeof createServerClient>>;

/**
 * Solo en la demo: borra las salidas y esperas de hoy.
 * - Quien es de una línea privada (conductor o estudiante del presentador) reinicia SU línea con su
 *   propia sesión (reset_private_line_today, migración 0022), sin tocar la demo pública.
 * - Un fiscal reinicia su línea con su propia sesión.
 * - Los demás, con la sesión del fiscal de la demo pública, para poder reiniciar desde la pantalla
 *   de entrada o el menú de cualquier vista (las cuentas de la demo son públicas).
 * Fuera de la demo no existe.
 */
export async function POST() {
  if (!DEMO) return new Response('No encontrado', { status: 404 });
  try {
    const call = async (client: Client, fn: string) => {
      const { data, error } = await client.rpc(fn);
      if (error) throw error;
      return data as number;
    };
    const me = await whoAsks();
    const deleted = me?.private
      ? await call(me.client, 'reset_private_line_today')
      : me?.fiscal
        ? await call(me.client, 'reset_demo_today')
        : await withDemoFiscal((fiscal) => call(fiscal as Client, 'reset_demo_today'));
    return Response.json({ deleted: deleted ?? 0 });
  } catch (e) {
    return Response.json({ error: (e as { message?: string }).message ?? 'No se pudo reiniciar' }, { status: 500 });
  }
}

/** La sesión de quien pide, si es fiscal (o admin) y si su línea es privada. Sin sesión, null. */
async function whoAsks() {
  const client = await createServerClient();
  const { data: { user } } = await client.auth.getUser();
  if (!user) return null;
  const { data: me } = await client.from('profiles').select('role, operator_id').eq('id', user.id).maybeSingle();
  let isPrivate = false;
  if (me?.operator_id) {
    // Sin la 0021 la columna no existe: se trata como línea pública.
    const { data: op } = await client.from('operators').select('private').eq('id', me.operator_id).maybeSingle();
    isPrivate = (op as { private?: boolean } | null)?.private === true;
  }
  return { client, private: isPrivate, fiscal: me?.role === 'coordinator' || me?.role === 'admin' };
}
