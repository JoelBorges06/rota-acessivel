import type { Point } from "../../src/routing";
import states from "./estados.json";
import { formatPlace } from "./place";

type Feature = {
  properties: Partial<
    Record<
      | "countrycode"
      | "name"
      | "street"
      | "housenumber"
      | "district"
      | "locality"
      | "city"
      | "county"
      | "state"
      | "postcode"
      | "type"
      | "osm_value",
      string
    >
  >;
  geometry: { coordinates: [number, number] };
};

export async function addressAt(
  [latitude, longitude]: Point,
  signal: AbortSignal,
) {
  const lat = latitude.toFixed(5),
    lon = longitude.toFixed(5);
  const res =
    location.hostname === "rotaacessivel.vercel.app"
      ? await fetch("/api/geocode", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            reverse: true,
            lat: Number(lat),
            lon: Number(lon),
          }),
          signal,
        })
      : await fetch(
          "https://photon.komoot.io/reverse?" +
            new URLSearchParams({ lat, lon, limit: "5" }),
          {
            signal,
            cache: "no-store",
            headers: { "Accept-Language": "pt-BR,pt" },
          },
        );
  if (!res.ok) return null;
  const { features }: { features: Feature[] } = await res.json();
  // Ignore administrative centroids and distant buildings.
  const nearby = features.filter(({ properties: p, geometry }) => {
    if (p.countrycode?.toUpperCase() !== "BR" || p.osm_value === "postcode")
      return false;
    const [x, y] = geometry.coordinates;
    return (
      Math.hypot(
        y - latitude,
        (x - longitude) * Math.cos((latitude * Math.PI) / 180),
      ) *
        111320 <=
      150
    );
  });
  const p = (
    nearby.find(({ properties: f }) => f.street || f.type === "street") ??
    nearby[0]
  )?.properties;
  if (!p) return null;
  const uf =
    Object.entries(states).find(([, name]) => name === p.state)?.[0] || p.state;
  const district = p.district || p.locality;
  const road = p.street || (p.type === "street" ? p.name : undefined);
  const street =
    district && road?.endsWith(" - " + district)
      ? road.slice(0, -district.length - 3)
      : road;
  const parts = [
    p.name !== road ? p.name : "",
    street,
    p.housenumber,
    district,
    p.city || p.county,
    uf,
    p.postcode,
  ];
  const label = [...new Set(parts.filter(Boolean))].join(", ");
  if (!label) return null;
  return formatPlace(label, [latitude, longitude], {
    name: p.name === road ? street : p.name,
    street,
    number: p.housenumber,
    district,
    city: p.city || p.county,
    state: p.state,
    category: p.type === "street" ? "highway" : undefined,
  });
}
