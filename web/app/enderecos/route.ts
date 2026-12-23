import { formatPlace, type Place } from "../place";
const cache = new Map<string, { expires: number; places: Place[] }>();
let nextSearch = 0;

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const query =
    typeof body?.q === "string" ? body.q.trim().replace(/\s+/g, " ") : "";
  if (query.length < 3 || query.length > 160)
    return Response.json([], { status: 400 });
  const center = body?.center;
  const box =
    Array.isArray(center) &&
    center.length === 2 &&
    center.every(Number.isFinite)
      ? [
          center[1] - 0.35,
          center[0] + 0.35,
          center[1] + 0.35,
          center[0] - 0.35,
        ].join(",")
      : "";
  const key = query.toLowerCase() + "|" + box;
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return Response.json(hit.places);
  // One shared request per second for this single-server pilot.
  const start = Math.max(Date.now(), nextSearch);
  if (start - Date.now() > 2500) return Response.json([], { status: 429 });
  nextSearch = start + 1100;
  if (start > Date.now())
    await new Promise((resolve) => setTimeout(resolve, start - Date.now()));
  try {
    const url = new URL(
      process.env.NOMINATIM_SEARCH_URL ||
        "https://nominatim.openstreetmap.org/search",
    );
    url.search = new URLSearchParams({
      q: query,
      format: "jsonv2",
      addressdetails: "1",
      countrycodes: "br",
      ...(box ? { viewbox: box } : {}),
      limit: "24",
      "accept-language": "pt-BR",
    }).toString();
    const response = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
      headers: {
        "User-Agent":
          "RotaAcessivel/0.1 (https://github.com/JoelBorges06/rota-acessivel)",
      },
    });
    if (!response.ok)
      return Response.json([], { status: response.status === 429 ? 429 : 502 });
    const places: Place[] = [];
    for (const row of await response.json()) {
      const point: [number, number] = [Number(row.lat), Number(row.lon)];
      if (
        point.every(Number.isFinite) &&
        typeof row.display_name === "string"
      ) {
        const a = row.address ?? {};
        places.push(
          formatPlace(row.display_name, point, {
            name: row.name,
            street: a.road,
            number: a.house_number,
            district: a.suburb || a.neighbourhood,
            city: a.city || a.town || a.village || a.municipality,
            state: a.state,
            category: row.category,
          }),
        );
      }
    }
    if (cache.size >= 100) cache.delete(cache.keys().next().value!);
    cache.set(key, { places, expires: Date.now() + 3600000 });
    return Response.json(places);
  } catch {
    return Response.json([], { status: 502 });
  }
}
