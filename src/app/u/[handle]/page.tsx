import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { UserPage } from "@/components/community/user-page";
import { getViewer } from "@/server/auth/viewer";
import { db } from "@/server/db";

type Props = { params: Promise<{ handle: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: `@${(await params).handle}`, robots: { index: false } };
}

export default async function PublicProfile({ params }: Props) {
  const [user, viewer] = await Promise.all([db.user.findUnique({ where: { handle: (await params).handle } }), getViewer()]);
  if (!user) notFound();
  // Someone who has blocked the viewer looks like they do not exist.
  if (viewer && (await db.block.count({ where: { blockerId: user.id, blockedId: viewer.id } }))) notFound();
  return <UserPage user={user} viewer={viewer} />;
}
