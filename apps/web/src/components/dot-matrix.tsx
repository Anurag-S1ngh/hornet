import { cn } from "@hornet/ui/lib/utils";

function mulberry32(seed: number) {
  let state = seed >>> 0;

  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const toneClass = {
  red: "text-dot-red",
  blue: "text-dot-blue",
  violet: "text-dot-violet",
  green: "text-dot-green",
  amber: "text-dot-amber",
} as const;

export type DotTone = keyof typeof toneClass;

type DotChartProps = {
  values: number[];
  rows?: number;
  tone?: DotTone;
  seed?: number;
  className?: string;
  label?: string;
};

export function DotChart({
  values,
  rows = 14,
  tone = "blue",
  seed = 7,
  className,
  label,
}: DotChartProps) {
  const cols = Math.max(values.length, 1);
  const max = Math.max(...values, 1);
  const rand = mulberry32(seed);
  const dots: { key: string; x: number; y: number; r: number }[] = [];

  values.forEach((value, col) => {
    const height = Math.max(1, Math.round((value / max) * rows));

    for (let row = rows - height; row < rows; row += 1) {
      dots.push({
        key: `${col}-${row}`,
        x: col + 0.5,
        y: row + 0.5,
        r: 0.18 + rand() * 0.2,
      });
    }
  });

  return (
    <svg
      viewBox={`0 0 ${cols} ${rows}`}
      preserveAspectRatio="none"
      className={cn("block h-full w-full", toneClass[tone], className)}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      {dots.map((dot) => (
        <circle key={dot.key} cx={dot.x} cy={dot.y} r={dot.r} fill="currentColor" />
      ))}
    </svg>
  );
}

type DotFieldProps = {
  cols?: number;
  rows?: number;
  seed?: number;
  density?: number;
  className?: string;
};

export function DotField({
  cols = 80,
  rows = 32,
  seed = 11,
  density = 0.24,
  className,
}: DotFieldProps) {
  const rand = mulberry32(seed);
  const dots: { key: string; x: number; y: number }[] = [];

  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      if (rand() < density) {
        dots.push({ key: `${col}-${row}`, x: col + 0.5, y: row + 0.5 });
      }
    }
  }

  return (
    <svg
      viewBox={`0 0 ${cols} ${rows}`}
      preserveAspectRatio="xMidYMid slice"
      className={cn("block h-full w-full", className)}
      aria-hidden="true"
    >
      {dots.map((dot) => (
        <circle key={dot.key} cx={dot.x} cy={dot.y} r={0.22} fill="currentColor" />
      ))}
    </svg>
  );
}

type DotGlyphProps = {
  build: (col: number, row: number) => boolean;
  cols: number;
  rows: number;
  className?: string;
};

export function DotGlyph({ build, cols, rows, className }: DotGlyphProps) {
  const dots: { key: string; x: number; y: number }[] = [];

  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      if (build(col, row)) {
        dots.push({ key: `${col}-${row}`, x: col + 0.5, y: row + 0.5 });
      }
    }
  }

  return (
    <svg
      viewBox={`0 0 ${cols} ${rows}`}
      preserveAspectRatio="xMidYMid meet"
      className={cn("block", className)}
      aria-hidden="true"
    >
      {dots.map((dot) => (
        <circle key={dot.key} cx={dot.x} cy={dot.y} r={0.34} fill="currentColor" />
      ))}
    </svg>
  );
}
