import { Button } from "@hornet/ui/components/button";
import {
  Braces,
  Check,
  ChevronRight,
  Database,
  GitCompareArrows,
  SlidersHorizontal,
} from "lucide-react";
import Link from "next/link";

import { Backdrop } from "@/components/backdrop";
import { BrandLockup } from "@/components/brand";
import { EvaluationPreview } from "@/components/evaluation-preview";
import { DatasetVersionsVisual, EvaluatorStackVisual } from "@/components/feature-visuals";
import { InView } from "@/components/in-view";
import { LoopWheel } from "@/components/loop-wheel";
import { ScrollFillText } from "@/components/scroll-fill-text";
import { ScrollRuler } from "@/components/scroll-ruler";
import { AppLink, SignedOutOnly } from "@/components/session-links";
import { SilkRibbon } from "@/components/silk-ribbon";

const features = [
  {
    icon: Database,
    number: "01",
    title: "Freeze the test, not the progress.",
    body: "Snapshot test cases into immutable dataset versions. Every result stays tied to the exact inputs that produced it, even as your suite evolves.",
    detail: "Versioned JSON datasets",
    layout: "lg:col-span-7",
    media: "min-h-[22rem] bg-[linear-gradient(160deg,#f4f2ff,#ebe8fb)]",
    glow: "-top-24 -right-16 bg-[radial-gradient(closest-side,rgb(254_135_231/0.38),transparent)]",
  },
  {
    icon: SlidersHorizontal,
    number: "02",
    title: "Score what actually matters.",
    body: "Combine exact match, keywords, JSON schema, custom HTTP, and LLM judges. Attach thresholds and multiple evaluators to every run.",
    detail: "Composable evaluators",
    layout: "lg:col-span-5 lg:mt-28",
    media: "min-h-[22rem] lg:min-h-[28rem] bg-[linear-gradient(160deg,#eef5fc,#e2ecf8)]",
    glow: "-bottom-28 -left-16 bg-[radial-gradient(closest-side,rgb(129_99_255/0.32),transparent)]",
  },
  {
    icon: GitCompareArrows,
    number: "03",
    title: "Catch regressions before your users do.",
    body: "Compare experiments or agent versions side by side. See pass-rate shifts, evaluator deltas, costs, duration, and the individual cases that changed.",
    detail: "Case-level comparisons",
    layout: "lg:col-span-10 lg:col-start-2",
    media: "py-12 sm:py-16 bg-[linear-gradient(160deg,#f8fafd,#edf1f8)]",
    glow: "-top-28 -left-20 bg-[radial-gradient(closest-side,rgb(253_151_22/0.26),transparent)]",
  },
] as const;

const steps = [
  {
    number: "01",
    title: "Pin",
    body: "Choose a dataset and agent version.",
    status: "locked",
    points: ["Immutable dataset versions", "The exact agent version on record"],
  },
  {
    number: "02",
    title: "Run",
    body: "Execute cases with controlled concurrency.",
    status: "running",
    points: ["Concurrency, timeouts and retries", "Every case traced to its inputs"],
  },
  {
    number: "03",
    title: "Score",
    body: "Apply the evaluators your product needs.",
    status: "scored",
    points: ["Exact match, keywords, JSON schema", "Custom HTTP and LLM judges"],
  },
  {
    number: "04",
    title: "Compare",
    body: "Ship the change with evidence, not vibes.",
    status: "shipped",
    points: ["Pass-rate shifts and evaluator deltas", "The cases that changed"],
  },
] as const;

/** The centred 1080px column, inset from its guide rails. */
const column = "mx-auto w-[min(1080px,calc(100%-2.5rem))] px-4 sm:px-8";

const chevron = <ChevronRight data-icon="inline-end" strokeWidth={2.25} className="size-3.5" />;

