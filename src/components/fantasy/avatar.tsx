import { Kit, surnameOf } from "../players/kit";
import { Portrait } from "../players/portrait";

/** Small square picture of a player: the photo if we may use one, otherwise the club shirt. */
export function Avatar({ name, photoUrl, colour, altColour, className = "size-11" }: { name: string; photoUrl: string | null; colour: string | null; altColour: string | null; className?: string }) {
  return (
    <span className={`block shrink-0 overflow-hidden rounded-control bg-raised ${className}`}>
      <Portrait src={photoUrl} name="" className="size-full object-cover object-[50%_15%]"><Kit colour={colour} altColour={altColour} number={null} surname={surnameOf(name)} className="size-full p-0.5" /></Portrait>
    </span>
  );
}
