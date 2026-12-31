import Link from "next/link";

/** The mark: a ball leaving the centre spot, past the edge of the circle. "Beyond the game." */
export function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <path d="M24.6 7.4A12 12 0 1 0 28 16" fill="none" stroke="var(--color-pitch)" strokeWidth="3" />
      <path d="M16 3v26" stroke="var(--color-pitch)" strokeWidth="1.5" />
      <path d="m16 16 9-9" stroke="var(--color-lime)" strokeWidth="2.5" />
      <circle cx="26.5" cy="5.5" r="4" fill="var(--color-lime)" />
    </svg>
  );
}

export function Logo() {
  return (
    <Link href="/" className="flex min-h-11 items-center gap-2.5 font-display text-xl font-semibold tracking-tight" aria-label="Footlander home">
      <Mark className="size-7" />
      Footlander
    </Link>
  );
}