export default function Home() {
  return (
    <div className="light-scope relative isolate min-h-svh overflow-x-clip bg-white text-navy">
      <a href="#main-content" className="skip-link">
        Skip to content
      </a>

      {/* Full-height guide rails framing the 1080px column. They sit above most sections (z-55)
          but under the workflow cards (z-56) and the header (z-60), which draws its own copy. */}
      <div className="guide-rails z-[55]" aria-hidden="true" />

      {/* The ribbon enters at the top-right. On desktop it sweeps down behind the right third of
          the hero; on narrower screens it becomes a band across the top that fades out before
          the statement begins, so the text never sits on saturated colour. */}
      <SilkRibbon className="absolute top-0 right-0 -z-10 h-[21rem] w-full [mask-image:linear-gradient(to_bottom,black_30%,transparent_95%)] sm:h-[25rem] lg:h-[50rem] lg:w-[78%] lg:[mask-image:linear-gradient(to_right,transparent_0%,rgb(0_0_0/0.4)_34%,black_62%)]" />

      <header className="sticky top-0 z-[60] border-b border-mist/70 bg-transparent backdrop-blur-[6px]">
        <div className="guide-rails" aria-hidden="true" />
        <div className={`${column} flex h-16 items-center justify-between gap-3`}>
          <Link href="/" aria-label="Hornet home" className="shrink-0 rounded-sm">
            <BrandLockup wordmarkClassName="text-lg sm:text-[1.3rem]" />
          </Link>
          <nav className="flex items-center gap-1 sm:gap-2" aria-label="Main navigation">
            <Link
              href="#workflow"
              className="hidden rounded-sm px-3 py-2 text-[0.9375rem] font-medium text-navy transition-colors hover:text-violet sm:block"
            >
              How it works
            </Link>
            <SignedOutOnly>
              <Button variant="outline" nativeButton={false} render={<Link href="/login" />}>
                Log in
              </Button>
            </SignedOutOnly>
            <Button nativeButton={false} render={<AppLink href="/signup" />}>
              Start evaluating
              <ChevronRight
                data-icon="inline-end"
                strokeWidth={2.25}
                className="hidden size-3.5 min-[400px]:block"
              />
            </Button>
          </nav>
        </div>
      </header>

      <main id="main-content">
        {/* ── Hero ─────────────────────────────────────────────────────────────── */}
        <section className="relative">
          <div className={`${column} pt-[12.5rem] pb-14 sm:pt-[16rem] sm:pb-20 lg:pt-36 lg:pb-24`}>
            <div className="statement max-w-[50rem] text-[2rem] leading-[1.08] sm:text-[2.625rem] lg:text-5xl">
              <h1 className="inline text-navy">Know when your agent gets better.</h1>{" "}
              <p className="inline text-slate">
                Turn agent changes into evidence. Version your test cases, run structured evals, and
                catch regressions before they reach production.
              </p>
            </div>

            <div className="mt-10 flex flex-col gap-3 min-[420px]:flex-row">
              <Button size="lg" nativeButton={false} render={<AppLink href="/signup" />}>
                Build your first eval
                {chevron}
              </Button>
              <Button
                size="lg"
                variant="outline"
                nativeButton={false}
                render={<Link href="#workflow" />}
              >
                See the workflow
                {chevron}
              </Button>
            </div>

            <ul className="mt-8 flex flex-wrap gap-x-5 gap-y-2 text-[0.8125rem] text-slate-deep">
              {["Model agnostic", "Framework agnostic", "Reproducible by default"].map((item) => (
                <li key={item} className="flex items-center gap-1.5">
                  <Check className="size-3.5 text-violet" strokeWidth={2.5} aria-hidden="true" />
                  {item}
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* ── Features: a pinned manifesto, then the product in staggered cards ─── */}
        <section className="relative isolate" aria-labelledby="features-title">
          <div className="manifesto-track relative">
            <div className="sticky top-0 flex h-svh items-center overflow-hidden">
              <Backdrop />
              <div className={column}>
                <div className="mx-auto max-w-[52rem]">
                  <h2
                    id="features-title"
                    className="display-tight text-[2.5rem] text-navy sm:text-[3.5rem]"
                  >
                    Less guessing. More shipping.
                  </h2>
                  <ScrollFillText
                    className="mt-8 text-[1.5rem] leading-[1.6] tracking-[-0.035em] sm:text-[1.75rem] sm:leading-[1.75]"
                    text="Hornet connects datasets, evaluators, agents, and experiments in one reproducible model. No orphaned scores. No mystery runs. Just a clear history of what changed."
                  />
                </div>
              </div>
            </div>
          </div>

          <div className={`${column} pb-24 sm:pb-32`}>
            <div className="grid gap-x-8 gap-y-16 lg:grid-cols-12">
              {features.map((feature) => (
                <InView
                  as="article"
                  key={feature.number}
                  className={`reveal-blur group ${feature.layout}`}
                >
                  <div
                    className={`relative isolate flex items-center justify-center overflow-hidden rounded-lg px-5 py-10 transition-transform duration-700 ease-out group-hover:scale-[1.01] sm:px-8 ${feature.media}`}
                  >
                    <div
                      className={`pointer-events-none absolute -z-10 size-80 rounded-full blur-3xl ${feature.glow}`}
                      aria-hidden="true"
                    />
                    {feature.number === "01" ? <DatasetVersionsVisual /> : null}
                    {feature.number === "02" ? <EvaluatorStackVisual /> : null}
                    {feature.number === "03" ? (
                      <div className="w-full max-w-[36rem]">
                        <div className="mb-3 flex items-center gap-2 text-[0.75rem] font-medium text-slate-deep">
                          <span className="size-1.5 rounded-full bg-violet" aria-hidden="true" />
                          Comparison view / simplified
                        </div>
                        <EvaluationPreview />
                        <div className="mt-3 flex items-center justify-between px-1 font-mono text-[0.6875rem] text-slate-deep">
                          <span>EXPERIMENT 024</span>
                          <span>128 CASES · 3 EVALUATORS</span>
                        </div>
                      </div>
                    ) : null}
                  </div>

                  <div className="mt-6 flex items-start justify-between gap-6">
                    <div className="min-w-0">
                      <p className="flex items-center gap-2 text-[0.9375rem] text-slate-deep">
                        <feature.icon className="size-4" aria-hidden="true" />
                        {feature.detail}
                      </p>
                      <h3 className="mt-2 text-[1.5rem] leading-[1.2] font-normal tracking-[-0.04em] text-navy sm:text-[1.75rem]">
                        {feature.title}
                      </h3>
                      <p className="mt-3 max-w-xl text-[0.9375rem] leading-7 text-slate-deep">
                        {feature.body}
                      </p>
                    </div>
                    <span className="num shrink-0 text-[0.9375rem] text-slate">
                      {feature.number}
                    </span>
                  </div>

                  {feature.number === "03" ? (
                    <div className="mt-8 grid max-w-md grid-cols-3 gap-2">
                      {["Improved", "Regressed", "Unchanged"].map((label, index) => (
                        <div
                          key={label}
                          className="reveal-rise rounded-md bg-cloud p-3"
                          style={{ "--i": index } as React.CSSProperties}
                        >
                          <p
                            className={`text-xl font-light tracking-[-0.03em] tabular-nums ${index === 0 ? "text-[#0e7c4f]" : index === 1 ? "text-[#c4213f]" : "text-navy"}`}
                          >
                            {[18, 3, 107][index]}
                          </p>
                          <p className="mt-1 text-[0.75rem] text-slate-deep">{label}</p>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </InView>
              ))}
            </div>
          </div>
        </section>

        {/* ── Workflow: the loop as a turning wheel ─────────────────────────────── */}
        <section
          id="workflow"
          className="relative z-[56] scroll-mt-16 overflow-x-clip pb-40 sm:pb-56"
        >
          <LoopWheel
            steps={steps}
            header={
              <div className="mx-auto max-w-2xl text-center">
                <h2 className="display-tight text-[2.5rem] text-navy sm:text-[3.5rem]">
                  One loop. Every change.
                </h2>
                <p className="mx-auto mt-4 max-w-md text-[1rem] leading-7 text-slate-deep">
                  A lightweight workflow for teams that need to move quickly without quietly making
                  their agent worse.
                </p>
              </div>
            }
          />
        </section>

        {/* ── Closing call to action ────────────────────────────────────────────── */}
        {/* Type does the work here: one oversized statement on open white, a single violet full
            stop, then a hairline rule with a short line of copy and the call to action. */}
        <InView as="section" className="relative pt-28 pb-20 sm:pt-40 sm:pb-28">
          <div className={`${column} reveal-blur`}>
            <h2 className="display-tight max-w-[16ch] text-[3rem] leading-[0.95] text-navy sm:text-[5rem] lg:text-[7rem]">
              Your next agent change deserves evidence<span className="text-violet">.</span>
            </h2>
            <div className="mt-14 flex flex-col gap-6 border-t border-mist pt-8 sm:mt-20 sm:flex-row sm:items-center sm:justify-between">
              <p className="max-w-sm text-[1rem] leading-7 text-slate-deep">
                Pin a dataset, run the eval, and ship with the receipts to prove it.
              </p>
              <Button
                size="lg"
                nativeButton={false}
                className="self-start sm:self-auto"
                render={<AppLink href="/signup" />}
              >
                Start evaluating
                {chevron}
              </Button>
            </div>
          </div>
        </InView>
      </main>

      <footer className="relative isolate overflow-hidden border-t border-mist">
        <div className={`${column} pt-14`}>
          <div className="flex flex-col gap-10 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <BrandLockup />
              <p className="mt-3 text-[1rem] text-slate-deep">Better evals. Stronger agents.</p>
            </div>
            <nav aria-label="Footer" className="flex items-center gap-1 text-[1rem] text-navy">
              <SignedOutOnly>
                <Link
                  href="/login"
                  className="inline-flex min-h-11 items-center rounded-sm px-3 transition-colors hover:bg-navy/[0.05]"
                >
                  Log in
                </Link>
                <span className="text-slate" aria-hidden="true">
                  ·
                </span>
              </SignedOutOnly>
              <AppLink
                href="/signup"
                className="inline-flex min-h-11 items-center rounded-sm px-3 transition-colors hover:bg-navy/[0.05]"
              >
                Get started
              </AppLink>
            </nav>
          </div>
          <div className="mt-12 flex items-center justify-between gap-4 border-t border-mist py-6 text-[0.875rem] text-slate-deep">
            <span className="flex items-center gap-2">
              <Braces className="size-4" aria-hidden="true" />
              Built for builders
            </span>
          </div>
        </div>
        {/* Oversized, fading wordmark that the page settles on. Decorative. */}
        <p
          aria-hidden="true"
          className="pointer-events-none -mb-[0.24em] text-center font-wordmark text-[clamp(6rem,24vw,22rem)] leading-[0.9] font-semibold tracking-[-0.045em] text-transparent select-none [background-clip:text] bg-[linear-gradient(to_bottom,rgb(6_27_49/0.08),rgb(6_27_49/0))]"
        >
          Ho<span className="mr-[0.05em]">r</span>net
        </p>
      </footer>
      <ScrollRuler />
    </div>
  );
}
