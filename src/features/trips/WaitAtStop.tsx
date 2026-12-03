'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { startDemoSimulation } from '@/features/guide/demoSim';
import { SelectField } from '@/components/SelectField';
import { distanceM } from '@/lib/geo';
import { createClient } from '@/lib/supabase/client';
import { formatHour } from '@/lib/time';
import { useGuide } from '@/features/guide/GuideProvider';
import { PracticeCard } from '@/features/guide/PracticeCard';
import { CHECK_GPS, WAIT_RANGE_LABEL, WAIT_RANGE_M } from '@/lib/waitRange';
import { boardingStops } from './derive';
import { askNotifyPermission, useStopAlert } from './stopAlert';
import { isLive, liveLabel, sortedStops, type Trip } from './types';

/** dropoff_stop_id: en el regreso, la parada donde se baja (0024). */
type MyWait = { trip_id: string; stop_id: string; dropoff_stop_id?: string | null };
type Point = { lat: number; lng: number };

const DEMO = process.env.NEXT_PUBLIC_DEMO === '1';
const OUT_OF_RANGE = `Debes estar a menos de ${WAIT_RANGE_LABEL} de tu parada para marcarla.`;
const NO_PERMISSION =
  'Necesito tu ubicación para confirmar que estás en la parada. Actívala en el candado junto a la dirección (Permisos → Ubicación) y prueba otra vez.';
const PENDING = 'Tu registro está pendiente: podrás marcar tu parada cuando el fiscal de la línea lo apruebe.';
const NO_FIX = 'No pude obtener tu ubicación. Revisa que el GPS esté encendido y prueba otra vez.';

function locate() {
  return new Promise<Point>((resolve, reject) => {
    if (!('geolocation' in navigator)) return reject(new Error('sin_gps'));
    // Tope propio: el timeout del navegador no corre mientras el aviso de permiso sigue abierto.
    const giveUp = setTimeout(() => reject(new Error('sin_respuesta')), 15_000);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        clearTimeout(giveUp);
        resolve({ lat: p.coords.latitude, lng: p.coords.longitude });
      },
      (e) => {
        clearTimeout(giveUp);
        reject(e);
      },
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 15_000 },
    );
  });
}

/** Si la camioneta ya está en la parada `stopId` o la pasó (o terminó la ruta). */
function reachedStop(trip: Trip | undefined, stopId: string) {
  if (!trip) return false;
  if (trip.status === 'finalizada') return true;
  const stops = sortedStops(trip);
  const myIdx = stops.findIndex((s) => s.id === stopId);
  const busIdx = stops.findIndex((s) => s.id === trip.current_stop_id);
  return busIdx >= 0 && myIdx >= 0 && busIdx >= myIdx;
}

function howFar(m: number) {
  return m >= 1000 ? `${(m / 1000).toFixed(1).replace('.', ',')} km` : `${Math.round(m)} m`;
}

/**
 * "Estoy en la parada": el estudiante marca dónde espera una salida de hoy, solo si su GPS lo
 * ubica dentro del radio de la parada (50 m; 1 km en la demo). El conteo llega en trips.waiting por Realtime; cuando el
 * bus pasa por esa parada la espera se da por recogida. En la demo se puede simular la ubicación.
 */
