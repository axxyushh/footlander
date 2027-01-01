"use client";

import { X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { api, errorText } from "@/lib/api-client";
import type { MyClub } from "@/server/queries/my-clubs";
import { SearchBox } from "../layout/global-search";
import { FavouriteButton } from "../teams/favourite-button";
import { FollowedClubs } from "../teams/followed-clubs";
import { Button } from "../ui/button";
import { useToast } from "../ui/toast";

/** Add and remove followed clubs, and star the favourite. Changes save straight away. */
export function ClubManager({ clubs }: { clubs: MyClub[] }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const follow = (id: number, name: string, following: boolean) =>
    start(async () => {
      try {
        await api("/api/v1/follows", { method: "PUT", body: { targetType: "TEAM", targetId: String(id), following } });
        toast(following ? `You now follow ${name}.` : `You no longer follow ${name}.`);
        router.refresh();
      } catch (err) {
        toast(errorText(err), "bad");
      }
    });
  return (
    <div aria-busy={pending}>
      <SearchBox kind="club" label="Add a club to follow" className="mb-5 max-w-md" onPick={(s) => (clubs.some((c) => c.id === s.id) ? toast(`You already follow ${s.name}.`) : follow(s.id, s.name, true))} />
      {clubs.length ? (
        <FollowedClubs clubs={clubs} actions={(c) => (
          <>
            {c.kind === "CLUB" ? <FavouriteButton compact clubId={c.id} name={c.name} initial={c.favourite} /> : null}
            <Button variant="ghost" size="icon" aria-label={`Stop following ${c.name}`} disabled={pending} onClick={() => follow(c.id, c.name, false)}><X aria-hidden /></Button>
          </>
        )} />
      ) : <p className="text-soft">You follow no clubs yet. Search for one to add it, then star your favourite.</p>}
    </div>
  );
}
