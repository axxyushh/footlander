import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

export const metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <div className="wrap py-20">
      <h1 className="text-4xl font-semibold">That page is out of play</h1>
      <p className="mt-3 max-w-prose text-soft">The address may be mistyped, or the record was merged into another one. Search above, or start from the players list.</p>
      <Link href="/players" className={buttonVariants({ className: "mt-6" })}>Browse players</Link>
    </div>
  );
}
