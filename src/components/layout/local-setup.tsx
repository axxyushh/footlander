"use client";

import { Check, CircleDashed, LoaderCircle } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import type { SetupStatus } from "@/server/local-setup";

const number = new Intl.NumberFormat("en-GB");

/** Shown in place of the site during local development while the database has no football in it. */
export function LocalSetup({ initial }: { initial: SetupStatus }) {
  const [status, setStatus] = useState(initial);
  const [problem, setProblem] = useState("");

  const call = useCallback(async (method: "GET" | "POST") => {
    try {
      const response = await fetch("/api/v1/dev-setup", { method, cache: "no-store" });
      const body = (await response.json()) as { data?: SetupStatus; error?: { message: string } };
      if (body.data) setStatus(body.data);
      setProblem(body.error?.message ?? "");
    } catch {
      setProblem("The development server stopped. Start it again with npm run dev, then reload this page.");
    }
  }, []);

  useEffect(() => {
    const timer = setInterval(() => void call("GET"), 3_000);
    return () => clearInterval(timer);
  }, [call]);

  useEffect(() => {
    if (!status.needed) window.location.reload();
  }, [status.needed]);

  const running = status.state === "running";
  const { players, matches, goals } = status.counts;
  return (
    <main className="wrap flex min-h-dvh max-w-2xl flex-col justify-center py-16">
      <h1 className="text-4xl font-semibold tracking-tight">{running ? (status.update ? "Updating" : "Loading football") : "One step before kick-off"}</h1>
      {status.database === "unreachable" ? (
        <p className="mt-4 text-soft">Footlander cannot reach its database. Check DATABASE_URL in the .env file. This page carries on by itself once it connects.</p>
      ) : (
        <>
          <p className="mt-4 text-soft">
            {status.update
              ? "This version of Footlander needs a small database update. Nothing you have is changed or removed."
              : running
              ? "Keep the terminal open. This page opens the site when it finishes."
              : players > 0
                ? "An earlier import did not finish. Continuing is safe and keeps what is already loaded."
                : "Your database is connected but empty. This loads real matches, players and goals from open datasets. You only do it once."}
          </p>
          <ol className="mt-8 grid gap-3">
            {status.steps.map((label, i) => {
              const Icon = status.state !== "idle" && i < status.step ? Check : running && i === status.step ? LoaderCircle : CircleDashed;
              return (
                <li key={label} className="flex items-center gap-3">
                  <Icon aria-hidden className={`size-5 shrink-0 ${Icon === LoaderCircle ? "animate-spin text-lime motion-reduce:animate-none" : Icon === Check ? "text-lime" : "text-muted"}`} />
                  <span className={running && i === status.step ? "font-semibold" : "text-soft"}>{label}</span>
                </li>
              );
            })}
          </ol>
          {running ? (
            <p className="mt-8 tabular-nums text-soft" aria-live="off">
              {number.format(players)} players, {number.format(matches)} matches, {number.format(goals)} goals. {Math.floor(status.seconds / 60)} min {status.seconds % 60} s so far.
            </p>
          ) : (
            <Button className="mt-8 self-start" onClick={() => void call("POST")}>{status.update ? "Update now" : status.state === "failed" || players > 0 ? "Continue loading" : "Load football data"}</Button>
          )}
          {status.error ? (
            <div className="mt-8" role="alert">
              <p className="font-semibold">That step did not finish. Nothing was lost.</p>
              <pre className="mt-2 max-h-60 overflow-auto whitespace-pre-wrap rounded-control border border-line p-4 text-sm text-soft">{status.error}</pre>
            </div>
          ) : null}
        </>
      )}
      {problem ? <p role="alert" className="mt-6">{problem}</p> : null}
    </main>
  );
}
