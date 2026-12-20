import type { CSSProperties } from 'react';

interface CrystalFlake {
  left: string;
  delay: string;
  duration: string;
  reducedTop: string;
  size: number;
  kind: 'crystal' | 'crystal-soft' | 'snowdot' | 'green' | 'red';
  opacity?: number;
}

const CRYSTAL_FLAKES: CrystalFlake[] = [
  // Left window edge (bright sparkling ice crystals)
  { left: '1.0%', delay: '-1.2s', duration: '10.2s', reducedTop: '12vh', size: 28, kind: 'crystal' },
  { left: '2.6%', delay: '-6.4s', duration: '11.8s', reducedTop: '34vh', size: 20, kind: 'crystal-soft' },
  { left: '4.1%', delay: '-3.1s', duration: '10.8s', reducedTop: '52vh', size: 26, kind: 'crystal' },
  { left: '5.8%', delay: '-8.2s', duration: '12.6s', reducedTop: '72vh', size: 12, kind: 'snowdot' },
  { left: '7.4%', delay: '-4.6s', duration: '11.0s', reducedTop: '24vh', size: 28, kind: 'crystal' },
  { left: '9.2%', delay: '-10.1s', duration: '13.4s', reducedTop: '62vh', size: 22, kind: 'crystal-soft' },
  { left: '11.1%', delay: '-2.3s', duration: '12.0s', reducedTop: '44vh', size: 24, kind: 'crystal' },
  { left: '3.3%', delay: '-7.5s', duration: '11.4s', reducedTop: '84vh', size: 10, kind: 'snowdot' },
  { left: '6.5%', delay: '-0.5s', duration: '10.0s', reducedTop: '19vh', size: 12, kind: 'snowdot' },
  { left: '13.0%', delay: '-5.8s', duration: '11.6s', reducedTop: '76vh', size: 22, kind: 'crystal-soft' },

  // Bright crystals drifting softly behind cards
  { left: '15.5%', delay: '-5.4s', duration: '12.8s', reducedTop: '16vh', size: 24, kind: 'crystal', opacity: 0.85 },
  { left: '21.0%', delay: '-1.9s', duration: '13.8s', reducedTop: '42vh', size: 20, kind: 'crystal-soft', opacity: 0.78 },
  { left: '26.5%', delay: '-9.3s', duration: '12.2s', reducedTop: '74vh', size: 26, kind: 'crystal', opacity: 0.75 },
  { left: '33.0%', delay: '-3.8s', duration: '14.2s', reducedTop: '28vh', size: 19, kind: 'crystal-soft', opacity: 0.72 },
  { left: '40.5%', delay: '-7.1s', duration: '12.4s', reducedTop: '58vh', size: 24, kind: 'crystal', opacity: 0.75 },
  { left: '47.5%', delay: '-0.8s', duration: '13.6s', reducedTop: '18vh', size: 21, kind: 'crystal-soft', opacity: 0.72 },
  { left: '54.5%', delay: '-10.6s', duration: '11.9s', reducedTop: '66vh', size: 26, kind: 'crystal', opacity: 0.78 },
  { left: '61.5%', delay: '-4.2s', duration: '13.0s', reducedTop: '36vh', size: 20, kind: 'crystal-soft', opacity: 0.76 },
  { left: '69.0%', delay: '-8.7s', duration: '12.5s', reducedTop: '54vh', size: 25, kind: 'crystal', opacity: 0.8 },
  { left: '76.5%', delay: '-2.6s', duration: '11.8s', reducedTop: '22vh', size: 22, kind: 'crystal-soft', opacity: 0.8 },
  { left: '83.5%', delay: '-6.1s', duration: '12.9s', reducedTop: '68vh', size: 26, kind: 'crystal', opacity: 0.85 },
  { left: '28.5%', delay: '-11.2s', duration: '13.2s', reducedTop: '82vh', size: 10, kind: 'snowdot', opacity: 0.85 },
  { left: '58.0%', delay: '-6.0s', duration: '11.8s', reducedTop: '46vh', size: 11, kind: 'snowdot', opacity: 0.85 },
  { left: '73.0%', delay: '-2.2s', duration: '11.4s', reducedTop: '14vh', size: 10, kind: 'snowdot', opacity: 0.88 },
  { left: '44.0%', delay: '-9.5s', duration: '12.1s', reducedTop: '88vh', size: 11, kind: 'snowdot', opacity: 0.82 },

  // Right window edge (bright sparkling ice crystals)
  { left: '87.5%', delay: '-3.4s', duration: '12.6s', reducedTop: '30vh', size: 24, kind: 'crystal-soft' },
  { left: '89.6%', delay: '-9.1s', duration: '10.8s', reducedTop: '68vh', size: 28, kind: 'crystal' },
  { left: '91.4%', delay: '-1.6s', duration: '12.1s', reducedTop: '16vh', size: 12, kind: 'snowdot' },
  { left: '93.2%', delay: '-6.8s', duration: '10.4s', reducedTop: '48vh', size: 25, kind: 'crystal' },
  { left: '94.9%', delay: '-4.4s', duration: '12.4s', reducedTop: '78vh', size: 21, kind: 'crystal-soft' },
  { left: '96.5%', delay: '-10.4s', duration: '11.0s', reducedTop: '22vh', size: 28, kind: 'crystal' },
  { left: '98.0%', delay: '-2.1s', duration: '11.8s', reducedTop: '58vh', size: 20, kind: 'crystal-soft' },
  { left: '92.4%', delay: '-7.9s', duration: '11.5s', reducedTop: '84vh', size: 9, kind: 'red' },
  { left: '95.8%', delay: '-0.9s', duration: '10.6s', reducedTop: '38vh', size: 9, kind: 'green' },
];

