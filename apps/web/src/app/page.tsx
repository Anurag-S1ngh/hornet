import { Button } from "@hornet/ui/components/button";
import Link from "next/link";

import { BrandLockup, BrandMark } from "@/components/brand";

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

const palette = [
  "bg-brand",
  "bg-peach",
  "bg-ink-soft ring-1 ring-paper/10",
  "bg-lilac",
  "bg-paper",
] as const;

export default function Home() {
  return (
    <div className="min-h-svh bg-ink text-paper">
      <header className="pointer-events-none sticky top-0 z-50 px-3 pt-4 sm:px-4 sm:pt-6">
        <div className="pointer-events-auto mx-auto flex w-full max-w-[1560px] items-center justify-between gap-3 rounded-3xl border border-white/10 bg-graphite/90 px-4 py-2.5 shadow-[0_12px_40px_rgba(0,0,0,0.45)] backdrop-blur-xl sm:px-6">
          <Link href="/" aria-label="Hornet home">
            <BrandLockup />
          </Link>

          <nav className="flex items-center gap-1 sm:gap-2">
            <Link
              href="#features"
              className="hidden px-3 text-sm text-paper/70 transition-colors hover:text-paper sm:block"
            >
              Features
            </Link>
            <Link
              href="/login"
              className="rounded-[5px] px-3 py-2 text-sm text-paper/70 transition-colors hover:text-paper"
            >
              Log in
            </Link>
            <Button
              nativeButton={false}
              className="label-caps h-9 rounded-[5px] bg-brand px-4 text-paper hover:bg-brand-deep"
              render={<Link href="/signup" />}
            >
              Get started
            </Button>
          </nav>
        </div>
      </header>

      <section className="mx-auto w-full max-w-[1560px] px-3 pt-4 sm:px-4 sm:pt-5">
        <div className="relative isolate flex min-h-[calc(100svh-9rem)] flex-col overflow-hidden rounded-[20px] bg-paper text-ink">
          <div className="pointer-events-none absolute inset-y-0 right-0 w-[112%] sm:w-[88%] lg:w-[76%]">
            <img
              src="/brand/halftone.svg"
              alt=""
              aria-hidden="true"
              draggable={false}
              className="h-full w-full object-cover object-right"
            />
          </div>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 w-full bg-gradient-to-r from-paper from-45% via-paper/85 via-72% to-transparent sm:hidden"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 hidden w-[54%] bg-gradient-to-r from-paper via-paper/75 to-transparent sm:block"
          />

          <div className="relative z-10 flex flex-1 flex-col p-6 sm:p-10 lg:p-14">
            <h1 className="max-w-[17ch] text-[clamp(2.3rem,7.4vw,7.4rem)] font-semibold uppercase leading-[0.85] tracking-[-0.055em] text-balance">
              Better evals,
              <br />
              stronger
              <br />
              agents.
            </h1>

            <div className="mt-auto flex flex-col gap-10 pt-14 sm:flex-row sm:items-end sm:justify-between">
              <div className="max-w-md">
                <p className="text-base leading-relaxed text-ink/65">
                  Versioned datasets, configurable evaluators, and reproducible experiments for any
                  agent — across models, frameworks, and providers.
                </p>
                <div className="mt-7 flex flex-wrap items-center gap-3">
                  <Button
                    size="lg"
                    nativeButton={false}
                    className="label-caps h-11 rounded-[5px] bg-brand px-5 text-paper hover:bg-brand-deep"
                    render={<Link href="/signup" />}
                  >
                    Start evaluating
                  </Button>
                  <Button
                    size="lg"
                    variant="ghost"
                    nativeButton={false}
                    className="label-caps h-11 rounded-[5px] px-4 text-ink/70 hover:bg-ink/5 hover:text-ink"
                    render={<Link href="#features" />}
                  >
                    See how it works
                  </Button>
                </div>
              </div>

              <BrandMark className="size-12 self-end text-brand sm:size-16 sm:self-auto" />
            </div>
          </div>
        </div>

        <div aria-hidden="true" className="grid grid-cols-5 gap-2 px-1 py-8 sm:gap-3 sm:py-10">
          {palette.map((color) => (
            <span key={color} className={`h-1.5 rounded-full ${color}`} />
          ))}
        </div>

        <section id="features" className="scroll-mt-8 pb-20 sm:pb-28">
          <div className="flex flex-col gap-6 px-2 pt-16 pb-12 sm:px-4 sm:pt-24 sm:pb-16 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="label-caps text-brand">Built for regression testing</p>
              <h2 className="mt-4 max-w-xl text-4xl font-semibold leading-[0.95] tracking-[-0.04em] sm:text-5xl">
                Ship agents you can trust.
              </h2>
            </div>
            <p className="max-w-sm text-sm leading-relaxed text-paper/65">
              Datasets, evaluators, and experiments share one model, so a score is always tied to
              the exact inputs that produced it.
            </p>
          </div>

          <div className="grid gap-4 sm:gap-5 md:grid-cols-3">
            {features.map((feature, index) => (
              <article
                key={feature.title}
                className="flex min-h-64 flex-col justify-between rounded-[18px] bg-paper p-7 text-ink sm:p-8"
              >
                <div className="flex items-start justify-between">
                  <span className="label-caps text-brand">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <BrandMark className="size-5 text-ink/12" />
                </div>
                <div className="mt-16">
                  <h3 className="text-2xl font-semibold tracking-[-0.03em]">{feature.title}</h3>
                  <p className="mt-3 text-sm leading-relaxed text-ink/60">{feature.body}</p>
                </div>
              </article>
            ))}
          </div>

          <div className="relative mt-4 overflow-hidden rounded-[18px] bg-brand text-paper sm:mt-6">
            <div
              aria-hidden="true"
              className="absolute inset-0 opacity-20 [background-image:radial-gradient(circle,#fcfbf9_1px,transparent_1.1px)] [background-size:12px_12px]"
            />
            <div className="relative z-10 flex flex-col gap-8 p-8 sm:flex-row sm:items-end sm:justify-between sm:p-12">
              <div>
                <p className="label-caps text-paper/85">The loop</p>
                <p className="mt-5 text-4xl font-semibold uppercase leading-[0.88] tracking-[-0.045em] sm:text-6xl lg:text-7xl">
                  Measure.
                  <br />
                  Compare.
                  <br />
                  Ship.
                </p>
              </div>
              <BrandMark className="size-14 text-paper sm:size-20" />
            </div>
          </div>
        </section>
      </section>

      <footer className="mx-auto w-full max-w-[1560px] px-3 pb-4 sm:px-4 sm:pb-6">
        <div className="flex flex-col gap-6 border-t border-paper/12 px-2 py-14 sm:flex-row sm:items-center sm:justify-between sm:px-4 sm:py-16">
          <BrandLockup />
          <div className="flex items-center gap-5 text-sm text-paper/70">
            <Link href="/login" className="transition-colors hover:text-paper">
              Log in
            </Link>
            <Link href="/signup" className="transition-colors hover:text-paper">
              Get started
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
