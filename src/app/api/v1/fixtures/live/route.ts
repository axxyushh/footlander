import { route } from "@/server/api/route";
import { listLive } from "@/server/queries/fixtures";

export const GET = route({ open: true, cdnSeconds: 5 }, async () => ({ data: await listLive(), meta: { asOf: new Date().toISOString() } }));
