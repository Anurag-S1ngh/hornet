import Link from "next/link";

import { DotField, DotSkyline } from "@/components/dot-matrix";

const SKYLINE_COLS = 120;

const skylineHeights = Array.from({ length: SKYLINE_COLS }, (_, col) => {
  const wave = Math.sin(col * 0.5) * 2 + Math.sin(col * 0.17) * 2;
  return Math.max(1, Math.round(3 + ((col * 7) % 6) + wave));
});

const features = [
  {
    title: "Versioned datasets",
    body: "Snapshot test cases as immutable versions so every experiment stays reproducible, even as your suite grows.",
  },
  {
    title: "Configurable evaluators",
    body: "Score outputs with exact match, contains, JSON schema, or LLM-as-a-judge — several per test case.",
  },
  {
    title: "Reproducible experiments",
    body: "Pin a dataset version, an agent version, and its evaluators to compare regressions before you ship.",
  },
] as const;

export default function Home() {
  return (
    <div className="min-h-svh bg-background">
      <section className="relative isolate overflow-hidden bg-hero text-hero-foreground">
        <div className="pointer-events-none absolute inset-0 text-white/10">
          <DotField cols={96} rows={26} density={0.22} seed={23} />
        </div>

        <div className="relative mx-auto flex max-w-6xl items-center justify-between px-6 py-6">
          <span className="font-display text-xl tracking-tight">
            Hornet<span className="text-white/60">.</span>
          </span>
          <nav className="flex items-center gap-4">
            <Link
              href="/login"
              className="label-caps text-white/80 transition-opacity hover:opacity-60"
            >
              Log in
            </Link>
            <Link
              href="/signup"
              className="label-caps bg-white px-4 py-2.5 text-hero transition-opacity hover:opacity-80"
            >
              Get started
            </Link>
          </nav>
        </div>

        <div className="relative mx-auto max-w-3xl px-6 pb-16 pt-24 text-center sm:pt-32">
          <p className="label-caps text-white/60">Agent evaluation platform</p>
          <h1 className="mt-6 font-display text-5xl leading-[0.9] tracking-tight text-balance sm:text-7xl">
            Know whether your agent actually got better.
          </h1>
          <p className="mx-auto mt-8 max-w-md text-base leading-relaxed text-white/70">
            Versioned datasets, configurable evaluators, and reproducible experiments for any agent
            — across models, frameworks, and providers.
          </p>
          <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/signup"
              className="inline-flex h-10 items-center bg-white px-5 text-sm font-medium text-hero transition-opacity hover:opacity-90"
            >
              Start evaluating
            </Link>
            <Link
              href="/login"
              className="inline-flex h-10 items-center border border-white/25 bg-black/20 px-5 text-sm font-medium text-white transition-colors hover:bg-black/35"
            >
              Sign in
            </Link>
          </div>
        </div>

        <div className="pointer-events-none relative h-20 overflow-hidden text-white/25 sm:h-24">
          <DotSkyline heights={skylineHeights} className="h-full w-full" />
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-6 py-20">
        <div className="flex items-baseline justify-between border-b border-foreground/10 pb-6">
          <h2 className="font-display text-3xl tracking-tight">Built for regression testing</h2>
          <p className="label-caps hidden sm:block">Datasets · Evaluators · Experiments</p>
        </div>

        <div className="grid gap-px bg-foreground/10 sm:grid-cols-3">
          {features.map((feature, index) => (
            <article key={feature.title} className="bg-background p-8">
              <p className="label-caps">{String(index + 1).padStart(2, "0")}</p>
              <h3 className="mt-4 font-display text-2xl tracking-tight">{feature.title}</h3>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{feature.body}</p>
            </article>
          ))}
        </div>
      </section>

      <footer className="border-t border-foreground/10">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-8">
          <span className="font-display text-lg tracking-tight">
            Hornet<span className="text-signal">.</span>
          </span>
          <p className="label-caps">Measure · Compare · Ship</p>
        </div>
      </footer>
    </div>
  );
}
