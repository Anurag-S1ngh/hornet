import Link from "next/link";

import { DotMatrix } from "@/components/dot-matrix";

const MATRIX_COLS = 144;
const MATRIX_ROWS = 90;

function noise(n: number) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

function clampHeight(value: number) {
  return Math.max(3, Math.min(19, value));
}

function baseHeight(col: number) {
  const base = 9 + Math.sin(col * 0.11) * 3 + Math.sin(col * 0.037 + 1.7) * 2.5;
  const jitter = (noise(col) - 0.5) * 7;
  const spike = noise(col * 3.7) > 0.9 ? 7 : 0;
  const dip = noise(col * 5.3) < 0.15 ? 5 : 0;

  return clampHeight(Math.round(base + jitter + spike - dip));
}

const barHeights: number[] = [];

for (let col = 0; col < MATRIX_COLS; col += 1) {
  let height = baseHeight(col);
  const previous = barHeights[col - 1];

  if (previous !== undefined && height === previous) {
    height = previous >= 19 ? previous - 1 : previous + 1;
  }

  barHeights.push(height);
}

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
      <section className="relative isolate flex min-h-[88svh] flex-col overflow-hidden border-b border-foreground/10">
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="absolute inset-x-0 bottom-0 flex justify-center">
            <div className="origin-bottom scale-[0.7] sm:scale-100">
              <DotMatrix heights={barHeights} rows={MATRIX_ROWS} cell={18} className="shrink-0" />
            </div>
          </div>
          <div className="absolute inset-0 bg-[linear-gradient(to_bottom,var(--background)_0%,var(--background)_30%,transparent_58%)]" />
        </div>

        <header className="relative z-10 mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-7">
          <Link href="/" className="font-display text-xl tracking-tight">
            Hornet<span className="text-signal">.</span>
          </Link>
          <nav className="flex items-center gap-5">
            <Link
              href="/login"
              className="label-caps text-muted-foreground transition-opacity hover:opacity-60"
            >
              Log in
            </Link>
            <Link
              href="/signup"
              className="label-caps bg-foreground px-4 py-2.5 text-background transition-opacity hover:opacity-80"
            >
              Get started
            </Link>
          </nav>
        </header>

        <div className="relative z-10 flex flex-1 items-start justify-center">
          <div className="mx-auto w-full max-w-3xl px-6 pt-14 pb-24 text-center sm:pt-16">
            <p className="label-caps text-dot-blue">Agent evaluation platform</p>
            <h1 className="mt-7 font-display text-5xl leading-[0.92] tracking-tight text-balance sm:text-7xl">
              Know whether your agent actually got better.
            </h1>
            <p className="mx-auto mt-8 max-w-lg text-base leading-relaxed text-muted-foreground">
              Versioned datasets, configurable evaluators, and reproducible experiments for any
              agent — across models, frameworks, and providers.
            </p>
            <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
              <Link
                href="/signup"
                className="inline-flex h-11 items-center bg-foreground px-6 text-sm font-medium text-background transition-opacity hover:opacity-80"
              >
                Start evaluating
              </Link>
              <Link
                href="/login"
                className="inline-flex h-11 items-center border border-foreground/25 px-6 text-sm font-medium text-foreground transition-colors hover:bg-accent"
              >
                Sign in
              </Link>
            </div>
          </div>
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
