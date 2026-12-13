"use client";

import { useEffect, useState } from "react";

const TICKS = 28;

/**
 * A fixed tick ruler on the right edge that tracks reading progress. Decorative, desktop only,
 * and hidden until the reader has scrolled past `revealAfter` pixels (so it stays out of the hero).
 */
export function ScrollRuler({ revealAfter = 640 }: { revealAfter?: number }) {
  const [state, setState] = useState({ visible: false, tick: 0 });

  useEffect(() => {
    let frame = 0;
    function update() {
      frame = 0;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const progress = max > 0 ? window.scrollY / max : 0;
      setState({
        visible: window.scrollY > revealAfter,
        tick: Math.min(TICKS - 1, Math.round(progress * (TICKS - 1))),
      });
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(update);
    }
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [revealAfter]);

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none fixed top-1/2 right-6 z-40 hidden -translate-y-1/2 flex-col items-end gap-[7px] transition-opacity duration-500 xl:flex ${
        state.visible ? "opacity-100" : "opacity-0"
      }`}
    >
      {Array.from({ length: TICKS }, (_, index) => {
        const distance = Math.abs(index - state.tick);
        const width = distance === 0 ? 48 : distance === 1 ? 32 : index % 5 === 0 ? 40 : 22;
        return (
          <span
            key={index}
            className={`h-px transition-all duration-300 ${distance === 0 ? "bg-navy" : distance === 1 ? "bg-navy/50" : "bg-navy/20"}`}
            style={{ width }}
          />
        );
      })}
    </div>
  );
}
