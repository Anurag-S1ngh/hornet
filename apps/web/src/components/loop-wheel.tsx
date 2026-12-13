"use client";

import { useEffect, useRef, useState } from "react";

export type LoopStep = {
  number: string;
  title: string;
  body: string;
  status: string;
  points: readonly string[];
};

/** Card tints, in step order. Navy text clears 9:1 on every one. */
const TINTS = ["#cdc6ff", "#b4daf4", "#fdc9a8", "#f8bde6"] as const;
/** Angle between neighbouring cards on the wheel. */
const STEP_DEG = 48;
/** How long scrolling must pause before the wheel settles on a card. */
const SNAP_DELAY_MS = 140;
/**
 * Move further than this (fraction of the way to the next card) and letting go carries you on
 * to the next card in the direction you were scrolling. Anything less is treated as a nudge and
 * settles back. Without this, a short scroll could never reach the next card.
 */
const SNAP_COMMIT = 0.06;
/** Cards further round the wheel than this fade out, so nothing dangles below the section. */
const MAX_VISIBLE_DEG = 66;

/** A thin band of ticks at the rim of the ring. Symmetric, so it can rotate freely. */
const RIM_BAND: React.CSSProperties = {
  maskImage:
    "radial-gradient(closest-side, transparent calc(100% - 1.75rem), black calc(100% - 1.75rem), black 100%, transparent 100%)",
  WebkitMaskImage:
    "radial-gradient(closest-side, transparent calc(100% - 1.75rem), black calc(100% - 1.75rem), black 100%, transparent 100%)",
};

/** Fixed fade: only the arc over the top of the ring shows; it fades out down the sides. */
const ARC_FADE: React.CSSProperties = {
  maskImage: "linear-gradient(to bottom, black 0%, black 16%, transparent 30%)",
  WebkitMaskImage: "linear-gradient(to bottom, black 0%, black 16%, transparent 30%)",
};

/**
 * The regression loop as a wheel. While the section is pinned, scrolling turns a large
 * tick-marked ring and each step's card swings up to the top in turn; a faded copy of step 01
 * waits after the last card, because the loop starts again.
 *
 * Progressive: the server (and anyone with reduced motion or no JS) gets the same cards as a
 * plain grid. Step headings are real <h3>s and exist exactly once; the decorative "loop again"
 * cards are hidden from assistive tech.
 */
