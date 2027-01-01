import { cn } from "@/lib/utils";
import { Portrait } from "../players/portrait";

/** Clerk crops and resizes its own pictures. */
function sized(url: string, px: number): string {
  const u = new URL(url);
  u.searchParams.set("width", String(px));
  u.searchParams.set("height", String(px));
  u.searchParams.set("fit", "crop");
  return u.toString();
}

/** A member's picture, or their initial. Decorative: the name always stands beside it. */
export function UserPhoto({ name, photoUrl, size = 40, className }: { name: string; photoUrl: string | null; size?: number; className?: string }) {
  return (
    <span aria-hidden className={cn("grid shrink-0 place-items-center overflow-hidden rounded-full bg-pitch-deep font-display font-semibold", className)} style={{ width: size, height: size, fontSize: size * 0.45 }}>
      <Portrait src={photoUrl ? sized(photoUrl, size * 2) : null} name="" className="size-full object-cover">{name[0]?.toUpperCase()}</Portrait>
    </span>
  );
}
