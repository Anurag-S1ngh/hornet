import Link from "next/link";

import { Backdrop } from "@/components/backdrop";
import { BrandLockup } from "@/components/brand";

export function AuthShell({
  title,
  description,
  children,
  footer,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
  footer: React.ReactNode;
}) {
  return (
    <div className="relative isolate min-h-svh bg-background lg:grid lg:grid-cols-[0.9fr_1.1fr]">
      <a href="#auth-content" className="skip-link">
        Skip to content
      </a>
      <aside className="relative isolate hidden overflow-hidden border-r border-border bg-[color-mix(in_srgb,var(--muted)_55%,var(--background))] p-10 lg:flex lg:flex-col xl:p-14">
        <Backdrop className="dark:opacity-60" />
        <Link href="/" aria-label="Hornet home" className="relative w-fit rounded-sm">
          <BrandLockup />
        </Link>
        <div className="relative my-auto max-w-lg">
          <div className="statement text-[2.25rem] leading-[1.04] tracking-[-0.05em] xl:text-[2.75rem]">
            <p className="inline text-foreground">
              Every change. <br className="hidden xl:inline" />
              Accounted for.
            </p>{" "}
            <p className="inline text-muted-foreground">
              Versioned datasets, reproducible runs, and case-level comparisons for teams building
              agents that need to keep getting better.
            </p>
          </div>
        </div>
      </aside>

      <div className="relative isolate flex min-h-svh flex-col">
        {/* Small screens hide the side panel; the backdrop glows softly behind the header. */}
        <Backdrop
          className="bottom-auto h-72 [mask-image:linear-gradient(to_bottom,black_30%,transparent)] lg:hidden"
          lines={false}
        />
        <header className="flex h-[4.75rem] items-center justify-between px-5 sm:px-8 lg:justify-end">
          <Link href="/" aria-label="Hornet home" className="rounded-sm lg:hidden">
            <BrandLockup wordmarkClassName="text-lg" />
          </Link>
        </header>
        <main
          id="auth-content"
          className="flex flex-1 items-center justify-center px-5 py-10 sm:px-8"
        >
          <div className="w-full max-w-md">
            <h1 className="display-tight font-display text-[2.25rem] sm:text-[2.75rem]">{title}</h1>
            <p className="mt-4 text-[0.9375rem] leading-6 text-muted-foreground">{description}</p>
            <div className="mt-8">{children}</div>
            <div className="mt-6 text-sm text-muted-foreground">{footer}</div>
          </div>
        </main>
      </div>
    </div>
  );
}
