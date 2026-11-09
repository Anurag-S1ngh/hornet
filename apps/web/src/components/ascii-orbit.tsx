import { cn } from "@hornet/ui/lib/utils";

const CENTER = 300;
const OUTER_RADIUS = 292;
const INNER_RADIUS = 46;
const RING_COUNT = 18;
const PHRASE = "AGENT EVALUATION · DATASETS · EVALUATORS · EXPERIMENTS · ";
const CHAR_WIDTH = 0.6;

type Glyph = {
  key: string;
  char: string;
  x: number;
  y: number;
  angle: number;
  size: number;
};

type Ring = {
  key: string;
  delay: number;
  dim: number;
  bright: number;
  glyphs: Glyph[];
};

function round(value: number) {
  return Math.round(value * 100) / 100;
}

function buildRings(): Ring[] {
  return Array.from({ length: RING_COUNT }, (_, ringIndex) => {
    const step = ringIndex / (RING_COUNT - 1);
    const radius = OUTER_RADIUS - step * (OUTER_RADIUS - INNER_RADIUS);
    const size = 7 + (radius / OUTER_RADIUS) * 9.4;
    const circumference = 2 * Math.PI * radius;
    const count = Math.floor(circumference / (size * CHAR_WIDTH));

    let text = "";
    while (text.length < count) text += PHRASE;
    // Keep a single blank slot at the seam so the first and last glyph never collide.
    text = `${text.slice(0, count - 1)} `;

    const travel = (OUTER_RADIUS - radius) / (OUTER_RADIUS - INNER_RADIUS);
    const offset = ringIndex * 11.7;
    const glyphs = [...text].flatMap<Glyph>((char, glyphIndex) => {
      if (char === " ") return [];

      const angle = offset + (glyphIndex / count) * 360;
      const radians = (angle * Math.PI) / 180;
      const x = round(CENTER + radius * Math.cos(radians));
      const y = round(CENTER + radius * Math.sin(radians));

      return [
        {
          key: `${ringIndex}-${glyphIndex}`,
          char,
          x,
          y,
          angle: round(angle + 90),
          size: round(size),
        },
      ];
    });

    return {
      key: `ring-${ringIndex}`,
      delay: round(travel * 1.4),
      dim: round((0.5 + 0.5 * (radius / OUTER_RADIUS)) * 0.3),
      bright: round(0.5 + 0.5 * (radius / OUTER_RADIUS)),
      glyphs,
    };
  });
}

const RINGS = buildRings();

export function AsciiOrbit({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 600 600"
      role="img"
      aria-label="Concentric rings of monospaced text spelling agent evaluation, datasets, evaluators, and experiments, spiralling toward a HORNET center."
      className={cn("block h-auto w-full font-mono", className)}
    >
      <g textAnchor="middle" dominantBaseline="central">
        <g className="ascii-orbit-spin">
          {RINGS.map((ring) => (
            <g
              key={ring.key}
              className="ascii-orbit-ring"
              fill="currentColor"
              style={
                {
                  "--ascii-dim": ring.dim,
                  "--ascii-bright": ring.bright,
                  animationDelay: `${ring.delay}s`,
                } as React.CSSProperties
              }
            >
              {ring.glyphs.map((glyph) => (
                <text
                  key={glyph.key}
                  x={glyph.x}
                  y={glyph.y}
                  fontSize={glyph.size}
                  transform={`rotate(${glyph.angle} ${glyph.x} ${glyph.y})`}
                >
                  {glyph.char}
                </text>
              ))}
            </g>
          ))}
        </g>
        <circle
          cx={CENTER}
          cy={CENTER}
          r={30}
          fill="none"
          stroke="currentColor"
          strokeOpacity={0.55}
          strokeWidth={0.9}
        />
        <text
          x={CENTER}
          y={CENTER + 1}
          textAnchor="middle"
          dominantBaseline="middle"
          fontSize={9}
          letterSpacing={2.5}
          fill="currentColor"
        >
          HORNET
        </text>
      </g>
    </svg>
  );
}
