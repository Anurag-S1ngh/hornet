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

export function DotMatrix({
  heights,
  rows = 14,
  cell = 12,
  capRows = 4,
  className,
}: {
  heights: number[];
  rows?: number;
  cell?: number;
  capRows?: number;
  className?: string;
}) {
  const cols = heights.length;
  const heightAt = (col: number) => Math.max(0, Math.min(rows, heights[col] ?? 0));

  return (
    <svg
      width={cols * cell}
      height={rows * cell}
      viewBox={`0 0 ${cols} ${rows}`}
      preserveAspectRatio="xMidYMid meet"
      className={cn("block", className)}
      aria-hidden="true"
    >
      <defs>
        <pattern id="hornet-dot-grid" width="1" height="1" patternUnits="userSpaceOnUse">
          <rect
            x={0.16}
            y={0.16}
            width={0.68}
            height={0.68}
            rx={0.16}
            className="fill-foreground/6"
          />
        </pattern>
      </defs>
      <rect width={cols} height={rows} fill="url(#hornet-dot-grid)" />
      <g className="fill-dot-blue">
        {Array.from({ length: rows }).flatMap((_, row) =>
          heights.map((_, col) =>
            row >= rows - heightAt(col) ? (
              <rect
                key={`lit-${col}-${row}`}
                x={col + 0.16}
                y={row + 0.16}
                width={0.68}
                height={0.68}
                rx={0.16}
              />
            ) : null,
          ),
        )}
      </g>
      <g className="fill-foreground">
        {Array.from({ length: rows }).flatMap((_, row) =>
          heights.map((_, col) => {
            const height = heightAt(col);
            const top = rows - height;
            const distance = top - row;

            return height > 0 && distance >= 1 && distance <= capRows ? (
              <rect
                key={`cap-${col}-${row}`}
                x={col + 0.16}
                y={row + 0.16}
                width={0.68}
                height={0.68}
                rx={0.16}
                fillOpacity={0.24 - ((distance - 1) * 0.16) / capRows}
              />
            ) : null;
          }),
        )}
      </g>
    </svg>
  );
}
