import { route } from "@/server/api/route";
import { getWatchlist } from "@/server/queries/watchlist";

export const GET = route({ auth: "user" }, async ({ viewer }) => ({ data: await getWatchlist(viewer.id) }));
