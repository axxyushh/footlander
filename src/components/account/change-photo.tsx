"use client";

import { useUser } from "@clerk/nextjs";
import { isClerkAPIResponseError } from "@clerk/nextjs/errors";
import { Camera } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { api } from "@/lib/api-client";
import { Button } from "../ui/button";
import { Dialog, DialogContent } from "../ui/dialog";
import { useToast } from "../ui/toast";
import { UserPhoto } from "./user-photo";

const TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const MAX_MB = 10;

/** Choose or remove the profile picture. Clerk keeps it, and Footlander then copies its address. */
export function PhotoDialog({ name, photoUrl, open, onOpenChange }: { name: string; photoUrl: string | null; open: boolean; onOpenChange: (open: boolean) => void }) {
  const { user } = useUser();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const toast = useToast();
  const current = user?.hasImage ? user.imageUrl : user ? null : photoUrl;
  const save = async (file: File | null) => {
    setError(null);
    if (file && !TYPES.includes(file.type)) return setError("Choose a JPG, PNG, WebP or GIF picture.");
    if (file && file.size > MAX_MB * 1024 * 1024) return setError(`That picture is over ${MAX_MB} MB. Choose a smaller one.`);
    setBusy(true);
    try {
      await user!.setProfileImage({ file });
      await user!.reload();
      await api("/api/v1/me/photo", { method: "PUT" });
      toast(file ? "Your new picture is in place." : "Picture removed.");
      onOpenChange(false);
      router.refresh();
    } catch (err) {
      setError(isClerkAPIResponseError(err) ? (err.errors[0]?.longMessage ?? err.errors[0]?.message ?? "That picture could not be saved.") : "That picture could not be saved. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={(o) => { setError(null); onOpenChange(o); }}>
      <DialogContent title="Profile picture" description={`JPG, PNG, WebP or GIF, up to ${MAX_MB} MB. Other members can see it.`}>
        <div className="flex flex-wrap items-center gap-6">
          <UserPhoto name={name} photoUrl={current} size={112} />
          <div className="grid flex-1 gap-2">
            <input ref={input} type="file" accept={TYPES.join(",")} aria-label="Picture file" className="sr-only" tabIndex={-1} onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) void save(file); }} />
            <Button disabled={busy || !user} onClick={() => input.current?.click()}>{busy ? "Saving…" : "Choose a picture"}</Button>
            {current ? <Button variant="secondary" disabled={busy} onClick={() => void save(null)}>Remove picture</Button> : null}
          </div>
        </div>
        {error ? <p role="alert" className="mt-4 text-red">{error}</p> : null}
      </DialogContent>
    </Dialog>
  );
}

/** The picture itself, as the button that changes it. */
export function ChangePhoto({ name, photoUrl, size }: { name: string; photoUrl: string | null; size: number }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" aria-label="Change profile picture" onClick={() => setOpen(true)} className="group relative shrink-0 rounded-full">
        <UserPhoto name={name} photoUrl={photoUrl} size={size} className="bg-pitch group-hover:opacity-75" />
        <span aria-hidden className="absolute -bottom-0.5 -right-0.5 grid size-8 place-items-center rounded-full border-2 border-canvas bg-raised text-text group-hover:bg-lime group-hover:text-lime-ink"><Camera className="size-4" /></span>
      </button>
      <PhotoDialog name={name} photoUrl={photoUrl} open={open} onOpenChange={setOpen} />
    </>
  );
}
