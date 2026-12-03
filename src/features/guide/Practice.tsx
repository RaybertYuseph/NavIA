'use client';
import { useEffect, useState } from 'react';
import { Icon } from '@/components/icons';
import { NaviaAgent } from '@/features/brand/NaviaAgent';
import { saveTour } from './demoProgress';
import { useTypewriter } from './useTypewriter';
import { WAIT_RANGE_LABEL } from '@/lib/waitRange';

/**
 * Práctica guiada de la demo: NavIA dice qué tocar y la historia avanza solo cuando el visitante
 * lo toca. Todo corre con datos de ejemplo dentro del teléfono, sin escribir en la base, así que
 * muchas personas pueden practicar a la vez en la feria sin pisarse entre sí ni la demo en vivo.
 */
export type PracticeView = 'student' | 'driver';

type Step = {
  say: string;
  /** Sin `auto`, el paso espera a que se toque el botón resaltado. */
  auto?: number;
};

const STUDENT: Step[] = [
  { say: 'Vamos a practicar con datos de ejemplo. Estás en la parada Guarenas (Villa) y vas a la USM. Toca la próxima salida.' },
  { say: 'Esa es tu camioneta: placa AB123CD, sale de Nueva Casarapa a las 7:00. Ahora dime en qué parada estás.' },
  { say: `Toca «Estoy aquí». En la vida real confirmo con tu GPS que estás a menos de ${WAIT_RANGE_LABEL} de la parada.` },
  { say: 'Confirmo tu ubicación…', auto: 1500 },
  { say: '¡Listo! El conductor ya ve que 3 personas esperan en Villa, contándote. Tú tranquilo: yo te aviso.', auto: 3200 },
  { say: 'La camioneta salió de Nueva Casarapa. ¡Tu parada es la siguiente! Te mando el aviso al teléfono.', auto: 3200 },
  { say: '¡Llegó tu camioneta a Guarenas (Villa)! Toca «Me subí».' },
  { say: 'Al subir mostrarás tu QR de pago (llega pronto). Tócalo para ver cómo se ve.' },
  { say: '¡Así de fácil! El conductor escanea tu QR y ve ✓, sin dictar teléfono ni cédula. Toca «Terminar».' },
];

const DRIVER: Step[] = [
  { say: 'Ahora eres el conductor de la AB123CD en Guarenas (Nueva Casarapa). Toca «Estoy disponible» para confirmar la salida de las 7:00.' },
  { say: 'Listo: el fiscal y los estudiantes ya ven tu salida, sin un solo mensaje. Toca «Llegué» a la parada de salida.' },
  { say: 'Mira quién te espera: 3 en Villa, 2 en Trapichito y 1 en Copacabana. Cuando suban todos, toca «Ya subieron todos».' },
  { say: 'Vas en camino. Al llegar a Villa toca «Llegué»: aviso a los 3 que esperan.' },
  { say: 'Avisé a los 3 de Villa y su contador vuelve a 0.', auto: 2400 },
  { say: 'Uy, te quedaste sin señal en la autopista. Toca «Ya subieron todos» igual.' },
  { say: 'Lo guardé en el teléfono. Apenas vuelva la señal lo envío solo, con la hora real.', auto: 2600 },
  { say: 'Volvió la señal: todo enviado. Ya estás en la USM: toca «Llegué a USM La Florencia».' },
  { say: 'Última parada. Toca «Terminar ruta».' },
  { say: 'Un estudiante sube con su QR de pago (próximamente). Toca «Escanear QR».' },
  { say: '¡Pago confirmado: María P.! Sin capturas que revisar. Toca «Terminar».' },
];

export const PRACTICE: Record<PracticeView, Step[]> = { student: STUDENT, driver: DRIVER };

