import type { Metadata } from "next";
import Link from "next/link";
import { UserPage } from "@/components/community/user-page";
import { SignInPrompt } from "@/components/sign-in-prompt";
import { buttonVariants } from "@/components/ui/button";
import { getViewer } from "@/server/auth/viewer";

export const metadata: Metadata = { title: "Profile", robots: { index: false } };

export default async function ProfilePage() {
  const viewer = await getViewer();
  if (!viewer) return <SignInPrompt title="Profile" text="Your posts, followers and fantasy teams in one place." next="/profile" />;
  return <UserPage user={viewer} viewer={viewer} actions={<><Link href="/settings" className={buttonVariants({ variant: "secondary" })}>Edit profile</Link>{viewer.role !== "USER" ? <Link href="/admin/moderation" className={buttonVariants({ variant: "secondary" })}>Moderation</Link> : null}</>} />;
}
