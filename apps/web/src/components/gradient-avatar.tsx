/**
 * A person's avatar: the same soft periwinkle gradient for everyone (blue, violet and sky
 * blended as blobs over a linear base). Decorative: the name is always shown next to it, so it
 * is hidden from screen readers.
 */
export const AVATAR_GRADIENT = [
  "radial-gradient(circle at 30% 20%, hsl(232 82% 68%) 0%, transparent 55%)",
  "radial-gradient(circle at 18% 62%, hsl(258 78% 72%) 0%, transparent 60%)",
  "radial-gradient(circle at 78% 82%, hsl(212 85% 74%) 0%, transparent 62%)",
  "linear-gradient(160deg, hsl(236 80% 68%), hsl(214 82% 74%))",
].join(", ");

export function GradientAvatar({ className = "" }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`block shrink-0 rounded-full ring-1 ring-white/10 ring-inset ${className}`}
      style={{ backgroundImage: AVATAR_GRADIENT }}
    />
  );
}
