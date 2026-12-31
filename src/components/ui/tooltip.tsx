"use client";

import { Popover } from "radix-ui";
import { Info } from "lucide-react";
import type { ReactNode } from "react";

/** Opens on click as well as hover-free touch, so the explanation is never hover-only. */
export function Explain({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Popover.Root>
      <Popover.Trigger aria-label={`About ${label}`} className="inline-grid size-6 shrink-0 place-items-center rounded-full align-middle text-muted hover:text-text pointer-coarse:size-9">
        <Info className="size-4" aria-hidden />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content collisionPadding={12} sideOffset={6} className="z-50 max-w-72 rounded-panel border border-line-strong bg-raised p-3 text-sm text-soft shadow-pop">
          {children}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
