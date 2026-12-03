'use client';
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { readAudience } from '@/features/auth/demoAccess';
import { takeResumeSurvey } from './demoProgress';
import { DEMO, DemoTicker } from './demoSim';
import { DemoSurvey } from './DemoSurvey';
import { IntroVideo, introSeen } from './IntroVideo';
import { NaviaTour, markSeen } from './NaviaTour';
import { Practice } from './Practice';
import { trackDemo } from './demoTrack';
import { DEFAULT_TAB, type View } from './tours';

type Guide = {
  view: View;
  firstName: string;
  tab: string;
  setTab: (tab: string) => void;
  /** Abre el recorrido de la vista; `ask` empieza por la pregunta "¿Primera vez que me usas?" y `from` retoma en ese paso. */
  startTour: (ask?: boolean, from?: number) => void;
  /** El tour está abierto y NavIA camina por la pantalla (el botón flotante se oculta). */
  touring: boolean;
  /** En un enlace de demo, abre la encuesta de 8 preguntas de ese público. */
  openSurvey: () => void;
  /** En el enlace de estudiantes, el video en que NavIA se presenta (null si no hay video para esta vista). */
  openVideo: (() => void) | null;
  /** En la demo, la práctica guiada (el visitante toca y avanza, sin escribir en la base); null si no aplica. */
  startPractice: (() => void) | null;
  /** Ya practicó en esta entrada: no se le vuelve a ofrecer en las pantallas vacías. */
  practiced: boolean;
};

const PRACTICED_KEY = 'navia:tour:practica'; // se borra con forgetDemoTour al volver a entrar a un rol

function readPracticed() {
  try {
    return sessionStorage.getItem(PRACTICED_KEY) === '1';
  } catch {
    return false;
  }
}

const GuideContext = createContext<Guide | null>(null);

export function useGuide() {
  const guide = useContext(GuideContext);
  if (!guide) throw new Error('useGuide fuera de GuideProvider');
  return guide;
}

/** Estado compartido de la vista: pestaña abierta y el tour de NavIA. */
export function GuideProvider({ view, userId, firstName, children }: { view: View; userId: string; firstName: string; children: React.ReactNode }) {
  const [tab, setTabState] = useState(DEFAULT_TAB[view]);
  const [tour, setTour] = useState<{ ask: boolean; from?: number; key: number } | null>(null);
  const [touring, setTouring] = useState(false);
  const [survey, setSurvey] = useState(false);
  // 'auto': el video de bienvenida de la entrada, que sigue con la práctica; 'menu': abierto a mano.
  const [video, setVideo] = useState<'auto' | 'menu' | null>(null);
  const [hasVideo, setHasVideo] = useState(false);
  const [practice, setPractice] = useState(false);
  const [practiced, setPracticed] = useState(false);
  useEffect(() => setPracticed(readPracticed()), []);
  const canPractice = DEMO && view !== 'fiscal';
  // Un solo camino: al empezar la práctica ya no se ofrece sola la bienvenida ni la tarjeta de práctica.
  const startPractice = useCallback(() => {
    markSeen(userId);
    try {
      sessionStorage.setItem(PRACTICED_KEY, '1');
    } catch {
      /* sin almacenamiento: la tarjeta se oculta igual en esta pantalla */
    }
    setPracticed(true);
    setTour(null);
    setPractice(true);
  }, [userId]);
  const openSurvey = useCallback(() => setSurvey(true), []);
  const openVideo = useCallback(() => setVideo('menu'), []);
  // Quien entró con «Continuar encuesta» la ve de inmediato, sin el tour encima. Si no, en el enlace
  // de estudiantes el video de bienvenida va primero (una vez por pestaña) y el tour espera.
  useEffect(() => {
    if (!DEMO) return;
    const students = view === 'student' && readAudience() === 'estudiante';
    setHasVideo(students);
    if (takeResumeSurvey()) setSurvey(true);
    else if (students && !introSeen()) {
      // Detrás del video no se apila la bienvenida: al cerrarlo sigue la práctica.
      markSeen(userId);
      setVideo('auto');
    }
  }, [view, userId]);

  const setTab = useCallback((next: string) => {
    setTabState(next);
    window.scrollTo({ top: 0 });
  }, []);
  const startTour = useCallback((ask = false, from?: number) => setTour({ ask, from, key: Date.now() }), []);
  const closeVideo = useCallback(() => {
    const auto = video === 'auto';
    setVideo(null);
    if (auto && canPractice) startPractice();
  }, [video, canPractice, startPractice]);

  return (
    <GuideContext.Provider value={{ view, firstName, tab, setTab, startTour, touring, openSurvey, openVideo: hasVideo ? openVideo : null, startPractice: canPractice ? startPractice : null, practiced }}>
      {children}
      {DEMO && <DemoTicker />}
      <NaviaTour
        key={tour?.key ?? 'auto'}
        view={view}
        userId={userId}
        firstName={firstName}
        manual={tour}
        onTab={setTabState}
        onTouring={setTouring}
        onClose={() => setTour(null)}
        onSurvey={openSurvey}
        onPractice={canPractice ? startPractice : undefined}
        hold={survey || video !== null || practice}
      />
      {practice && view !== 'fiscal' && (
        <Practice
          view={view}
          onClose={() => setPractice(false)}
          onDone={() => {
            setPractice(false);
            // Terminar la práctica cuenta como terminar el recorrido y, en un enlace de demo, lleva a la encuesta.
            if (readAudience()) {
              trackDemo('tour');
              setSurvey(true);
            }
          }}
        />
      )}
      {survey && <SurveyModal view={view} onClose={() => setSurvey(false)} />}
      {video && (
        <IntroVideo
          onClose={closeVideo}
          cta={video === 'auto' && canPractice ? 'Practicar con NavIA' : undefined}
          onTour={() => {
            if (video === 'auto' && canPractice) return closeVideo();
            setVideo(null);
            startTour(false);
          }}
        />
      )}
    </GuideContext.Provider>
  );
}

function SurveyModal({ view, onClose }: { view: View; onClose: () => void }) {
  const audience = DEMO ? readAudience() : null;
  return audience ? <DemoSurvey audience={audience} view={view} onClose={onClose} /> : null;
}