export function WaitAtStop({ trips, preferredTripId }: { trips: Trip[]; preferredTripId: string | null }) {
  // Solo salidas con unidad confirmada o en camino: las que esperan unidad no tienen hora segura.
  const open = trips.filter((t) => (t.vehicle_id && boardingStops(t).length > 0) || isLive(t));
  const [wait, setWait] = useState<MyWait | null>(null);
  const [tripId, setTripId] = useState<string | null>(null);
  const [stopId, setStopId] = useState<string>('');
  const [dropId, setDropId] = useState<string>('');
  /** Salida a la que el estudiante confirmó que se subió («¿Te subiste?» → Sí). */
  const [boarded, setBoarded] = useState<string | null>(null);
  const [busy, setBusy] = useState<false | 'gps' | 'save'>(false);
  const [error, setError] = useState<string | null>(null);
  /** Cada búsqueda de GPS tiene un número; si llega una más nueva (o "Simular"), la vieja se ignora. */
  const search = useRef(0);

  useEffect(() => {
    const ids = trips.map((t) => t.id);
    if (ids.length === 0) return;
    const supabase = createClient();
    const load = (cols: string) =>
      supabase.from('stop_waits').select(cols).in('trip_id', ids).is('picked_at', null).limit(1).maybeSingle();
    // dropoff_stop_id llega con la 0024; sin ella se pide lo de siempre.
    void load('trip_id, stop_id, dropoff_stop_id')
      .then((r: { data: unknown; error: unknown }) => (r.error ? load('trip_id, stop_id') : r))
      .then(({ data }: { data: unknown }) => data && setWait(data as MyWait));
    // Solo al abrir: después la espera cambia por lo que toca el propio estudiante.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Si el conteo de mi parada baja a 0 (p. ej. el fiscal reinició la demo), se confirma con el
  // servidor si la espera sigue; si ya no existe, la tarjeta vuelve a "Estoy aquí".
  const myCount = wait ? (trips.find((t) => t.id === wait.trip_id)?.waiting?.[wait.stop_id] ?? 0) : null;
  // Si el conteo bajó a 0 porque la camioneta llegó a mi parada, la espera se cerró por recogida:
  // se deja la tarjeta "¡Llegó tu camioneta!" en vez de volver a "Estoy aquí".
  const reached = wait ? reachedStop(trips.find((t) => t.id === wait.trip_id), wait.stop_id) : false;
  useEffect(() => {
    if (!wait || myCount !== 0 || reached) return;
    let cancelled = false;
    void createClient()
      .from('stop_waits')
      .select('trip_id')
      .eq('trip_id', wait.trip_id)
      .is('picked_at', null)
      .maybeSingle()
      .then(({ data }: { data: { trip_id: string } | null }) => !cancelled && !data && setWait(null));
    return () => {
      cancelled = true;
    };
  }, [wait, myCount, reached]);

  // Avisos: la camioneta va a la parada anterior a la mía, llegó a la mía, o (regreso) la
  // siguiente es donde me bajo. Se calculan antes de cualquier return (son hooks).
  const wt = wait ? trips.find((t) => t.id === wait.trip_id) : undefined;
  const wStops = wt ? sortedStops(wt) : [];
  const busAt = wStops.findIndex((s) => s.id === wt?.current_stop_id);
  const myAt = wStops.findIndex((s) => s.id === wait?.stop_id);
  const dropAt = wStops.findIndex((s) => s.id === wait?.dropoff_stop_id);
  const rolling = !!wt && isLive(wt);
  const clean = (n: string | undefined) => (n ?? '').replace(/\s*·\s*salida$/i, '');
  useStopAlert(
    wait ? `cerca:${wait.trip_id}:${wait.stop_id}` : null,
    rolling && busAt >= 0 && myAt - busAt === 1,
    '🚌 ¡Tu camioneta viene a tu parada!',
    `Es la siguiente parada: ${clean(wStops[myAt]?.name)}. Prepárate.`,
  );
  useStopAlert(
    wait ? `llego:${wait.trip_id}:${wait.stop_id}` : null,
    !!wt && reached && myAt > 0,
    `🚌 Llegó tu camioneta a ${clean(wStops[myAt]?.name)}`,
    '¡Sube! Buen viaje.',
  );
  useStopAlert(
    wait?.dropoff_stop_id ? `bajada:${wait.trip_id}:${wait.dropoff_stop_id}` : null,
    rolling && busAt >= 0 && dropAt - busAt === 1,
    '⬇ Tu parada de bajada es la siguiente',
    `Prepárate para bajarte en ${clean(wStops[dropAt]?.name)}.`,
  );

  // Una espera de una salida que ya no está en la lista (borrada o de otro día) no se muestra.
  const waitTrip = wait ? trips.find((t) => t.id === wait.trip_id) ?? null : null;
  // Para elegir parada solo sirven salidas abiertas; si la elegida ya cerró se toma la primera abierta.
  const pickable = (id: string | null) => open.find((t) => t.id === id) ?? null;
  const trip = waitTrip ?? pickable(tripId) ?? pickable(preferredTripId) ?? open[0] ?? null;
  if (!trip) return <NoOpenTrips />;
  // Regreso: se aborda en la universidad (primera parada) y se elige dónde bajarse.
  const back = trip.routes?.direction === 'regreso';
  const dropChoices = back ? sortedStops(trip).slice(1) : [];
  const dropStop = dropChoices.find((s) => s.id === dropId);

  async function save(next: MyWait | null, at?: Point) {
    if (!trip) return;
    setBusy('save');
    setError(null);
    const supabase = createClient();
    const args = { p_trip_id: next?.trip_id ?? trip.id, p_stop_id: next?.stop_id ?? null };
    const located = { ...args, p_lat: at?.lat ?? null, p_lng: at?.lng ?? null };
    let { error: e } = await supabase.rpc('set_my_wait', next?.dropoff_stop_id ? { ...located, p_dropoff_stop_id: next.dropoff_stop_id } : located);
    // Base sin la 0024 (sin bajada): se guarda la espera sin la parada de bajada.
    if (e?.code === 'PGRST202' && next?.dropoff_stop_id) ({ error: e } = await supabase.rpc('set_my_wait', located));
    // Base sin la migración 0006 (set_my_wait de dos argumentos): se guarda igual, validado solo aquí.
    if (e?.code === 'PGRST202') ({ error: e } = await supabase.rpc('set_my_wait', args));
    setBusy(false);
    if (e)
      return setError(
        e.hint === 'fuera_de_rango' || e.hint === 'sin_bajada' || e.hint === 'solo_universidad' || e.hint === 'es_destino' ? `${e.message}.` : e.hint === 'pendiente' ? PENDING : 'No se pudo guardar. Revisa tu conexión y prueba otra vez.',
      );
    setWait(next);
  }

  /** Marca la parada si el GPS confirma que el estudiante está dentro del radio. */
  async function markHere(stop: Point & { id: string }) {
    if (!trip) return;
    askNotifyPermission();
    // Evento: sin GPS, se marca la parada elegida (ver CHECK_GPS).
    if (!CHECK_GPS) {
      search.current++;
      return save({ trip_id: trip.id, stop_id: stop.id, dropoff_stop_id: back ? dropId || null : null }, stop);
    }
    const mine = ++search.current;
    setBusy('gps');
    setError(null);
    let at: Point;
    try {
      at = await locate();
    } catch (e) {
      if (mine !== search.current) return;
      setBusy(false);
      return setError((e as GeolocationPositionError).code === 1 ? NO_PERMISSION : NO_FIX);
    }
    if (mine !== search.current) return;
    const d = distanceM(at, stop);
    if (d > WAIT_RANGE_M) {
      setBusy(false);
      return setError(`${OUT_OF_RANGE} Ahora estás a unos ${howFar(d)}.`);
    }
    await save({ trip_id: trip.id, stop_id: stop.id, dropoff_stop_id: back ? dropId || null : null }, at);
  }

  if (wait && waitTrip) {
    const stops = sortedStops(trip);
    const mine = stops.find((s) => s.id === wait.stop_id);
    const myIdx = stops.findIndex((s) => s.id === wait.stop_id);
    const busIdx = stops.findIndex((s) => s.id === trip.current_stop_id);
    const picked = reachedStop(trip, wait.stop_id);
    const others = Math.max(0, (trip.waiting?.[wait.stop_id] ?? 1) - 1);

    if (picked) {
      const reset = () => {
        setWait(null);
        setTripId(null);
        setStopId('');
        setDropId('');
        setError(null);
        setBoarded(null);
      };
      const last = stops.length - 1;
      const arrived = trip.status === 'finalizada' || busIdx >= last;
      // Si la salida ya terminó y no respondió, no se queda pegada: se cierra con «Listo».
      if (boarded !== trip.id && arrived)
        return (
          <Card>
            <p className="text-lg font-bold">🏁 Esta salida ya llegó a {clean(stops[last]?.name)}</p>
            <p className="text-sm text-slate-600">Si te subiste, ¡buen día! Si no, marca tu parada en la próxima.</p>
            <button type="button" onClick={reset} className="btn-primary mt-3 w-full">
              Listo
            </button>
          </Card>
        );
      // Al llegar la camioneta se pregunta si se subió; «No» vuelve a marcar parada.
      if (boarded !== trip.id)
        return (
          <Card>
            <p className="text-lg font-bold">🚌 ¡Llegó tu camioneta a {clean(mine?.name)}!</p>
            <p className="mt-1 text-base font-semibold text-slate-700">¿Te subiste?</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setBoarded(trip.id)} className="btn-primary">
                Sí, me subí
              </button>
              <button type="button" onClick={reset} className="btn-ghost">
                No la tomé
              </button>
            </div>
          </Card>
        );
      return (
        <Card>
          <p className="text-sm text-slate-500">Vas a bordo</p>
          <p className="text-xl font-extrabold">{trip.routes?.name}</p>
          {arrived ? (
            <p className="mt-2 text-sm font-semibold text-emerald-700">✓ Llegaste a {clean(stops[last]?.name)}. ¡Buen día, pana!</p>
          ) : dropAt > 0 ? (
            <p className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800">
              ⬇ Te bajas en {clean(wStops[dropAt]?.name)}
              {busAt >= dropAt
                ? ' · ¡llegaste!'
                : busAt >= 0 && dropAt - busAt === 1
                  ? ' · ¡es la siguiente! Prepárate.'
                  : busAt >= 0
                    ? ` · faltan ${dropAt - busAt} paradas`
                    : ''}
            </p>
          ) : (
            <p className="mt-2 text-sm font-medium text-slate-700">
              Próxima parada: {clean(stops[Math.min(busIdx + 1, last)]?.name)} · {last - busIdx === 1 ? 'es la última' : `faltan ${last - busIdx} para ${clean(stops[last]?.name)}`}
            </p>
          )}
          <button type="button" onClick={reset} className="btn-ghost mt-3 w-full">
            {arrived ? 'Listo' : 'Marcar otra parada'}
          </button>
        </Card>
      );
    }
    const stopsAway = busIdx < 0 ? null : myIdx - busIdx;
    return (
      <Card>
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-sm text-slate-500">Esperas en</p>
            <p className="text-xl font-extrabold">{mine?.name}</p>
            {wait.dropoff_stop_id && (
              <p className="text-sm font-semibold text-amber-700">Te bajas en {stops.find((s) => s.id === wait.dropoff_stop_id)?.name}</p>
            )}
            <p className="text-sm text-slate-600">
              Salida {formatHour(trip.scheduled_at)} · {trip.routes?.name}
            </p>
          </div>
          <span className="shrink-0 rounded-full bg-cyan-100 px-3 py-1 text-sm font-bold text-cyan-800">
            {others === 0 ? 'Solo tú' : `Tú y ${others} más`}
          </span>
        </div>
        <p className="mt-2 text-sm font-medium text-slate-700">
          {!isLive(trip)
            ? 'La camioneta todavía no ha arrancado.'
            : stopsAway === null
              ? 'La camioneta ya viene en camino.'
              : stopsAway === 1
                ? '¡Tu parada es la siguiente! Prepárate.'
                : `La camioneta está a ${stopsAway} paradas.`}
        </p>
        <button
          type="button"
          disabled={!!busy}
          onClick={() => void save(null)}
          className="btn-ghost mt-3 w-full disabled:opacity-50"
        >
          {busy ? 'Quitando…' : 'Ya no espero aquí'}
        </button>
        {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
      </Card>
    );
  }

  const choices = boardingStops(trip);
  // En el regreso la única parada para abordar es la universidad: queda elegida sola.
  const chosen = choices.find((s) => s.id === stopId) ?? (choices.length === 1 ? choices[0] : undefined);
  return (
    <Card>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (chosen) void markHere(chosen);
        }}
      >
        <SelectField
          label="Salida"
          value={trip.id}
          options={open.map((t) => ({ value: t.id, label: `${formatHour(t.scheduled_at)} · ${t.routes?.name ?? ''}${isLive(t) ? ` · ${liveLabel(t)}` : ''}` }))}
          onChange={(id) => {
            setTripId(id);
            setStopId('');
            setDropId('');
            setError(null);
          }}
        />
        <fieldset>
          <legend className="text-sm font-semibold text-slate-600">{back ? 'De regreso, todos abordan en' : '¿En qué parada estás?'}</legend>
          {choices.length === 0 ? (
            <p className="mt-1.5 text-sm text-slate-500">
              {back ? 'Esta salida ya arrancó desde la universidad.' : 'La camioneta ya pasó por todas las paradas de recogida de esta salida.'}
            </p>
          ) : (
            <ul className="mt-1.5 flex flex-col gap-1.5">
              {choices.map((s) => {
                const n = trip.waiting?.[s.id] ?? 0;
                const active = s.id === chosen?.id;
                return (
                  <li key={s.id}>
                    <button
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setStopId(s.id);
                        setError(null);
                      }}
                      className={`flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition active:scale-[0.99] ${
                        active ? 'bg-brand-50 ring-2 ring-brand-400' : 'bg-slate-50 ring-1 ring-slate-200'
                      }`}
                    >
                      <span
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${active ? 'bg-brand-500 text-white' : 'bg-white text-slate-500 ring-1 ring-slate-200'}`}
                      >
                        {active ? '✓' : s.seq}
                      </span>
                      <span className={`flex-1 ${active ? 'font-bold text-ink' : 'font-medium text-slate-700'}`}>{s.name}</span>
                      <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold ${n > 0 ? 'bg-cyan-100 text-cyan-800' : 'bg-white text-slate-400'}`}>
                        {n} esperando
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </fieldset>
        {back && choices.length > 0 && (
          <fieldset>
            <legend className="text-sm font-semibold text-slate-600">¿Dónde te bajas?</legend>
            <ul className="mt-1.5 flex flex-wrap gap-1.5">
              {dropChoices.map((s) => {
                const active = s.id === dropId;
                return (
                  <li key={s.id}>
                    <button
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setDropId(s.id);
                        setError(null);
                      }}
                      className={`rounded-full px-3 py-1.5 text-sm transition active:scale-95 ${
                        active ? 'bg-amber-100 font-bold text-amber-900 ring-2 ring-amber-400' : 'bg-slate-50 font-medium text-slate-700 ring-1 ring-slate-200'
                      }`}
                    >
                      {active ? '✓ ' : ''}
                      {s.name.replace(/\s*·\s*salida$/i, '')}
                    </button>
                  </li>
                );
              })}
            </ul>
          </fieldset>
        )}
        <button
          type="submit"
          disabled={!!busy || !chosen || (back && !dropStop)}
          className="btn-primary mt-1"
        >
          {busy === 'gps' ? 'Buscando tu ubicación…' : busy === 'save' ? 'Guardando…' : '📍 Estoy aquí'}
        </button>
        {error && (
          <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-700">
            {error}
          </p>
        )}
        {DEMO && CHECK_GPS && (
          <button
            type="button"
            disabled={busy === 'save' || !chosen || (back && !dropStop)}
            onClick={() => {
              if (!chosen) return;
              search.current++; // cancela la búsqueda de GPS en curso
              void save({ trip_id: trip.id, stop_id: chosen.id, dropoff_stop_id: back ? dropId || null : null }, chosen);
            }}
            className="btn-ghost text-sm disabled:opacity-50"
          >
            Simular que estoy en la parada (demo)
          </button>
        )}
        <p className="text-xs text-slate-500">
          {CHECK_GPS
            ? `Uso tu ubicación solo para confirmar que estás a menos de ${WAIT_RANGE_LABEL} de la parada.`
            : 'En la demo puedes marcar cualquier parada sin estar ahí.'}
        </p>
      </form>
    </Card>
  );
}

/** Sin salidas abiertas: se explica en vez de dejar el espacio en blanco (en la demo, se pueden simular). */
function NoOpenTrips() {
  const router = useRouter();
  // Quien ya practicó ve como siguiente paso las salidas simuladas en vivo.
  const { practiced } = useGuide();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  return (
    <Card>
      <p className="font-bold">Ahora no hay salidas abiertas</p>
      <p className="text-sm text-slate-600">
        Podrás marcar tu parada apenas un conductor confirme su unidad o arranque la camioneta.
      </p>
      {DEMO && (
        <div className="mt-3">
          <PracticeCard text="¿Primera vez? Te guío para marcar tu parada y ver llegar la camioneta." />
        </div>
      )}
      {DEMO && (
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            const created = await startDemoSimulation();
            setBusy(false);
            setMessage(created === null ? 'No se pudo simular. Prueba otra vez.' : null);
            router.refresh();
          }}
          className={`${practiced ? 'btn-primary' : 'btn-ghost'} mt-3 w-full disabled:opacity-60`}
        >
          {busy ? 'Simulando…' : 'Ver salidas simuladas en vivo (demo)'}
        </button>
      )}
      {message && <p className="mt-2 text-sm text-red-700">{message}</p>}
    </Card>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return <div className="card rounded-3xl p-4">{children}</div>;
}
