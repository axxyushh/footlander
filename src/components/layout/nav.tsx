"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { Dialog, DialogContent, DialogTrigger } from "../ui/dialog";
import { isActive, NAV_GROUPS, TAB_BAR } from "./nav-items";

export function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const path = usePathname();
  return (
    <ul className="space-y-0.5">
      {NAV_GROUPS.map((group, g) =>
        group.map(({ href, label, icon: Icon }, i) => {
          const active = isActive(path, href);
          return (
            <li key={href} className={cn(g > 0 && i === 0 && "mt-3 border-t border-line pt-3")}>
              <Link
                href={href}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                className={cn("flex min-h-10 items-center gap-3 rounded-control px-3 font-medium pointer-coarse:min-h-11", active ? "bg-raised text-text" : "text-muted hover:text-text")}
              >
                <Icon className={cn("size-[1.15rem]", active && "text-lime")} aria-hidden />
                {label}
              </Link>
            </li>
          );
        }),
      )}
    </ul>
  );
}

export function MenuButton({ variant }: { variant: "icon" | "tab" }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger className={variant === "icon" ? "grid size-11 place-items-center rounded-control hover:bg-raised" : "flex min-h-14 w-full flex-col items-center justify-center gap-1 text-xs font-medium text-muted"}>
        <Menu className="size-5" aria-hidden />
        <span className={variant === "icon" ? "sr-only" : undefined}>Menu</span>
      </DialogTrigger>
      <DialogContent title="Menu" side="left">
        <nav aria-label="All sections">
          <NavLinks onNavigate={() => setOpen(false)} />
        </nav>
      </DialogContent>
    </Dialog>
  );
}

export function TabBar() {
  const path = usePathname();
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-canvas pb-[env(safe-area-inset-bottom)] md:hidden">
      <ul className="grid grid-cols-5">
        {TAB_BAR.map(({ href, label, icon: Icon }) => {
          const active = isActive(path, href);
          return (
            <li key={href}>
              <Link href={href} aria-current={active ? "page" : undefined} className={cn("flex min-h-14 flex-col items-center justify-center gap-1 text-xs font-medium", active ? "text-text" : "text-muted")}>
                <Icon className={cn("size-5", active && "text-lime")} aria-hidden />
                {label}
              </Link>
            </li>
          );
        })}
        <li>
          <MenuButton variant="tab" />
        </li>
      </ul>
    </nav>
  );
}
