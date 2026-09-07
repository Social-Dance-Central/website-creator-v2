/**
 * @file KineticDecor.tsx
 * @description Kinetic Flow geometric watermark accents — outlined square w/
 * diagonal, circle + plus, and a filled triangle, in the brand colors at low
 * opacity. Purely cosmetic. Two presentations share the same shapes:
 *  - `KineticDecorBackground` — scattered, optionally floating, behind a screen
 *    (used by the Owner Access sign-in).
 *  - `KineticDecorRow` — a small inline row of shapes (used in the sidebar footer).
 *
 * Brand hexes are used directly here because these are decorative marks tied to
 * the Kinetic Flow palette (energy blue / shine teal / emotion pink), not
 * theme-driven UI surfaces. The float animation is disabled under
 * `prefers-reduced-motion` (see `.kinetic-float` in index.css).
 */

const ENERGY_BLUE = "#1B62F3";
const SHINE_TEAL = "#37DBE0";
const EMOTION_PINK = "#E992F0";

function SquareMark({ size = 60, color = ENERGY_BLUE }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 80 80" fill="none" aria-hidden="true">
      <rect x="10" y="10" width="60" height="60" stroke={color} strokeWidth="4" />
      <path d="M10 10L70 70" stroke={color} strokeWidth="2" />
    </svg>
  );
}

function CirclePlusMark({ size = 80, color = EMOTION_PINK }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" fill="none" aria-hidden="true">
      <circle cx="50" cy="50" r="40" stroke={color} strokeWidth="6" />
      <path d="M50 20V80M20 50H80" stroke={color} strokeWidth="2" />
    </svg>
  );
}

function TriangleMark({ size = 64, color = SHINE_TEAL }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" fill="none" aria-hidden="true">
      <path d="M60 10L110 96.6H10L60 10Z" fill={color} />
    </svg>
  );
}

/**
 * Full-bleed scattered watermarks for a screen background. Render inside a
 * `relative` container; this layer is fixed, non-interactive, and behind content.
 */
export function KineticDecorBackground({ floating = true }: { floating?: boolean }) {
  const float = floating ? "kinetic-float" : "";
  return (
    <div
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
      aria-hidden="true"
    >
      {/* Ambient gradient glows */}
      <div
        className="absolute -top-[20%] -right-[10%] h-[60%] w-[60%] rounded-full opacity-20 blur-[120px]"
        style={{ background: "var(--gradient-hero)" }}
      />
      <div className="absolute -bottom-[10%] -left-[5%] h-[40%] w-[40%] rounded-full bg-chrome-secondary opacity-15 blur-[100px]" />

      {/* Geometric marks */}
      <div className={`absolute top-20 left-20 opacity-10 ${float}`} style={{ animationDelay: "0s" }}>
        <SquareMark />
      </div>
      <div className={`absolute bottom-40 right-40 opacity-10 ${float}`} style={{ animationDelay: "2s" }}>
        <CirclePlusMark />
      </div>
      <div className={`absolute top-1/2 left-10 opacity-5 ${float}`} style={{ animationDelay: "1s" }}>
        <TriangleMark size={100} />
      </div>
    </div>
  );
}

/** Small inline row of brand shapes — used as a sidebar footer accent. */
export function KineticDecorRow({ className = "" }: { className?: string }) {
  return (
    <div className={`flex items-center justify-center gap-4 ${className}`} aria-hidden="true">
      <div className="h-3 w-3 rotate-45 bg-chrome-secondary opacity-20" />
      <div className="h-3 w-3 rounded-full bg-chrome-surface-3 opacity-20" />
      <div className="h-3 w-3 border-2 border-primary opacity-20" />
    </div>
  );
}
