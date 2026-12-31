"use client";

import { useState, useTransition } from "react";
import { api, errorText } from "@/lib/api-client";
import { Button } from "../ui/button";
import { Field, Input } from "../ui/field";

export function DevSignIn({ next }: { next: string }) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form className="mt-6 max-w-sm" onSubmit={(e) => {
      e.preventDefault();
      start(async () => {
        try {
          await api("/api/v1/dev-session", { body: { name } });
          location.href = next;
        } catch (err) {
          setError(errorText(err));
        }
      });
    }}>
      <Field label="Name"><Input required minLength={2} maxLength={30} value={name} onChange={(e) => setName(e.target.value)} autoComplete="nickname" /></Field>
      {error ? <p role="alert" className="mt-2 text-red">{error}</p> : null}
      <Button type="submit" className="mt-4" disabled={pending}>Sign in</Button>
    </form>
  );
}
