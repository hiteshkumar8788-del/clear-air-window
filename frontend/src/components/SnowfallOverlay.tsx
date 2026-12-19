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
  // Left window edge (rich ice crystals + subtle holiday sparkle)
  { left: '1.2%', delay: '-1.2s', duration: '10.5s', reducedTop: '14vh', size: 24, kind: 'crystal' },
  { left: '2.8%', delay: '-6.4s', duration: '12.5s', reducedTop: '34vh', size: 16, kind: 'crystal-soft' },
  { left: '4.5%', delay: '-3.1s', duration: '11.2s', reducedTop: '52vh', size: 22, kind: 'crystal' },
  { left: '6.2%', delay: '-8.2s', duration: '13.4s', reducedTop: '72vh', size: 10, kind: 'snowdot' },
  { left: '7.8%', delay: '-4.6s', duration: '11.8s', reducedTop: '24vh', size: 26, kind: 'crystal' },
  { left: '9.6%', delay: '-10.1s', duration: '14.2s', reducedTop: '62vh', size: 18, kind: 'crystal-soft' },
  { left: '11.4%', delay: '-2.3s', duration: '12.8s', reducedTop: '44vh', size: 8, kind: 'green' },
  { left: '3.6%', delay: '-7.5s', duration: '12.0s', reducedTop: '84vh', size: 8, kind: 'red' },
  { left: '5.5%', delay: '-0.5s', duration: '10.6s', reducedTop: '19vh', size: 11, kind: 'snowdot' },

  // Open canvas lanes (strictly z-0 behind cards & text, visible in gaps and on phones)
  { left: '16%', delay: '-5.4s', duration: '13.6s', reducedTop: '16vh', size: 20, kind: 'crystal-soft', opacity: 0.55 },
  { left: '23%', delay: '-1.9s', duration: '14.8s', reducedTop: '42vh', size: 16, kind: 'crystal', opacity: 0.48 },
  { left: '31%', delay: '-9.3s', duration: '12.9s', reducedTop: '74vh', size: 22, kind: 'crystal-soft', opacity: 0.45 },
  { left: '39%', delay: '-3.8s', duration: '15.2s', reducedTop: '28vh', size: 15, kind: 'crystal', opacity: 0.44 },
  { left: '48%', delay: '-7.1s', duration: '13.2s', reducedTop: '58vh', size: 20, kind: 'crystal-soft', opacity: 0.45 },
  { left: '56%', delay: '-0.8s', duration: '14.4s', reducedTop: '18vh', size: 17, kind: 'crystal', opacity: 0.45 },
  { left: '65%', delay: '-10.6s', duration: '12.6s', reducedTop: '66vh', size: 23, kind: 'crystal-soft', opacity: 0.48 },
  { left: '74%', delay: '-4.2s', duration: '14.0s', reducedTop: '36vh', size: 16, kind: 'crystal', opacity: 0.48 },
  { left: '82%', delay: '-8.7s', duration: '13.1s', reducedTop: '54vh', size: 21, kind: 'crystal-soft', opacity: 0.55 },
  { left: '27%', delay: '-11.2s', duration: '13.8s', reducedTop: '82vh', size: 8, kind: 'snowdot', opacity: 0.58 },
  { left: '61%', delay: '-6.0s', duration: '12.4s', reducedTop: '46vh', size: 9, kind: 'snowdot', opacity: 0.58 },
  { left: '78%', delay: '-2.2s', duration: '11.9s', reducedTop: '22vh', size: 8, kind: 'snowdot', opacity: 0.62 },

  // Right window edge (rich ice crystals + subtle holiday sparkle)
  { left: '88.4%', delay: '-3.4s', duration: '13.5s', reducedTop: '30vh', size: 18, kind: 'crystal-soft' },
  { left: '90.2%', delay: '-9.1s', duration: '11.4s', reducedTop: '68vh', size: 25, kind: 'crystal' },
  { left: '91.8%', delay: '-1.6s', duration: '12.9s', reducedTop: '16vh', size: 11, kind: 'snowdot' },
  { left: '93.5%', delay: '-6.8s', duration: '10.6s', reducedTop: '48vh', size: 21, kind: 'crystal' },
  { left: '95.1%', delay: '-4.4s', duration: '13.1s', reducedTop: '78vh', size: 17, kind: 'crystal-soft' },
  { left: '96.6%', delay: '-10.4s', duration: '11.6s', reducedTop: '22vh', size: 26, kind: 'crystal' },
  { left: '98.1%', delay: '-2.1s', duration: '12.4s', reducedTop: '58vh', size: 15, kind: 'crystal-soft' },
  { left: '92.6%', delay: '-7.9s', duration: '12.2s', reducedTop: '84vh', size: 8, kind: 'red' },
  { left: '95.9%', delay: '-0.9s', duration: '11.0s', reducedTop: '38vh', size: 8, kind: 'green' },
];

const FAIRY_LIGHTS = [
  { left: '4%', top: '76px', size: 11, color: '#dc2626', glow: 'rgba(220, 38, 38, 0.45)', delay: '0s', duration: '2.8s' },
  { left: '12%', top: '88px', size: 10, color: '#16a34a', glow: 'rgba(22, 163, 74, 0.45)', delay: '0.7s', duration: '3.3s' },
  { left: '88%', top: '84px', size: 10, color: '#16a34a', glow: 'rgba(22, 163, 74, 0.45)', delay: '1.2s', duration: '3.0s' },
  { left: '96%', top: '76px', size: 11, color: '#dc2626', glow: 'rgba(220, 38, 38, 0.45)', delay: '0.4s', duration: '3.2s' },
] as const;

function IceCrystalSvg({ size, variant }: { size: number; variant: 'crisp' | 'icy' }) {
  const outerHalo = variant === 'crisp' ? '#0284c7' : '#38bdf8';
  const coreStroke = variant === 'crisp' ? '#ffffff' : '#e0f2fe';
  const arms = [0, 60, 120, 180, 240, 300];

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      style={{ filter: 'drop-shadow(0 2px 5px rgba(14, 116, 144, 0.35))' }}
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
      {/* Fixed festive radial frost & crimson/pine backdrop behind cards (works smoothly on mobile) */}
      <div
        className="absolute inset-0 opacity-85"
        style={{
          backgroundImage:
            'radial-gradient(circle at 8% 12%, rgba(220, 38, 38, 0.2), transparent 38%), radial-gradient(circle at 92% 10%, rgba(22, 163, 74, 0.2), transparent 40%), radial-gradient(circle at 12% 85%, rgba(56, 189, 248, 0.22), transparent 44%), radial-gradient(circle at 88% 82%, rgba(220, 38, 38, 0.16), transparent 42%)',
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
