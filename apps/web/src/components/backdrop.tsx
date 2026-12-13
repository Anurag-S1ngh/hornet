import { cn } from "@hornet/ui/lib/utils";

/**
 * Decorative section backdrop: faint construction-line geometry (concentric circles, diagonals,
 * a centred cross) over soft pastel glows. Purely visual: hidden from assistive tech and never
 * intercepts pointer events. Place inside a `relative isolate` parent.
 */
type Glow = "warm" | "cool" | "both";

export function Backdrop({
  className,
  glow = "both",
  lines = true,
  intensity = 1,
}: {
  className?: string;
  glow?: Glow;
  lines?: boolean;
  /** Scales glow opacity, 0–1. */
  intensity?: number;
}) {
  return (
    <div
      aria-hidden="true"
      className={cn("pointer-events-none absolute inset-0 -z-10 overflow-hidden", className)}
    >
      {glow !== "cool" ? (
        <>
          <div
            className="absolute -left-[12%] top-[8%] h-[70%] w-[48%] rounded-full bg-[radial-gradient(closest-side,rgb(253_151_22/0.34),transparent)] blur-3xl"
            style={{ opacity: intensity }}
          />
          <div
            className="absolute left-[4%] top-[34%] h-[60%] w-[40%] rounded-full bg-[radial-gradient(closest-side,rgb(254_135_231/0.30),transparent)] blur-3xl"
            style={{ opacity: intensity }}
          />
        </>
      ) : null}
      {glow !== "warm" ? (
        <>
          <div
            className="absolute -right-[10%] -top-[6%] h-[70%] w-[46%] rounded-full bg-[radial-gradient(closest-side,rgb(129_99_255/0.26),transparent)] blur-3xl"
            style={{ opacity: intensity }}
          />
          <div
            className="absolute right-[6%] top-[40%] h-[55%] w-[36%] rounded-full bg-[radial-gradient(closest-side,rgb(254_135_231/0.22),transparent)] blur-3xl"
            style={{ opacity: intensity }}
          />
        </>
      ) : null}
      {lines ? (
        <svg
          viewBox="0 0 1200 800"
          preserveAspectRatio="xMidYMid slice"
          className="absolute inset-0 size-full text-navy/[0.07]"
          fill="none"
          stroke="currentColor"
          strokeWidth="1"
          vectorEffect="non-scaling-stroke"
        >
          <circle cx="600" cy="400" r="380" />
          <circle cx="600" cy="400" r="290" />
          <circle cx="600" cy="400" r="120" />
          <line x1="0" y1="0" x2="1200" y2="800" />
          <line x1="1200" y1="0" x2="0" y2="800" />
          <line x1="600" y1="0" x2="600" y2="800" />
          <line x1="0" y1="400" x2="1200" y2="400" />
          <line x1="0" y1="200" x2="1200" y2="200" opacity="0.6" />
          <line x1="0" y1="600" x2="1200" y2="600" opacity="0.6" />
          <line x1="400" y1="0" x2="400" y2="800" opacity="0.6" />
          <line x1="800" y1="0" x2="800" y2="800" opacity="0.6" />
        </svg>
      ) : null}
    </div>
  );
}
