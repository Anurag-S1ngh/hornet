import Link from "next/link";

import { BrandLockup, BrandMark } from "@/components/brand";
import { ModeToggle } from "@/components/mode-toggle";

export function AuthShell({
  eyebrow,
  title,
  description,
  children,
  footer,
}: {
  eyebrow: string;
  title: string;
  description: string;
  children: React.ReactNode;
  footer: React.ReactNode;
}) {
  return (
    <div className="min-h-svh bg-background lg:grid lg:grid-cols-[0.9fr_1.1fr]">
      <a href="#auth-content" className="skip-link">
        Skip to content
      </a>
      <aside className="relative hidden overflow-hidden bg-ink p-10 text-paper lg:flex lg:flex-col lg:justify-between xl:p-14">
        <div
          className="dot-grid pointer-events-none absolute inset-0 text-paper opacity-[0.035]"
          aria-hidden="true"
        />
        <Link href="/" aria-label="Hornet home" className="relative w-fit rounded-md">
          <BrandLockup />
        </Link>
        <div className="relative max-w-lg">
          <p className="label-caps text-brand">Evidence over intuition</p>
          <p className="mt-6 text-5xl font-semibold uppercase leading-[0.92] tracking-[-0.055em] xl:text-6xl">
            Every change.
            <br />
            Accounted for.
          </p>
          <p className="mt-6 max-w-md text-sm leading-7 text-paper/50">
            Versioned datasets, reproducible runs, and case-level comparisons for teams building
            agents that need to keep getting better.
          </p>
        </div>
        <div className="relative flex items-center gap-3 font-mono text-[0.65rem] tracking-[0.12em] text-paper/35 uppercase">
          <BrandMark className="size-4 text-brand" />
          Measure · Compare · Ship
        </div>
      </aside>

      <div className="flex min-h-svh flex-col">
        <header className="flex h-[4.75rem] items-center justify-between px-5 sm:px-8 lg:justify-end">
          <Link href="/" aria-label="Hornet home" className="rounded-md lg:hidden">
            <BrandLockup markClassName="size-5" wordmarkClassName="text-lg" />
          </Link>
          <ModeToggle />
        </header>
        <main
          id="auth-content"
          className="flex flex-1 items-center justify-center px-5 py-10 sm:px-8"
        >
          <div className="w-full max-w-md">
            <p className="label-caps text-brand-deep dark:text-brand">{eyebrow}</p>
            <h1 className="mt-4 font-display text-4xl font-semibold leading-[1.02] tracking-[-0.05em] sm:text-5xl">
              {title}
            </h1>
            <p className="mt-4 text-sm leading-6 text-muted-foreground">{description}</p>
            <div className="mt-9 rounded-lg border border-foreground/8 bg-card p-5 shadow-xs sm:p-6">
              {children}
            </div>
            <div className="mt-6 text-sm text-muted-foreground">{footer}</div>
          </div>
        </main>
      </div>
    </div>
  );
}
