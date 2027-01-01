"use client";

import { useClerk } from "@clerk/nextjs";
import { Button } from "../ui/button";

export function SignInDetails() {
  const clerk = useClerk();
  return <Button variant="secondary" onClick={() => clerk.openUserProfile()}>Change sign-in details</Button>;
}
