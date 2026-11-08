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
  className?: string;
  label?: string;
};

export function DotChart({ values, rows = 8, tone = "blue", className, label }: DotChartProps) {
  const max = Math.max(...values, 1);

  return (
    <div
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={cn(
        "flex h-full w-full items-end justify-between gap-1",
        toneClass[tone],
        className,
      )}
    >
      {values.map((value, col) => {
        const height = Math.max(1, Math.round((value / max) * rows));

        return (
          <div key={col} className="flex flex-col-reverse gap-0.5">
            {Array.from({ length: height }).map((_, row) => (
              <span key={row} className="size-1 rounded-full bg-current" />
            ))}
          </div>
        );
      })}
    </div>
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
  cols = 120,
  rows = 44,
  seed = 11,
  density = 0.14,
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
        <circle key={dot.key} cx={dot.x} cy={dot.y} r={0.24} fill="currentColor" />
      ))}
    </svg>
  );
}

export function DotSkyline({ heights, className }: { heights: number[]; className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn("flex h-full w-full items-end justify-between", className)}
    >
      {heights.map((height, col) => (
        <div key={col} className="flex flex-col-reverse gap-[3px]">
          {Array.from({ length: Math.max(0, height) }).map((_, row) => (
            <span key={row} className="size-[3px] rounded-full bg-current" />
          ))}
        </div>
      ))}
    </div>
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
