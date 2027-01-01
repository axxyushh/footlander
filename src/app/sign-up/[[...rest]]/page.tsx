import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthFrame } from "@/components/account/auth-frame";
import { authMode } from "@/lib/env";
import { getViewer } from "@/server/auth/viewer";

export const metadata: Metadata = { title: "Create an account", robots: { index: false } };

export default async function SignUpPage() {
  if (authMode() !== "clerk") redirect("/sign-in");
  if (await getViewer()) redirect("/");
  const { SignUp } = await import("@clerk/nextjs");
  return <AuthFrame title="Join the squad."><SignUp routing="path" path="/sign-up" signInUrl="/sign-in" fallbackRedirectUrl="/" /></AuthFrame>;
}
