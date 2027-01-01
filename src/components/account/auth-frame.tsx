import { CalendarRange, Eye, MessagesSquare, Shield } from "lucide-react";
import type { ReactNode } from "react";
import { Mark } from "../layout/logo";

const REASONS = [
  [Shield, "Follow your club", "Its history, titles, squad, table and next match."],
  [Eye, "Watch a match", "Get an email at kick-off and another with the final score."],
  [CalendarRange, "Pick a fantasy team", "Five leagues, free to play."],
  [MessagesSquare, "Call the score", "Predict, vote and talk with other fans."],
] as const;

/** Sign-in and sign-up share one page: what an account gives you, beside the form. */
export function AuthFrame({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="grid lg:min-h-[calc(100dvh-4rem)] lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="relative hidden overflow-hidden border-r border-line bg-pitch-ink lg:block">
        <svg viewBox="0 0 400 500" preserveAspectRatio="xMidYMid slice" aria-hidden className="absolute inset-0 size-full text-pitch/45">
          <path d="M0 250h400M200 180a70 70 0 1 1 0 140 70 70 0 0 1 0-140M90 0v84h220V0M90 500v-84h220v84" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <path d="M200 250 342 76" className="stroke-lime" strokeWidth="4" /><circle cx="346" cy="71" r="11" className="fill-lime" />
        </svg>
        <div className="relative flex h-full flex-col justify-end p-12">
          <Mark className="size-12" />
          <h1 className="mt-5 max-w-sm text-5xl font-semibold tracking-tight">{title}</h1>
          <ul className="mt-8 grid max-w-sm gap-5">
            {REASONS.map(([Icon, head, text]) => <li key={head} className="flex gap-4"><Icon className="mt-0.5 size-5 shrink-0 text-lime" aria-hidden /><span><span className="block font-semibold">{head}</span><span className="text-soft">{text}</span></span></li>)}
          </ul>
        </div>
      </div>
      <div className="grid place-items-center px-4 py-12"><h1 className="sr-only lg:hidden">{title}</h1>{children}</div>
    </div>
  );
}
