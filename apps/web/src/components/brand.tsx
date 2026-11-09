import { cn } from "@hornet/ui/lib/utils";

type BrandMarkProps = {
  className?: string;
};

/**
 * Hexagonal monogram — a hornet nest silhouette with an H knocked out of it.
 * Knocked-out areas stay transparent so the mark works on paper and ink.
 */
export function BrandMark({ className }: BrandMarkProps) {
  return (
    <svg
      viewBox="0 0 192 192"
      aria-hidden="true"
      focusable="false"
      className={cn("size-7", className)}
    >
      <path
        fill="currentColor"
        fillRule="evenodd"
        d="M96 0 186 51.5v89L96 192 6 140.5v-89L96 0ZM60 52v88h18v-35h36v35h18V52H114v35H78V52H60Z"
        clipRule="evenodd"
      />
    </svg>
  );
}

type BrandLockupProps = {
  className?: string;
  markClassName?: string;
  wordmarkClassName?: string;
};

export function BrandLockup({ className, markClassName, wordmarkClassName }: BrandLockupProps) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <BrandMark className={cn("size-6 text-brand", markClassName)} />
      <span
        className={cn(
          "font-sans text-[1.3rem] leading-none font-semibold tracking-[-0.045em]",
          wordmarkClassName,
        )}
      >
        Hornet<span className="text-brand">.</span>
      </span>
    </span>
  );
}