export function LoopWheel({
  steps,
  header,
}: {
  steps: readonly LoopStep[];
  header: React.ReactNode;
}) {
  const [mode, setMode] = useState<"flat" | "wheel">("flat");
  const [active, setActive] = useState(0);
  const trackRef = useRef<HTMLDivElement>(null);
  const wheelRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);

  // Decide on the wheel only once we know motion is welcome.
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const apply = () => setMode(reduce.matches ? "flat" : "wheel");
    apply();
    reduce.addEventListener("change", apply);
    return () => reduce.removeEventListener("change", apply);
  }, []);

  useEffect(() => {
    if (mode !== "wheel") return;
    const track = trackRef.current;
    const wheel = wheelRef.current;
    if (!track || !wheel) return;
    let frame = 0;
    let last = -1;

    function update() {
      frame = 0;
      const rect = track!.getBoundingClientRect();
      const travel = Math.max(1, rect.height - window.innerHeight);
      const p = Math.min(1, Math.max(0, -rect.top / travel));
      // Dwell on each card, then glide to the next: ease the fractional part between cards.
      const f = p * (steps.length - 1);
      const i = Math.min(steps.length - 2, Math.floor(f));
      const frac = f - i;
      const t = Math.min(1, Math.max(0, (frac - 0.22) / 0.56));
      const eased = t * t * (3 - 2 * t);
      const position = Math.min(steps.length - 1, i + eased);

      wheel!.style.transform = `rotate(${-position * STEP_DEG}deg)`;
      if (ringRef.current) ringRef.current.style.transform = wheel!.style.transform;
      for (const arm of wheel!.querySelectorAll<HTMLElement>("[data-angle]")) {
        const offset = Number(arm.dataset.angle) - position * STEP_DEG;
        arm.style.opacity = String(
          Math.min(1, Math.max(0, (MAX_VISIBLE_DEG - Math.abs(offset)) / 14)),
        );
      }
      const nearest = Math.round(position);
      if (nearest !== last) {
        last = nearest;
        setActive(nearest);
      }
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(update);
    }

    // Snap: only while the wheel is pinned, and only once the reader has stopped scrolling.
    // It follows the direction of travel, like a carousel: scroll a little towards the next card
    // and it carries on to it; a tiny nudge settles back. The rest of the page scrolls freely.
    let snapTimer = 0;
    let lastY = window.scrollY;
    let direction = 0;
    let restCard = -1; // the card we last settled on
    function snap() {
      const rect = track!.getBoundingClientRect();
      const travel = rect.height - window.innerHeight;
      if (travel <= 0) return;
      const into = -rect.top;
      if (into < 1 || into > travel - 1) return; // not pinned (or at either edge): leave it be
      const stepPx = travel / (steps.length - 1);
      const at = into / stepPx;
      const nearest = Math.round(at);
      // Sitting on a card (e.g. after a jump link): that's where we are now.
      if (restCard < 0 || Math.abs(at - nearest) < 0.01) restCard = nearest;
      let card = restCard;
      if (Math.abs(at - restCard) >= SNAP_COMMIT) {
        // A little tolerance so 1.9996 isn't mistaken for "just past card 1".
        card =
          direction > 0 ? Math.ceil(at - 0.01) : direction < 0 ? Math.floor(at + 0.01) : nearest;
      }
      card = Math.min(steps.length - 1, Math.max(0, card));
      restCard = card;
      const target = window.scrollY - into + card * stepPx;
      if (Math.abs(target - window.scrollY) > 2) {
        window.scrollTo({ top: Math.round(target), behavior: "smooth" });
      }
    }
    function onScroll() {
      const y = window.scrollY;
      if (y !== lastY) direction = y > lastY ? 1 : -1;
      lastY = y;
      schedule();
      window.clearTimeout(snapTimer);
      snapTimer = window.setTimeout(snap, SNAP_DELAY_MS);
    }

    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(snapTimer);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", schedule);
    };
  }, [mode, steps.length]);

  if (mode === "flat") {
    return (
      <div className="relative isolate py-24 sm:py-32">
        <div className="mx-auto w-[min(1080px,calc(100%-2.5rem))] px-4 sm:px-8">
          {header}
          <ol className="mt-14 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map((step, index) => (
              <li key={step.number}>
                <StepCard step={step} tint={TINTS[index % TINTS.length]} />
              </li>
            ))}
          </ol>
        </div>
      </div>
    );
  }

  const ghost = steps[0];
  return (
    <div ref={trackRef} className="relative h-[475svh]">
      <div className="sticky top-0 isolate flex h-svh flex-col">
        <div className="mx-auto w-[min(1080px,calc(100%-2.5rem))] shrink-0 px-4 pt-20 sm:px-8 sm:pt-24">
          {header}
        </div>

        <div className="relative mt-8 flex-1 sm:mt-10 [--card-lift:8.5rem] [--r:clamp(24rem,46vw,46rem)] sm:[--card-lift:9.5rem]">
          {/* The tick ring. The wrapper stays still and fades the ring out down the sides, so the
              arc over the top is always the visible part; only the ticks inside it turn. */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-[calc(var(--card-lift)+2.5rem)] left-1/2 -ml-[var(--r)] size-[calc(var(--r)*2)]"
            style={ARC_FADE}
          >
            <div
              ref={ringRef}
              className="size-full rounded-full bg-[repeating-conic-gradient(from_0deg,rgb(6_27_49/0.32)_0deg_0.16deg,transparent_0.16deg_1.2deg)] will-change-transform"
              style={RIM_BAND}
            />
          </div>

          {/* The wheel carrying the cards. */}
          <div
            ref={wheelRef}
            className="absolute top-[calc(var(--card-lift)+2.5rem)] left-1/2 -ml-[var(--r)] size-[calc(var(--r)*2)] rounded-full will-change-transform"
          >
            <ol>
              {steps.map((step, index) => (
                <Arm key={step.number} angle={index * STEP_DEG}>
                  <StepCard
                    step={step}
                    tint={TINTS[index % TINTS.length]}
                    dimmed={active !== index}
                  />
                </Arm>
              ))}
            </ol>
            {/* After the last step the loop begins again. Decorative. */}
            <div aria-hidden="true">
              <Arm angle={steps.length * STEP_DEG} as="div">
                <StepCard step={ghost} tint={TINTS[0]} dimmed ghost />
              </Arm>
            </div>
          </div>
        </div>

        <p className="pointer-events-none absolute right-0 bottom-6 left-0 text-center text-[0.8125rem] text-slate-deep">
          <span className="num text-base text-navy">{steps[active]?.number}</span>
          <span className="mx-1.5">/</span>
          <span className="num text-base">{String(steps.length).padStart(2, "0")}</span>
        </p>
      </div>
    </div>
  );
}

