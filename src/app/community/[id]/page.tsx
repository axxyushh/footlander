import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Comments } from "@/components/community/comments";
import { Post } from "@/components/community/post";
import { getViewer } from "@/server/auth/viewer";
import { feed, listComments } from "@/server/community/service";

export const metadata: Metadata = { title: "Post", robots: { index: false } };

export default async function PostPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const viewer = await getViewer();
  const [post] = (await feed(viewer, { postId: id })).posts;
  if (!post) notFound();
  const comments = await listComments(viewer, id);
  return (
    <div className="wrap">
      <div className="mx-auto max-w-3xl pt-8">
        <Link href="/community" className="link text-soft">Back to community</Link>
        <Post post={post} signedIn={Boolean(viewer)} full />
        <Comments postId={id} comments={comments} signedIn={Boolean(viewer)} />
      </div>
    </div>
  );
}
