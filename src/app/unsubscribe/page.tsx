import type { Metadata } from "next";
import { UnsubscribeButton } from "@/components/account/unsubscribe-button";
import { PageHeader } from "@/components/ui/page";
import { EmptyState } from "@/components/ui/states";
import { plainParams, type SearchParams } from "@/lib/utils";
import { readUnsubscribeToken } from "@/server/mail/unsubscribe";

export const metadata: Metadata = { title: "Stop match emails", robots: { index: false }, referrer: "no-referrer" };

/** Opening the page changes nothing: mail scanners follow every link. The button does it. */
export default async function UnsubscribePage({ searchParams }: { searchParams: SearchParams }) {
  const { token } = await plainParams(searchParams);
  return (
    <div className="wrap">
      <PageHeader title="Stop match emails" />
      {token && readUnsubscribeToken(token) ? <UnsubscribeButton token={token} /> : <EmptyState title="This link is not valid">Copy the whole link from the email, or turn emails off in Settings.</EmptyState>}
    </div>
  );
}