/** Positions a card on the rim of the wheel at `angle`, upright when the wheel brings it to the top. */
function Arm({
  angle,
  children,
  as: Tag = "li",
}: {
  angle: number;
  children: React.ReactNode;
  as?: "li" | "div";
}) {
  return (
    <Tag
      data-angle={angle}
      className="absolute top-0 left-1/2 h-[var(--r)] w-0 origin-bottom transition-opacity duration-300"
      style={{ transform: `rotate(${angle}deg)` }}
    >
      <div className="absolute top-[calc(var(--card-lift)*-1-2.5rem)] left-0 w-[min(19rem,78vw)] -translate-x-1/2 sm:w-[21rem]">
        {children}
      </div>
    </Tag>
  );
}

function StepCard({
  step,
  tint,
  dimmed = false,
  ghost = false,
}: {
  step: LoopStep;
  tint: string;
  dimmed?: boolean;
  ghost?: boolean;
}) {
  const Title = ghost ? "p" : "h3";
  return (
    <article className="relative overflow-hidden rounded-lg border border-mist bg-white">
      {/* An opaque veil (not opacity) dims resting cards, so the ring never shows through. */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 z-10 bg-white transition-opacity duration-500 ${
          ghost ? "opacity-55" : dimmed ? "opacity-25" : "opacity-0"
        }`}
      />
      <div className="relative h-40 overflow-hidden sm:h-44" style={{ backgroundColor: tint }}>
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -right-3 -bottom-[3.4rem] text-[11rem] leading-none font-semibold tracking-[-0.07em] text-white select-none sm:text-[12.5rem]"
        >
          {step.number}
        </span>
        <div className="relative flex h-full flex-col justify-between p-5">
          <Title className="text-[2rem] leading-none font-normal tracking-[-0.05em] text-navy">
            {step.title}
          </Title>
          <span className="w-fit rounded-sm bg-white/85 px-3 py-1 text-navy">
            <span className="num text-[1rem]">{ghost ? "again" : step.status}</span>
          </span>
        </div>
      </div>
      <div className="p-5">
        <p className="text-[0.9375rem] leading-6 text-navy">{step.body}</p>
        {ghost ? null : (
          <ul className="mt-3">
            {step.points.map((point) => (
              <li
                key={point}
                className="flex items-start gap-3 border-t border-mist py-2.5 text-[0.875rem] leading-5 text-slate-deep"
              >
                <span className="mt-[0.4rem] size-1.5 shrink-0 bg-navy" aria-hidden="true" />
                {point}
              </li>
            ))}
          </ul>
        )}
      </div>
    </article>
  );
}
