import { walkingOptions } from "../../src/guidance";
import { detours } from "../../src/detours";
import type { Point, Route, Obstacle } from "../../src/routing";
import { measure } from "./elevation";
let nextRequest = 0;
export async function walkingRoutes(
  origin: Point,
  destination: Point,
  signal: AbortSignal,
  via?: Point,
): Promise<Route[]> {
  // Space requests to the public pedestrian router, including recalculations.
  while (nextRequest > Date.now()) {
    await new Promise((resolve) =>
      setTimeout(resolve, nextRequest - Date.now()),
    );
    signal.throwIfAborted();
  }
  signal.throwIfAborted();
  nextRequest = Date.now() + 1100;
  const coords = (via ? [origin, via, destination] : [origin, destination])
    .map(([lat, lon]) => lon + "," + lat)
    .join(";");
  const res = await fetch(
    "https://routing.openstreetmap.de/routed-foot/route/v1/driving/" +
      coords +
      "?overview=full&geometries=geojson&steps=true&" +
      (via
        ? "alternatives=false&waypoints=0;2&continue_straight=true"
        : "alternatives=true"),
    { signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]) },
  );
  if (via && !res.ok && res.status !== 400)
    throw Object.assign(Error("Roteador indisponível"), { status: res.status });
  const data = await res.json();
  if (via && ["NoRoute", "NoSegment"].includes(data?.code)) return [];
  const routes = walkingOptions(data?.routes);
  if (!res.ok || !routes.length) throw Error();
  return routes;
}
export function findAlternatives(
  origin: Point,
  destination: Point,
  routes: Route[],
  limit: number | null,
  items: Obstacle[],
  avoid: string[],
  signal: AbortSignal,
) {
  return detours(routes, limit, items, avoid, signal, async (via, cancel) => {
    const options = await walkingRoutes(origin, destination, cancel, via);
    if (!options.length) return [];
    const data = await measure(options, cancel);
    return data.measured.map((r) => ({ ...r, localTerrain: data.local }));
  });
}
