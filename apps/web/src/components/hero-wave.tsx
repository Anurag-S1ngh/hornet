"use client";

import { useEffect, useState } from "react";

import { DotMatrix } from "./dot-matrix";

const COLS = 144;
const ROWS = 90;
const MIN_HEIGHT = 5;
const MAX_HEIGHT = 19;

function clampHeight(value: number) {
  return Math.max(MIN_HEIGHT, Math.min(MAX_HEIGHT, value));
}

function buildHeights(phase: number) {
  const heights: number[] = [];

  for (let col = 0; col < COLS; col += 1) {
    const wave =
      Math.sin(col * 0.16 + phase) * 4 +
      Math.sin(col * 0.055 + 1.2 - phase * 0.6) * 3 +
      Math.sin(col * 0.31 + 0.4 + phase) * 1.2;

    let height = clampHeight(Math.round(10 + wave));
    const previous = heights[col - 1];

    if (previous !== undefined && height === previous) {
      const step = col % 2 === 0 ? 1 : -1;
      const next = previous + step;
      height = clampHeight(next === previous ? previous - step : next);
    }

    heights.push(height);
  }

  return heights;
}

export function HeroWave({ className }: { className?: string }) {
  const [phase, setPhase] = useState(0);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }

    const id = window.setInterval(() => setPhase((value) => value + 0.09), 900);

    return () => window.clearInterval(id);
  }, []);

  return <DotMatrix heights={buildHeights(phase)} rows={ROWS} cell={18} className={className} />;
}
