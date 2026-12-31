import { route } from "@/server/api/route";
import { listCompetitions } from "@/server/queries/competitions";

export const GET = route({ cdnSeconds: 300 }, async () => ({ data: await listCompetitions() }));
