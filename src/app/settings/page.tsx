import type { Metadata } from "next";
import { ChangePhoto } from "@/components/account/change-photo";
import { ClubManager } from "@/components/account/club-manager";
import { SignInDetails } from "@/components/account/sign-in-details";
import { DeleteAccount, NotificationSettings, ProfileForm, SignOutDev } from "@/components/account/settings-forms";
import { SignInPrompt } from "@/components/sign-in-prompt";
import { PageHeader, Section } from "@/components/ui/page";
import { authMode } from "@/lib/env";
import { getViewer } from "@/server/auth/viewer";
import { db } from "@/server/db";
import { myClubs } from "@/server/queries/my-clubs";
import { mailConfigured } from "@/server/mail/outbox";

export const metadata: Metadata = { title: "Settings", robots: { index: false } };

const TYPES = [
  ["KICKOFF", "Kick-offs", "Shortly before and at the start of matches you watch"], ["GOAL", "Goals", "In matches, or by players, that you watch"], ["RED_CARD", "Red cards", "In matches you watch"], ["FULL_TIME", "Full-time results", "Final scores of matches you watch"],
  ["MILESTONE", "Player milestones", "Every fiftieth goal by players you watch"], ["TRANSFER", "Club changes", "When a player you watch turns up at a new club"], ["SOCIAL", "Replies", "When someone replies to your post"],
] as const;

export default async function SettingsPage() {
  const viewer = await getViewer();
  if (!viewer) return <SignInPrompt title="Settings" text="Sign in to change your profile and notifications." next="/settings" />;
  const prefs = new Map((await db.notificationPreference.findMany({ where: { userId: viewer.id } })).map((p) => [p.type as string, p]));
  const mailReady = mailConfigured();
  const clubs = await myClubs(viewer);
  return (
    <div className="wrap">
      <PageHeader title="Settings" aside={authMode() === "dev" ? <SignOutDev /> : null} />
      <Section title="Profile">{authMode() === "clerk" ? <div className="mb-6 flex items-center gap-5"><ChangePhoto name={viewer.displayName} photoUrl={viewer.photoUrl} size={88} /><p className="text-soft">Your picture. Select it to change or remove it.</p></div> : null}<ProfileForm initial={{ displayName: viewer.displayName, handle: viewer.handle, bio: viewer.bio ?? "" }} /></Section>
      <Section title="Your clubs" id="clubs"><p className="mb-5 max-w-prose text-soft">Your favourite club is shown on your profile, and the others you follow sit below it. Anyone signed in can see them.</p><ClubManager clubs={clubs} /></Section>
      {authMode() === "clerk" ? <Section title="Email and password"><p className="mb-4 max-w-prose text-soft">These belong to your sign-in, and open in their own window.</p><SignInDetails /></Section> : null}
      <Section title="Notifications"><p className="mb-4 max-w-prose text-soft">These cover everything on your watchlist and appear under the bell. Kick-offs and results can also come by email. {mailReady ? "" : "This site has no mail server yet, so emails will start once one is added."}</p><NotificationSettings rows={TYPES.map(([type, label, help]) => ({ type, label, help, inApp: prefs.get(type)?.inApp ?? true, email: type === "KICKOFF" || type === "FULL_TIME" ? (prefs.get(type)?.email ?? false) : null }))} /></Section>
      <Section title="Delete account"><p className="mb-4 max-w-prose text-soft">Removes everything you have made on Footlander.</p><DeleteAccount /></Section>
    </div>
  );
}