export function Practice({ view, onClose, onDone }: { view: PracticeView; onClose: () => void; onDone: () => void }) {
  const steps = PRACTICE[view];
  const [i, setI] = useState(0);
  const step = steps[i];
  const next = () => {
    if (i + 1 < steps.length) return setI(i + 1);
    saveTour(view, i, steps.length, true);
    onDone();
  };

  // «Tu avance en la demo» muestra cuánto de la práctica hizo (y la da por completa al terminar).
  useEffect(() => saveTour(view, i, steps.length), [view, i, steps.length]);

  useEffect(() => {
    if (!step.auto) return;
    const t = setTimeout(() => setI((n) => Math.min(n + 1, steps.length - 1)), step.auto);
    return () => clearTimeout(t);
  }, [step, steps.length]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const Screen = view === 'student' ? StudentScreen : DriverScreen;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/60 p-3 backdrop-blur-sm sm:items-center" role="dialog" aria-modal="true" aria-label="Práctica guiada con NavIA">
      <div className="tour-pop flex h-[min(94dvh,46rem)] w-full max-w-sm flex-col overflow-hidden rounded-[2rem] bg-white shadow-2xl">
        <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-2.5">
          <p className="flex-1 text-xs font-bold tracking-wide text-brand-600 uppercase">
            Práctica · paso {i + 1} de {steps.length}
          </p>
          <button type="button" onClick={onClose} className="px-1 text-sm font-medium text-slate-500">
            Salir
          </button>
        </div>
        <div className="h-1.5 bg-slate-100">
          <div className="h-full bg-brand-500 transition-all duration-500" style={{ width: `${((i + 1) / steps.length) * 100}%` }} />
        </div>
        <Bubble key={i} text={step.say} />
        <div className="min-h-0 flex-1 overflow-y-auto bg-linear-to-b from-brand-50/60 to-white px-4 pt-1 pb-4">
          <Screen step={i} go={next} />
        </div>
      </div>
    </div>
  );
}

function Bubble({ text }: { text: string }) {
  const { shown, done, skip } = useTypewriter(text);
  return (
    <div className="flex items-end gap-1 px-3 pt-3" onClick={skip}>
      <NaviaAgent size={64} animated compact talking={!done} mood={done ? 'happy' : 'idle'} className="shrink-0" />
      <p className="card mb-3 min-h-14 flex-1 rounded-2xl rounded-bl-md px-3.5 py-2.5 text-sm leading-snug font-medium" aria-live="polite">
        {shown}
        {!done && <span className="sr-only">{text.slice(shown.length)}</span>}
      </p>
    </div>
  );
}

/** El único botón que se puede tocar en cada paso: resaltado y con una mano que lo señala. */
function Target({ on, go, children, className = 'btn-primary w-full' }: { on: boolean; go: () => void; children: React.ReactNode; className?: string }) {
  return (
    <div className="relative">
      <button
        type="button"
        disabled={!on}
        onClick={go}
        className={`${className} ${on ? 'ring-4 ring-cyan-300 ring-offset-2' : 'pointer-events-none opacity-60'} transition`}
      >
        {children}
      </button>
      {on && <span aria-hidden className="pointer-events-none absolute inset-0 animate-ping rounded-2xl ring-4 ring-cyan-400/70" />}
      {on && (
        <span aria-hidden className="pointer-events-none absolute -right-1 -bottom-4 text-2xl">
          👆
        </span>
      )}
    </div>
  );
}

const STOPS = ['Guarenas (Nueva Casarapa)', 'Guarenas (Villa)', 'Guarenas (Trapichito)', 'Guarenas (Copacabana)', 'USM La Florencia'];

