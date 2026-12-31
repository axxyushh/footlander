import Link from "next/link";
import { buttonVariants } from "./ui/button";
import { PageHeader } from "./ui/page";

export function SignInPrompt({ title, text, next }: { title: string; text: string; next: string }) {
  return (
    <div className="wrap">
      <PageHeader title={title}>{text}</PageHeader>
      <Link href={`/sign-in?next=${encodeURIComponent(next)}`} className={buttonVariants()}>Sign in</Link>
    </div>
  );
}
