"use client";

import { UserButton, useUser } from "@clerk/nextjs";
import { Camera, UserRound } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api-client";
import { PhotoDialog } from "../account/change-photo";

/** Clerk's account menu, with the Footlander profile and the picture in it. */
export function MemberButton({ name, photoUrl }: { name: string; photoUrl: string | null }) {
  const { user } = useUser();
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const tried = useRef<string | null | undefined>(undefined);
  const theirs = user ? (user.hasImage ? user.imageUrl : null) : undefined;
  // The picture can also be changed in Clerk's own window, or come from Google. Keep our copy the same.
  useEffect(() => {
    if (theirs === undefined || theirs === photoUrl || tried.current === theirs) return;
    tried.current = theirs;
    api<{ changed: boolean }>("/api/v1/me/photo", { method: "PUT" }).then((r) => r.data.changed && router.refresh()).catch(() => undefined);
  }, [theirs, photoUrl, router]);
  return (
    <>
      <UserButton>
        <UserButton.MenuItems>
          <UserButton.Link label="Your profile" labelIcon={<UserRound size={16} />} href="/profile" />
          <UserButton.Action label="Change picture" labelIcon={<Camera size={16} />} onClick={() => setOpen(true)} />
          <UserButton.Action label="manageAccount" />
          <UserButton.Action label="signOut" />
        </UserButton.MenuItems>
      </UserButton>
      <PhotoDialog name={name} photoUrl={photoUrl} open={open} onOpenChange={setOpen} />
    </>
  );
}
