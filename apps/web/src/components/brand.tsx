import { cn } from "@hornet/ui/lib/utils";

/**
 * The Hornet wordmark: the name set in the site typeface, with no symbol.
 */
export function BrandLockup({
  className,
  wordmarkClassName,
}: {
  className?: string;
  wordmarkClassName?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex font-wordmark text-[1.3rem] leading-none font-semibold tracking-[-0.035em]",
        className,
        wordmarkClassName,
      )}
    >
      {/* Extra space after the r so "rn" never closes up into an "m". */}
      Ho<span className="mr-[0.04em]">r</span>net
    </span>
  );
}
