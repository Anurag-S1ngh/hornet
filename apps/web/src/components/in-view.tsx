"use client";

import { useEffect, useRef, useState } from "react";

type Tag = "div" | "article" | "ol" | "li" | "section";

/**
 * Sets data-inview on its element: absent during SSR (so content is visible without JS),
 * "false" once hydrated and off-screen, "true" the first time it scrolls into view.
 * CSS in index.css (.reveal-*) keys animations off that attribute.
 */
export function InView({
  as: Component = "div",
  className,
  children,
  ...rest
}: {
  as?: Tag;
  className?: string;
  children: React.ReactNode;
} & Omit<React.HTMLAttributes<HTMLElement>, "className" | "children">) {
  const ref = useRef<HTMLElement>(null);
  const [state, setState] = useState<"false" | "true" | undefined>(undefined);

  useEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    setState("false");
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setState("true");
          observer.disconnect();
        }
      },
      { rootMargin: "0px 0px -12% 0px", threshold: 0.15 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <Component
      // oxlint-disable-next-line typescript/no-explicit-any -- polymorphic ref across a few tags
      ref={ref as React.Ref<any>}
      data-inview={state}
      className={className}
      {...rest}
    >
      {children}
    </Component>
  );
}
