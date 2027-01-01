import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthFrame } from "@/components/account/auth-frame";
import { DevSignIn } from "@/components/account/dev-sign-in";
import { PageHeader } from "@/components/ui/page";
import { Notice } from "@/components/ui/states";
import { authMode } from "@/lib/env";
import { plainParams, type SearchParams } from "@/lib/utils";
import { getViewer } from "@/server/auth/viewer";

export const metadata: Metadata = { title: "Sign in", robots: { index: false } };

/** Only paths on this site. "//evil.example" and "https:" would send people elsewhere. */
const safeNext = (v: string | undefined) => (v && /^\/(?![/\\])/.test(v) ? v : "/");

export default async function SignInPage({ searchParams }: { searchParams: SearchParams }) {
  const next = safeNext((await plainParams(searchParams)).next);
  if (await getViewer()) redirect(next);
  const mode = authMode();
  if (mode === "clerk") {
    const { SignIn } = await import("@clerk/nextjs");
    return <AuthFrame title="Back in the game."><SignIn routing="path" path="/sign-in" signUpUrl="/sign-up" fallbackRedirectUrl={next} signUpFallbackRedirectUrl={next} /></AuthFrame>;
  }
  return (
    <div className="wrap">
      <PageHeader title="Sign in">Footlander opens with an account: clubs, players, matches, fantasy and community.</PageHeader>
      {mode === "dev" ? (
        <>
          <Notice title="Development sign-in">Clerk is not configured, so any name works and there is no password. This form does not exist in production.</Notice>
          <DevSignIn next={next} />
        </>
      ) : <Notice title="Sign-in is not set up">This deployment has no Clerk keys. Everything that does not need an account still works.</Notice>}
    </div>
  );
}
