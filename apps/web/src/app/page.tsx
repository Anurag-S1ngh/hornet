import { Button } from "@hornet/ui/components/button";
import {
  ArrowRight,
  Braces,
  Check,
  Database,
  GitCompareArrows,
  Layers3,
  ShieldCheck,
  SlidersHorizontal,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";

import { BrandLockup, BrandMark } from "@/components/brand";
import { EvaluationPreview } from "@/components/evaluation-preview";

const features = [
  {
    icon: Database,
    number: "01",
    title: "Freeze the test, not the progress.",
    body: "Snapshot test cases into immutable dataset versions. Every result stays tied to the exact inputs that produced it, even as your suite evolves.",
    detail: "Versioned JSON datasets",
    className: "md:col-span-5",
  },
  {
    icon: SlidersHorizontal,
    number: "02",
    title: "Score what actually matters.",
    body: "Combine exact match, keywords, JSON schema, custom HTTP, and LLM judges. Attach thresholds and multiple evaluators to every run.",
    detail: "Composable evaluators",
    className: "md:col-span-7",
  },
  {
    icon: GitCompareArrows,
    number: "03",
    title: "Catch regressions before your users do.",
    body: "Compare experiments or agent versions side by side. See pass-rate shifts, evaluator deltas, costs, duration, and the individual cases that changed.",
    detail: "Case-level comparisons",
    className: "md:col-span-12",
  },
] as const;

const steps = [
  { number: "01", title: "Pin", body: "Choose a dataset and agent version." },
  { number: "02", title: "Run", body: "Execute cases with controlled concurrency." },
  { number: "03", title: "Score", body: "Apply the evaluators your product needs." },
  { number: "04", title: "Compare", body: "Ship the change with evidence, not vibes." },
] as const;

export default function Home() {
  return (
    <div className="min-h-svh bg-ink text-paper">
      <a href="#main-content" className="skip-link">
        Skip to content
      </a>
      <header className="sticky top-0 z-50 border-b border-white/8 bg-ink/90 backdrop-blur-xl">
        <div className="mx-auto flex h-[4.5rem] w-full max-w-[1440px] items-center justify-between px-5 sm:px-8">
          <Link href="/" aria-label="Hornet home" className="rounded-sm">
            <BrandLockup />
          </Link>
          <nav className="flex items-center gap-1 sm:gap-2" aria-label="Main navigation">
            <Link
              href="#workflow"
              className="hidden rounded-md px-3 py-2 text-sm text-paper/60 transition-colors hover:bg-white/5 hover:text-paper sm:block"
            >
              How it works
            </Link>
            <Link
              href="/login"
              className="rounded-md px-3 py-2 text-sm text-paper/70 transition-colors hover:bg-white/5 hover:text-paper"
            >
              Log in
            </Link>
            <Button
              nativeButton={false}
              className="ml-1 h-10 bg-brand-deep px-4 text-paper hover:bg-[#b94215]"
              render={<Link href="/signup" />}
            >
              Start evaluating
              <ArrowRight data-icon="inline-end" />
            </Button>
          </nav>
        </div>
      </header>

      <main id="main-content">
        <section className="mx-auto w-full max-w-[1440px] px-3 pt-3 sm:px-5 sm:pt-5">
          <div className="relative isolate overflow-hidden rounded-xl bg-paper text-ink">
            <Image
              src="/brand/halftone.svg"
              alt=""
              aria-hidden="true"
              fill
              priority
              sizes="(max-width: 1440px) 100vw, 1440px"
              className="pointer-events-none -z-10 object-cover object-right opacity-35"
            />
            <div
              className="pointer-events-none absolute inset-0 -z-10 bg-paper/55"
              aria-hidden="true"
            />
            <div className="grid gap-12 px-5 py-10 sm:px-8 sm:py-14 lg:grid-cols-[0.9fr_1.1fr] lg:items-center lg:gap-14 lg:px-12 lg:py-16 xl:px-16 xl:py-20">
              <div className="relative">
                <div className="flex items-center gap-3 font-mono text-[0.65rem] font-medium tracking-[0.13em] text-ink/55 uppercase">
                  <span className="h-px w-7 bg-brand" aria-hidden="true" />
                  Evaluation infrastructure for AI agents
                </div>
                <h1 className="mt-7 max-w-[12ch] text-[clamp(3rem,6.5vw,6.6rem)] font-semibold uppercase leading-[0.86] tracking-[-0.065em] text-balance">
                  Know when your agent gets better.
                </h1>
                <p className="mt-7 max-w-lg text-base leading-7 text-ink/65 sm:text-lg sm:leading-8">
                  Turn agent changes into evidence. Version your test cases, run structured evals,
                  and catch regressions before they reach production.
                </p>
                <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                  <Button
                    size="lg"
                    nativeButton={false}
                    className="bg-brand-deep px-5 text-paper hover:bg-[#b94215]"
                    render={<Link href="/signup" />}
                  >
                    Build your first eval
                    <ArrowRight data-icon="inline-end" />
                  </Button>
                  <Button
                    size="lg"
                    variant="outline"
                    nativeButton={false}
                    className="border-ink/15 bg-paper/60 text-ink hover:bg-ink/5"
                    render={<Link href="#workflow" />}
                  >
                    See the workflow
                  </Button>
                </div>
                <ul className="mt-8 flex flex-wrap gap-x-5 gap-y-2 text-xs text-ink/55">
                  {["Model agnostic", "Framework agnostic", "Reproducible by default"].map(
                    (item) => (
                      <li key={item} className="flex items-center gap-1.5">
                        <Check className="size-3.5 text-brand-deep" aria-hidden="true" />
                        {item}
                      </li>
                    ),
                  )}
                </ul>
              </div>

              <div className="relative lg:translate-y-4">
                <div className="absolute -top-5 right-0 hidden items-center gap-2 font-mono text-[0.6rem] tracking-[0.12em] text-ink/45 uppercase sm:flex">
                  <span className="size-1.5 rounded-full bg-brand" aria-hidden="true" />
                  Comparison view / simplified
                </div>
                <EvaluationPreview />
                <div className="mt-3 flex items-center justify-between px-1 font-mono text-[0.6rem] text-ink/45">
                  <span>EXPERIMENT 024</span>
                  <span>128 CASES · 3 EVALUATORS</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section
          className="mx-auto w-full max-w-[1440px] px-5 py-20 sm:px-8 sm:py-28"
          aria-labelledby="features-title"
        >
          <div className="grid gap-8 border-b border-white/10 pb-12 md:grid-cols-2 md:items-end">
            <div>
              <p className="label-caps text-brand">A system of record for quality</p>
              <h2
                id="features-title"
                className="mt-5 max-w-xl text-4xl font-semibold leading-[0.98] tracking-[-0.05em] sm:text-5xl"
              >
                Less guessing.
                <br />
                More shipping.
              </h2>
            </div>
            <p className="max-w-lg text-sm leading-7 text-paper/55 md:justify-self-end">
              Hornet connects datasets, evaluators, agents, and experiments in one reproducible
              model. No orphaned scores. No mystery runs. Just a clear history of what changed.
            </p>
          </div>

          <div className="mt-6 grid gap-4 md:grid-cols-12">
            {features.map((feature) => (
              <article
                key={feature.number}
                className={`group relative flex min-h-72 flex-col overflow-hidden rounded-lg border border-white/10 bg-graphite p-6 transition-colors duration-300 hover:border-white/20 sm:p-8 ${feature.className}`}
              >
                <div className="flex items-start justify-between">
                  <span className="grid size-10 place-items-center rounded-md border border-brand/25 bg-brand/10 text-brand">
                    <feature.icon className="size-5" aria-hidden="true" />
                  </span>
                  <span className="font-mono text-xs text-paper/55">/{feature.number}</span>
                </div>
                <div
                  className={`mt-12 ${feature.number === "03" ? "md:max-w-[52%] xl:max-w-2xl" : ""}`}
                >
                  <p className="font-mono text-[0.65rem] tracking-[0.12em] text-brand uppercase">
                    {feature.detail}
                  </p>
                  <h3 className="mt-3 text-2xl font-semibold leading-tight tracking-[-0.035em] sm:text-3xl">
                    {feature.title}
                  </h3>
                  <p className="mt-4 max-w-xl text-sm leading-7 text-paper/55">{feature.body}</p>
                </div>
                {feature.number === "03" ? (
                  <div className="mt-8 grid grid-cols-3 gap-2 md:absolute md:right-8 md:bottom-8 md:mt-0 md:w-[38%]">
                    {["Improved", "Regressed", "Unchanged"].map((label, index) => (
                      <div key={label} className="rounded-md border border-white/8 bg-black/10 p-3">
                        <p
                          className={`font-mono text-lg ${index === 0 ? "text-[#c9e8a2]" : index === 1 ? "text-[#ff9c85]" : "text-paper/50"}`}
                        >
                          {[18, 3, 107][index]}
                        </p>
                        <p className="mt-1 text-[0.65rem] text-paper/55">{label}</p>
                      </div>
                    ))}
                  </div>
                ) : null}
              </article>
            ))}
          </div>
        </section>

        <section id="workflow" className="scroll-mt-24 border-y border-white/10 bg-[#191b20]">
          <div className="mx-auto grid w-full max-w-[1440px] gap-12 px-5 py-20 sm:px-8 sm:py-24 lg:grid-cols-[0.7fr_1.3fr] lg:gap-20">
            <div>
              <div className="flex items-center gap-2 text-brand">
                <Layers3 className="size-4" aria-hidden="true" />
                <p className="label-caps text-brand">The regression loop</p>
              </div>
              <h2 className="mt-5 text-4xl font-semibold leading-[1.02] tracking-[-0.05em] sm:text-5xl">
                One loop.
                <br />
                Every change.
              </h2>
              <p className="mt-5 max-w-sm text-sm leading-7 text-paper/55">
                A lightweight workflow for teams that need to move quickly without quietly making
                their agent worse.
              </p>
            </div>
            <ol className="grid gap-px overflow-hidden rounded-lg border border-white/10 bg-white/10 sm:grid-cols-2">
              {steps.map((step) => (
                <li key={step.number} className="relative bg-[#191b20] p-6 sm:min-h-48 sm:p-7">
                  <span className="font-mono text-xs text-brand">{step.number}</span>
                  <h3 className="mt-6 text-xl font-semibold tracking-[-0.025em]">{step.title}</h3>
                  <p className="mt-2 text-sm leading-6 text-paper/50">{step.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="mx-auto w-full max-w-[1440px] px-3 py-5 sm:px-5">
          <div className="relative isolate overflow-hidden rounded-xl bg-brand-deep px-6 py-12 sm:px-10 sm:py-16 lg:px-14">
            <div
              className="dot-grid pointer-events-none absolute inset-0 -z-10 opacity-20"
              aria-hidden="true"
            />
            <div className="flex flex-col gap-10 lg:flex-row lg:items-end lg:justify-between">
              <div>
                <div className="flex items-center gap-2 font-mono text-[0.65rem] tracking-[0.13em] text-paper/70 uppercase">
                  <ShieldCheck className="size-4" aria-hidden="true" />
                  Deploy with a receipt
                </div>
                <h2 className="mt-5 max-w-3xl text-4xl font-semibold uppercase leading-[0.92] tracking-[-0.055em] sm:text-6xl">
                  Your next agent change deserves evidence.
                </h2>
              </div>
              <Button
                size="lg"
                nativeButton={false}
                className="shrink-0 bg-paper text-ink hover:bg-white"
                render={<Link href="/signup" />}
              >
                Start evaluating
                <ArrowRight data-icon="inline-end" />
              </Button>
            </div>
          </div>
        </section>
      </main>

      <footer className="mx-auto w-full max-w-[1440px] px-5 pb-8 sm:px-8">
        <div className="flex flex-col gap-8 border-t border-white/10 py-10 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <BrandLockup />
            <p className="mt-3 text-xs text-paper/55">Better evals. Stronger agents.</p>
          </div>
          <div className="flex items-center gap-5 text-sm text-paper/55">
            <span className="hidden items-center gap-2 sm:flex">
              <Braces className="size-4" aria-hidden="true" />
              Built for builders
            </span>
            <Link
              href="/login"
              className="inline-flex min-h-11 items-center rounded-sm transition-colors hover:text-paper"
            >
              Log in
            </Link>
            <Link
              href="/signup"
              className="inline-flex min-h-11 items-center rounded-sm transition-colors hover:text-paper"
            >
              Get started
            </Link>
            <BrandMark className="size-5 text-brand" />
          </div>
        </div>
      </footer>
    </div>
  );
}
