'use client';
import { useEffect, useRef, useState } from 'react';
import { startPolling } from '@/lib/polling';

const POLL_MS = 10_000;

/** Estudiantes en espera (y bajadas del regreso) por parada de la salida, consultado cada 10 s mientras haya señal y la app esté abierta. */
/** onGone: la salida ya no existe (el fiscal reinició la demo). */
export function useWaiting(tripId: string, initial: Record<string, number>, enabled: boolean, onGone?: () => void) {
  const [waiting, setWaiting] = useState(initial ?? {});
  const [dropping, setDropping] = useState<Record<string, number>>({});
  const gone = useRef(onGone);
  useEffect(() => {
    gone.current = onGone;
  });

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const load = async () => {
      if (!navigator.onLine) return;
      try {
        const res = await fetch(`/api/salida/espera?trip=${tripId}`, { cache: 'no-store' });
        if (res.status === 404 && !cancelled) {
          cancelled = true;
          gone.current?.();
          return;
        }
        if (res.ok && !cancelled) {
          const body = await res.json();
          setWaiting(body.waiting);
          setDropping(body.dropping ?? {});
        }
      } catch {
        // Sin señal: se mantiene el último conteo.
      }
    };
    void load();
    const stop = startPolling(load, () => POLL_MS);
    return () => {
      cancelled = true;
      stop();
    };
  }, [tripId, enabled]);

  return { waiting, dropping };
}