/** Mini mapa de la ruta: la camioneta avanza parada por parada. */
function RouteBar({ at, mine, waiting }: { at: number; mine?: number; waiting?: number[] }) {
  return (
    <ol className="card mt-3 rounded-3xl p-3">
      {STOPS.map((s, k) => (
        <li key={s} className="flex items-center gap-2 py-1 text-sm">
          <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${k < at ? 'bg-emerald-100 text-emerald-700' : k === at ? 'bg-brand-500 text-white' : 'bg-slate-100 text-slate-400'}`}>
            {k < at ? '✓' : k === at ? <Icon name="bus" className="h-3.5 w-3.5" /> : k + 1}
          </span>
          <span className={`flex-1 ${k === mine ? 'font-bold' : ''}`}>
            {s}
            {k === mine && <span className="ml-1 text-xs text-brand-600">· tú</span>}
          </span>
          {waiting && k > 0 && k < STOPS.length - 1 && (
            <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold ${waiting[k] ? 'bg-cyan-100 text-cyan-800' : 'bg-slate-100 text-slate-400'}`}>
              <Icon name="users" className="h-3.5 w-3.5" /> {waiting[k] ?? 0}
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}

function StudentScreen({ step, go }: { step: number; go: () => void }) {
  const marked = step >= 4;
  const busAt = step >= 6 ? 1 : 0;
  return (
    <div className="flex flex-col gap-3">
      <Target on={step === 0} go={go} className="card w-full rounded-3xl p-3.5 text-left">
        <span className="block text-xs font-bold tracking-wide text-slate-500 uppercase">Próxima salida</span>
        <span className="mt-1 flex items-center gap-3">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-linear-to-br from-brand-400 to-indigo-500 text-white">
            <Icon name="bus" className="h-6 w-6" />
          </span>
          <span className="flex-1">
            <span className="block text-lg font-extrabold">7:00 a. m.</span>
            <span className="block text-sm text-slate-600">Guarenas → USM · AB123CD</span>
          </span>
          {step >= 1 && <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-700">Sale en 8 min</span>}
        </span>
      </Target>

      {step >= 1 && step < 6 && (
        <div className="card rounded-3xl p-3.5">
          <p className="text-xs font-bold tracking-wide text-slate-500 uppercase">Estoy en la parada</p>
          {!marked ? (
            <>
              <p className="mt-1 text-sm font-semibold">¿En qué parada estás?</p>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {STOPS.slice(1, 4).map((s, k) =>
                  k === 0 ? (
                    <Target key={s} on={step === 1} go={go} className={`rounded-2xl px-2 py-2 text-sm font-semibold ${step >= 2 ? 'bg-brand-500 text-white' : 'bg-white ring-1 ring-slate-200'}`}>
                      {s.replace(/^Guarenas \((.*)\)$/, '$1')}
                    </Target>
                  ) : (
                    <span key={s} className="rounded-2xl px-2 py-2 text-center text-sm text-slate-400 ring-1 ring-slate-200">
                      {s.replace(/^Guarenas \((.*)\)$/, '$1')}
                    </span>
                  ),
                )}
              </div>
              <div className="mt-3">
                <Target on={step === 2} go={go}>
                  {step === 3 ? 'Confirmando GPS…' : '📍 Estoy aquí'}
                </Target>
              </div>
            </>
          ) : (
            <>
              <p className="mt-1 text-lg font-extrabold">Esperas en Guarenas (Villa)</p>
              <p className="text-sm text-slate-600">
                <b>3 esperando</b> contigo · {step >= 5 ? '¡Tu parada es la siguiente! Prepárate.' : 'La camioneta va a salir.'}
              </p>
            </>
          )}
        </div>
      )}

      {step === 5 && (
        <div className="tour-pop rounded-2xl bg-ink px-3.5 py-2.5 text-sm text-white shadow-lg">
          🔔 <b>NavIA</b> · ¡Tu parada es la siguiente! La AB123CD viene a 1 parada.
        </div>
      )}

      {step >= 6 && step < 7 && (
        <div className="card tour-pop rounded-3xl p-4 text-center">
          <p className="text-3xl">🚌</p>
          <p className="mt-1 text-lg font-extrabold">¡Llegó tu camioneta a Guarenas (Villa)!</p>
          <p className="text-sm text-slate-600">AB123CD · ¡Buen viaje, pana!</p>
          <div className="mt-3">
            <Target on go={go}>
              Me subí
            </Target>
          </div>
        </div>
      )}

      {step >= 7 && (
        <div className="card tour-pop rounded-3xl p-4 text-center">
          <p className="text-xs font-bold tracking-wide text-brand-600 uppercase">Pago con QR · próximamente</p>
          {step === 7 ? (
            <div className="mt-3">
              <Target on go={go}>
                Mostrar mi QR
              </Target>
            </div>
          ) : (
            <>
              <QrMock />
              <p className="mt-2 font-bold text-emerald-700">✓ Pasaje pagado · Guarenas → USM</p>
              <div className="mt-3">
                <Target on go={go}>
                  Terminar
                </Target>
              </div>
            </>
          )}
        </div>
      )}

      {step >= 1 && step < 7 && <RouteBar at={busAt} mine={1} />}
    </div>
  );
}

function DriverScreen({ step, go }: { step: number; go: () => void }) {
  const offline = step === 5 || step === 6;
  const at = step >= 7 ? 4 : step >= 3 ? 1 : 0;
  const waiting = step >= 4 ? [0, 0, 2, 1] : [0, 3, 2, 1];
  const status = step === 0 ? 'No disponible' : step === 1 ? 'Disponible · sale 7:00' : step === 2 ? 'Cargando en la salida' : step >= 9 ? 'Ruta terminada' : 'En camino';
  return (
    <div className="flex flex-col gap-3">
      <div className="card flex items-center gap-3 rounded-3xl p-3.5">
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-linear-to-br from-emerald-400 to-teal-500 text-white">
          <Icon name="bus" className="h-6 w-6" />
        </span>
        <span className="flex-1">
          <span className="block text-lg font-extrabold">AB123CD</span>
          <span className="block text-sm text-slate-600">Guarenas → USM · {status}</span>
        </span>
        <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${offline ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-700'}`}>
          {offline ? (step === 6 ? '1 por enviar' : 'Sin señal') : 'Todo enviado'}
        </span>
      </div>

      {step === 0 && (
        <Target on go={go}>
          Estoy disponible
        </Target>
      )}
      {step === 1 && (
        <Target on go={go}>
          Llegué a Guarenas (Nueva Casarapa)
        </Target>
      )}
      {step === 2 && (
        <Target on go={go}>
          Ya subieron todos
        </Target>
      )}
      {(step === 3 || step === 4) && (
        <Target on={step === 3} go={go}>
          {step === 3 ? 'Llegué a Guarenas (Villa) · 3 esperando' : 'Avisé a los que esperan ✓'}
        </Target>
      )}
      {(step === 5 || step === 6) && (
        <Target on={step === 5} go={go}>
          {step === 5 ? 'Ya subieron todos' : 'Guardado en el teléfono ✓'}
        </Target>
      )}
      {step === 7 && (
        <Target on go={go}>
          Llegué a USM La Florencia
        </Target>
      )}
      {step === 8 && (
        <Target on go={go}>
          Terminar ruta
        </Target>
      )}
      {step === 9 && (
        <div className="card tour-pop rounded-3xl p-4 text-center">
          <p className="text-lg font-extrabold">¡Ruta terminada! 6 estudiantes abordaron.</p>
          <p className="mt-1 text-xs font-bold tracking-wide text-brand-600 uppercase">Cobro con QR · próximamente</p>
          <div className="mt-3">
            <Target on go={go}>
              Escanear QR
            </Target>
          </div>
        </div>
      )}
      {step === 10 && (
        <div className="card tour-pop rounded-3xl p-4 text-center">
          <p className="text-4xl text-emerald-600">✓</p>
          <p className="text-lg font-extrabold">María P. · pagado</p>
          <p className="text-sm text-slate-600">Llegó a la cuenta de la asociación</p>
          <div className="mt-3">
            <Target on go={go}>
              Terminar
            </Target>
          </div>
        </div>
      )}

      {offline && (
        <div className="rounded-2xl bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900 ring-1 ring-amber-200">
          <Icon name="signal" className="mr-1 inline h-4 w-4" /> Sin señal: guardo tus avisos y los envío solos.
        </div>
      )}
      {step < 9 && <RouteBar at={at} waiting={waiting} />}
    </div>
  );
}

/** QR de muestra (no es un código real). */
function QrMock() {
  const cells = Array.from({ length: 121 }, (_, k) => {
    const x = k % 11;
    const y = Math.floor(k / 11);
    const corner = (x < 3 && y < 3) || (x > 7 && y < 3) || (x < 3 && y > 7);
    return corner || (x * 7 + y * 13 + x * y) % 3 === 0;
  });
  return (
    <div className="mx-auto mt-3 grid w-36 grid-cols-11 gap-0.5 rounded-xl bg-white p-2 ring-1 ring-slate-200" aria-label="QR de ejemplo">
      {cells.map((on, k) => (
        <span key={k} className={`aspect-square rounded-[1px] ${on ? 'bg-ink' : 'bg-white'}`} />
      ))}
    </div>
  );
}
