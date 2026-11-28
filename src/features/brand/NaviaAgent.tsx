'use client';
/**
 * NavIA, la gota copiloto (imagen oficial: niña con audífonos, guantes y tenis cian y blanco).
 * La cara viene en la imagen; las animaciones mueven el cuerpo completo.
 * - `animated`: respira. `talking`: rebote corto y brillo en la boca, como si hablara.
 * - `mood="happy"`: salta un poco más alto. `walking`: rebote de caminata.
 * - `pointing`: se inclina hacia el lado que señala. `flip`: mira a la izquierda.
 * - `compact`: solo la cabeza, para tamaños pequeños.
 * Las animaciones se apagan con prefers-reduced-motion (globals.css).
 */
export function NaviaAgent({
  size = 96,
  animated = false,
  compact = false,
  talking = false,
  mood = 'idle',
  walking = false,
  pointing = false,
  flip = false,
  className = '',
}: {
  size?: number;
  animated?: boolean;
  compact?: boolean;
  talking?: boolean;
  mood?: 'idle' | 'happy';
  walking?: boolean;
  pointing?: boolean;
  flip?: boolean;
  className?: string;
}) {
  const happy = mood === 'happy';
  const motion = walking
    ? 'gota-walk'
    : talking
      ? 'gota-talk'
      : pointing
        ? 'gota-point'
        : animated
          ? happy
            ? 'gota-happy'
            : 'gota-bob'
          : '';
  // Coordenadas de la boca en cada encuadre, para el brillo al hablar.
  const [vw, vh, mx, my, mr] = compact ? [512, 512, 341, 360, 40] : [430, 522, 235, 215, 24];

  return (
    <svg
      viewBox={`0 0 ${vw} ${vh}`}
      width={size}
      height={Math.round((size * vh) / vw)}
      role="img"
      aria-label="NavIA, tu copiloto de ruta"
      className={className}
      style={{ overflow: 'visible', transform: flip ? 'scaleX(-1)' : undefined }}
    >
      <defs>
        <radialGradient id="nv-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#B9FBFF" stopOpacity=".85" />
          <stop offset="1" stopColor="#7DF3FF" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="nv-shadow" cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#0B1533" stopOpacity=".28" />
          <stop offset="1" stopColor="#0B1533" stopOpacity="0" />
        </radialGradient>
      </defs>

      {!compact && <ellipse className={animated || walking ? 'gota-shadow' : ''} cx="215" cy="508" rx="130" ry="14" fill="url(#nv-shadow)" />}
      <g className={motion} style={{ transformOrigin: compact ? '256px 500px' : '215px 508px' }}>
        {compact ? (
          <image href="/brand/navia/cabeza.webp" x="0" y="0" width="512" height="512" />
        ) : (
          <image href="/brand/navia/cuerpo.webp" x="26" y="0" width="378" height="510" />
        )}
        {talking && <ellipse className="gota-mouth" cx={mx} cy={my} rx={mr * 1.5} ry={mr} fill="url(#nv-glow)" />}
      </g>
    </svg>
  );
}

/** Logotipo oficial: las letras "NavIA" en 3D con NavIA sentada en la A. `size` es el alto en px. */
export function NaviaLogo({ size = 32, className = '' }: { size?: number; className?: string }) {
  // Proporción del archivo public/brand/navia/logo.webp (1100×634).
  const width = Math.round((size * 1100) / 634);
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src="/brand/navia/logo.webp" alt="NavIA" width={width} height={size} className={`block select-none ${className}`} draggable={false} />
  );
}
