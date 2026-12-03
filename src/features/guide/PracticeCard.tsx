'use client';
import { NaviaAgent } from '@/features/brand/NaviaAgent';
import { useGuide } from './GuideProvider';

/** En la demo: invita a la práctica guiada. Fuera de la demo (o en la vista del fiscal) no aparece. */
export function PracticeCard({ text }: { text: string }) {
  const { startPractice, practiced } = useGuide();
  if (!startPractice || practiced) return null;
  return (
    <div className="card flex items-center gap-3 rounded-3xl p-3.5 ring-2 ring-brand-200">
      <NaviaAgent size={52} animated compact className="shrink-0" />
      <div className="flex-1">
        <p className="text-sm font-semibold">{text}</p>
        <button type="button" onClick={startPractice} className="btn-primary mt-2 w-full py-2 text-sm">
          Practicar paso a paso
        </button>
      </div>
    </div>
  );
}
