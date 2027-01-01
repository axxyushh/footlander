import { ApiError, notFound } from "@/server/api/errors";
import { assertSameOrigin } from "@/server/api/route";
import { setupAllowed, setupStatus, startSetup } from "@/server/local-setup";

// Not built with route(): that looks up the signed-in user, and the user table may not exist yet.
async function answer(before?: () => Promise<void>) {
  try {
    if (!setupAllowed()) throw notFound("Page");
    await before?.();
    return Response.json({ data: await setupStatus() }, { headers: { "cache-control": "no-store" } });
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    return Response.json({ error: { code: err.code, message: err.message } }, { status: err.status });
  }
}

export const GET = () => answer();

/** Takes no input: it always runs the same fixed commands, and only under `next dev`. */
export const POST = (request: Request) =>
  answer(async () => {
    assertSameOrigin(request);
    await startSetup();
  });
