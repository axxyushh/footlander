"use client";

import { X } from "lucide-react";
import { Dialog as Radix } from "radix-ui";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export const Dialog = Radix.Root;
export const DialogTrigger = Radix.Trigger;
export const DialogClose = Radix.Close;

export function DialogContent({ title, description, children, side, className }: { title: string; description?: string; children: ReactNode; side?: "left"; className?: string }) {
  return (
    <Radix.Portal>
      <Radix.Overlay className="fixed inset-0 z-50 bg-black/70" />
      <Radix.Content
        {...(description ? {} : { "aria-describedby": undefined })}
        className={cn(
          "fixed z-50 flex flex-col border-line bg-surface shadow-pop",
          side === "left"
            ? "inset-y-0 left-0 w-[min(20rem,88vw)] border-r"
            : "inset-x-0 bottom-0 max-h-[88dvh] rounded-t-panel border-t sm:inset-auto sm:left-1/2 sm:top-1/2 sm:w-[min(34rem,92vw)] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-panel sm:border",
          className,
        )}
      >
        <div className="flex items-center justify-between gap-4 border-b border-line py-2 pl-5 pr-2">
          <Radix.Title className="text-lg font-semibold">{title}</Radix.Title>
          <Radix.Close aria-label="Close" className="grid size-11 place-items-center rounded-control text-muted hover:text-text">
            <X className="size-5" aria-hidden />
          </Radix.Close>
        </div>
        <div className="overflow-y-auto p-5">
          {description ? <Radix.Description className="mb-4 text-soft">{description}</Radix.Description> : null}
          {children}
        </div>
      </Radix.Content>
    </Radix.Portal>
  );
}