const FAIRY_LIGHTS = [
  { left: '4%', top: '76px', size: 10, color: '#dc2626', glow: 'rgba(220, 38, 38, 0.42)', delay: '0s', duration: '2.8s' },
  { left: '12%', top: '88px', size: 9, color: '#16a34a', glow: 'rgba(22, 163, 74, 0.42)', delay: '0.7s', duration: '3.2s' },
  { left: '88%', top: '84px', size: 9, color: '#16a34a', glow: 'rgba(22, 163, 74, 0.42)', delay: '1.1s', duration: '3.0s' },
  { left: '96%', top: '76px', size: 10, color: '#dc2626', glow: 'rgba(220, 38, 38, 0.42)', delay: '0.4s', duration: '3.1s' },
] as const;

function IceCrystalSvg({ size, variant }: { size: number; variant: 'crisp' | 'icy' }) {
  const outerHalo = variant === 'crisp' ? '#38bdf8' : '#7dd3fc';
  const coreStroke = variant === 'crisp' ? '#ffffff' : '#f0f9ff';
  const arms = [0, 60, 120, 180, 240, 300];

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      style={{ filter: 'drop-shadow(0 0 8px rgba(125, 211, 252, 0.9))' }}
    >
      {/* Frost-blue outer crystalline glow */}
      <g stroke={outerHalo} strokeOpacity="0.65" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
        {arms.map((deg) => (
          <g key={`halo-${deg}`} transform={`rotate(${deg} 16 16)`}>
            <line x1="16" y1="16" x2="16" y2="2.5" />
            <path d="M12.8 7.5 L16 10.6 L19.2 7.5" />
            <path d="M13.8 11.4 L16 13.4 L18.2 11.4" />
          </g>
        ))}
      </g>

      {/* Crisp white inner crystalline lattice */}
      <g stroke={coreStroke} strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round">
        {arms.map((deg) => (
          <g key={`core-${deg}`} transform={`rotate(${deg} 16 16)`}>
            <line x1="16" y1="16" x2="16" y2="2.5" />
            <path d="M12.8 7.5 L16 10.6 L19.2 7.5" />
            <path d="M13.8 11.4 L16 13.4 L18.2 11.4" />
          </g>
        ))}
        <polygon points="16,13 18.6,14.5 18.6,17.5 16,19 13.4,17.5 13.4,14.5" fill="#e0f2fe" fillOpacity="0.55" />
      </g>
    </svg>
  );
}

export function SnowfallOverlay() {
  return (
    <div
      aria-hidden="true"
      className="snowfall-layer pointer-events-none fixed inset-0 z-0 overflow-hidden"
    >
      {/* Soft winter frost & gentle holiday tint behind cards */}
      <div
        className="absolute inset-0 opacity-80"
        style={{
          backgroundImage:
            'radial-gradient(circle at 8% 12%, rgba(220, 38, 38, 0.14), transparent 38%), radial-gradient(circle at 92% 12%, rgba(22, 163, 74, 0.14), transparent 40%), radial-gradient(circle at 14% 85%, rgba(56, 189, 248, 0.22), transparent 44%), radial-gradient(circle at 86% 82%, rgba(125, 211, 252, 0.2), transparent 42%)',
        }}
      />

      {/* Side bokeh fairy lights kept clear of body typography */}
      {FAIRY_LIGHTS.map((orb, idx) => (
        <span
          key={`light-${idx}`}
          className="festive-bokeh-orb absolute rounded-full blur-[1px]"
          style={{
            left: orb.left,
            top: orb.top,
            width: `${orb.size}px`,
            height: `${orb.size}px`,
            backgroundColor: orb.color,
            boxShadow: `0 0 18px 5px ${orb.glow}`,
            animationDelay: orb.delay,
            animationDuration: orb.duration,
          }}
        />
      ))}

      {/* Floating ice crystals kept strictly behind UI cards and text (z-0) */}
      {CRYSTAL_FLAKES.map((flake, idx) => (
        <span
          key={`snow-${idx}`}
          className="snowflake-dot select-none"
          style={
            {
              left: flake.left,
              animationDelay: flake.delay,
              animationDuration: flake.duration,
              '--reduced-top': flake.reducedTop,
            } as CSSProperties
          }
        >
          <span className="block" style={{ opacity: flake.opacity ?? 1 }}>
            {flake.kind === 'crystal' ? (
              <IceCrystalSvg size={flake.size} variant="crisp" />
            ) : flake.kind === 'crystal-soft' ? (
              <IceCrystalSvg size={flake.size} variant="icy" />
            ) : flake.kind === 'snowdot' ? (
              <span
                className="block rounded-full border border-[#60a5fa]/75 bg-white"
                style={{
                  width: `${flake.size}px`,
                  height: `${flake.size}px`,
                  boxShadow: '0 1px 8px rgba(56, 189, 248, 0.5)',
                }}
              />
            ) : flake.kind === 'green' ? (
              <span
                className="block rounded-full bg-[#16a34a]/75"
                style={{
                  width: `${flake.size}px`,
                  height: `${flake.size}px`,
                  boxShadow: '0 0 10px rgba(22, 163, 74, 0.6)',
                }}
              />
            ) : (
              <span
                className="block rounded-full bg-[#dc2626]/75"
                style={{
                  width: `${flake.size}px`,
                  height: `${flake.size}px`,
                  boxShadow: '0 0 10px rgba(220, 38, 38, 0.55)',
                }}
              />
            )}
          </span>
        </span>
      ))}
    </div>
  );
}
