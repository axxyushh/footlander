import { cn } from "@/lib/utils";
import { Kit, surnameOf } from "../players/kit";
import { Portrait } from "../players/portrait";

export type Side = { colour: string | null; altColour: string | null };

/** A player's round picture, or their shirt when nobody has published a free photo. */
export function Face({ name, photoUrl, number, team, className }: { name: string; photoUrl: string | null; number: number | null; team: Side; className?: string }) {
  return (
    <span aria-hidden className={cn("block shrink-0 overflow-hidden rounded-full bg-raised", className)}>
      <Portrait src={photoUrl} name="" className="size-full object-cover object-[50%_12%]"><Kit colour={team.colour} altColour={team.altColour} number={number} surname={surnameOf(name)} className="size-full p-[9%]" /></Portrait>
    </span>
  );
}
