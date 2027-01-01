"use client";

import { useAuth } from "@clerk/nextjs";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** The page frame differs with and without an account, and a client-side move keeps the old one. */
export function SessionWatch({ member }: { member: boolean }) {
  const { isLoaded, isSignedIn } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (isLoaded && Boolean(isSignedIn) !== member) router.refresh();
  }, [isLoaded, isSignedIn, member, router]);
  return null;
}
