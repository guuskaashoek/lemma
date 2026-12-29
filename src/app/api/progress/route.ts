/**
 * Saves answers and finished lessons.
 *
 * A plain route instead of a server action: the ids of server actions change
 * with every new version of the site, so a lesson that was open during an
 * update could not be saved any more. It also lets the player tell "signed out"
 * (401) from "no connection", without leaving the page and losing the lesson.
 */
import { ZodError } from "zod";
import { saveProgress } from "@/lib/record-progress";
import { getCurrentUser } from "@/lib/session";

/** Other sites, also other *.guuss.com ones, cannot save anything here. */
function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  try {
    return !!origin && new URL(origin).host === req.headers.get("host");
  } catch {
    return false;
  }
}

const no = (status: number) => Response.json({ error: status }, { status });

export async function POST(req: Request) {
  if (!sameOrigin(req)) return no(403);
  const user = await getCurrentUser();
  if (!user) return no(401);
  try {
    return Response.json((await saveProgress(user.id, await req.json())) ?? {});
  } catch (e) {
    if (!(e instanceof ZodError) && !(e instanceof SyntaxError)) console.warn("progress refused:", (e as Error).message);
    return no(400);
  }
}
