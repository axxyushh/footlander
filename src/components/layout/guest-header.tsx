import Link from "next/link";
import { buttonVariants } from "../ui/button";
import { Logo } from "./logo";

export function GuestHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-canvas">
      <div className="wrap flex min-h-16 items-center gap-2 py-2">
        <div className="mr-auto"><Logo /></div>
        <Link href="/sign-in" className={buttonVariants({ variant: "ghost" })}>Sign in</Link>
        <Link href="/sign-up" className={buttonVariants({ className: "max-[22rem]:hidden" })}>Create account</Link>
      </div>
    </header>
  );
}
