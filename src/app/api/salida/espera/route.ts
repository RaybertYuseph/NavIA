import { z } from 'zod';
import { createServerClient } from '@/lib/supabase/server';

/** Conteo de estudiantes en espera (y, en el regreso, de bajadas) por parada de una salida (para el conductor, sin supabase-js en su bundle). */
export async function GET(req: Request) {
  const trip = z.guid().safeParse(new URL(req.url).searchParams.get('trip'));
  if (!trip.success) return Response.json({ error: 'Datos inválidos' }, { status: 400 });

  const supabase = await createServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return new Response('No autorizado', { status: 401 });

  // dropping (bajadas del regreso) llega con la 0024; sin ella se pide solo waiting.
  let res = await supabase.from('trips').select('waiting, dropping').eq('id', trip.data).maybeSingle();
  if (res.error?.code === '42703') res = await supabase.from('trips').select('waiting').eq('id', trip.data).maybeSingle();
  const { data, error } = res as { data: { waiting?: Record<string, number>; dropping?: Record<string, number> } | null; error: { message: string } | null };
  if (error) return Response.json({ error: error.message }, { status: 500 });
  if (!data) return Response.json({ error: 'No encontrada' }, { status: 404 });
  return Response.json({ waiting: data.waiting ?? {}, dropping: data.dropping ?? {} }, { headers: { 'Cache-Control': 'no-store' } });
}
