import { listStations } from "@/lib/server/catalog";
import { toPublicStation } from "@/lib/server/public-stations";
import { reportFailure } from "@/lib/monitoring";

export const dynamic = "force-dynamic";

/**
 * The public station catalog for the mobile app: the same stations the
 * website lists, as JSON. Read-only and anonymous. The catalog query itself
 * is cached for a minute (see `listStations`), so this is cheap to poll.
 */
export async function GET(request: Request) {
  try {
    const origin = new URL(request.url).origin;
    const now = new Date();
    const stations = (await listStations()).map((station) => toPublicStation(station, origin, now));
    return Response.json(
      { stations, generatedAt: now.toISOString() },
      { headers: { "Cache-Control": "public, max-age=30, s-maxage=60" } }
    );
  } catch (error) {
    await reportFailure("store", "Could not load the station catalog for the API.", {
      reason: error instanceof Error ? error.message : "unknown",
    });
    return Response.json({ error: "Stations are unavailable right now. Try again shortly." }, { status: 503 });
  }
}
