"use client";

import { useEffect, useRef } from "react";

/**
 * A paragraph whose words fill from muted to ink as the reader scrolls. When placed inside a
 * `.manifesto-track` (a tall wrapper with a sticky child), progress follows the track, so the
 * paragraph holds still while it fills. The words are ordinary text in a single <p>, so screen
 * readers and search engines read the sentence unchanged; reduced motion shows it fully inked.
 */
export function ScrollFillText({ text, className }: { text: string; className?: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const words = text.split(" ");

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const spans = Array.from(node.querySelectorAll<HTMLSpanElement>(".fill-word"));
    const track = node.closest<HTMLElement>(".manifesto-track");
    let lit = -1;
    let frame = 0;

    function progress() {
      const vh = window.innerHeight;
      if (track && track.offsetHeight > vh * 1.05) {
        const rect = track.getBoundingClientRect();
        // 0 when the hold begins, 1 a little before it ends.
        return (-rect.top + vh * 0.15) / ((rect.height - vh) * 0.85);
      }
      const rect = node!.getBoundingClientRect();
      return (vh * 0.85 - rect.top) / (rect.height + vh * 0.35);
    }

    function update() {
      frame = 0;
      const p = reduce.matches ? 1 : Math.min(1, Math.max(0, progress()));
      const next = Math.round(p * spans.length);
      if (next === lit) return;
      spans.forEach((span, index) => {
        if (index < next) span.setAttribute("data-on", "");
        else span.removeAttribute("data-on");
      });
      lit = next;
    }

    function schedule() {
      if (!frame) frame = requestAnimationFrame(update);
    }

    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    reduce.addEventListener("change", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      reduce.removeEventListener("change", schedule);
    };
  }, []);

  return (
    <p ref={ref} className={className}>
      {words.map((word, index) => (
        // oxlint-disable-next-line react/no-array-index-key -- words repeat; order is fixed
        <span key={index}>
          <span className="fill-word">{word}</span>
          {index < words.length - 1 ? " " : null}
        </span>
      ))}
    </p>
  );
}
