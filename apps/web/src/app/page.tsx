import { Button } from "@hornet/ui/components/button";
import Link from "next/link";

import { EvalSystem } from "@/components/eval-system";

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
      <section className="border-b border-foreground/10">
        <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-7">
          <Link href="/" className="font-display text-xl tracking-tight">
            Hornet<span className="text-signal">.</span>
          </Link>
          <nav className="flex items-center gap-2">
            <Button
              variant="ghost"
              nativeButton={false}
              className="label-caps h-9 rounded-full px-4 text-muted-foreground"
              render={<Link href="/login" />}
            >
              Log in
            </Button>
            <Button
              nativeButton={false}
              className="label-caps h-9 rounded-full px-4"
              render={<Link href="/signup" />}
            >
              Get started
            </Button>
          </nav>
        </header>

        <div className="mx-auto grid w-full max-w-6xl items-center gap-12 px-6 pt-10 pb-20 lg:grid-cols-[1.05fr_1fr] lg:gap-16 lg:pt-16 lg:pb-24">
          <div>
            <p className="label-caps text-dot-blue">Agent evaluation platform</p>
            <h1 className="mt-6 font-display text-5xl leading-[0.92] tracking-tight text-balance sm:text-6xl lg:text-7xl">
              Know whether your agent actually got better.
            </h1>
            <p className="mt-7 max-w-lg text-base leading-relaxed text-muted-foreground">
              Versioned datasets, configurable evaluators, and reproducible experiments for any
              agent — across models, frameworks, and providers.
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-3">
              <Button
                size="lg"
                nativeButton={false}
                className="h-11 rounded-full px-6 text-sm"
                render={<Link href="/signup" />}
              >
                Start evaluating
              </Button>
              <Button
                size="lg"
                variant="outline"
                nativeButton={false}
                className="h-11 rounded-full px-6 text-sm"
                render={<Link href="/login" />}
              >
                Sign in
              </Button>
            </div>
          </div>

          <EvalSystem />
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
