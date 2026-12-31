import type { Metadata } from "next";
import { DeleteAccount, NotificationSettings, ProfileForm, SignOutDev } from "@/components/account/settings-forms";
import { SignInPrompt } from "@/components/sign-in-prompt";
import { PageHeader, Section } from "@/components/ui/page";
import { authMode } from "@/lib/env";
import { getViewer } from "@/server/auth/viewer";
import { db } from "@/server/db";

export const metadata: Metadata = { title: "Settings", robots: { index: false } };

const TYPES = [
  ["KICKOFF", "Kick-offs", "Shortly before and at the start of matches you watch"], ["GOAL", "Goals", "In matches, or by players, that you watch"], ["RED_CARD", "Red cards", "In matches you watch"], ["FULL_TIME", "Full-time results", "Final scores of matches you watch"],
  ["MILESTONE", "Player milestones", "Every fiftieth goal by players you watch"], ["TRANSFER", "Club changes", "When a player you watch turns up at a new club"], ["SOCIAL", "Replies", "When someone replies to your post"],
] as const;

export default async function SettingsPage() {
  const viewer = await getViewer();
  if (!viewer) return <SignInPrompt title="Settings" text="Sign in to change your profile and notifications." next="/settings" />;
  const prefs = new Map((await db.notificationPreference.findMany({ where: { userId: viewer.id } })).map((p) => [p.type as string, p.inApp]));
  return (
    <div className="wrap">
      <PageHeader title="Settings" aside={authMode() === "dev" ? <SignOutDev /> : null} />
      <Section title="Profile"><ProfileForm initial={{ displayName: viewer.displayName, handle: viewer.handle, bio: viewer.bio ?? "" }} /></Section>
      <Section title="Notifications"><p className="mb-4 max-w-prose text-soft">These appear under the bell. Email and phone notifications are not available yet.</p><NotificationSettings rows={TYPES.map(([type, label, help]) => ({ type, label, help, inApp: prefs.get(type) ?? true }))} /></Section>
      <Section title="Delete account"><p className="mb-4 max-w-prose text-soft">Removes everything you have made on Footlander.</p><DeleteAccount /></Section>
    </div>
  );
}
