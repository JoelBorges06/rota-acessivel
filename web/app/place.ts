import type { Point } from "../../src/routing";
import states from "./estados.json";

export type Place = {
  label: string;
  city?: string;
  uf?: string;
  point: Point;
  title: string;
  detail: string;
  icon: "landmark" | "street" | "pin";
};
type Parts = {
  name?: string;
  street?: string;
  number?: string;
  district?: string;
  city?: string;
  state?: string;
  category?: string;
};
export function formatPlace(label: string, point: Point, p: Parts): Place {
  const uf =
    Object.entries(states).find(([, name]) => name === p.state)?.[0] || p.state;
  const street = [p.street, p.number].filter(Boolean).join(", ");
  const title =
    (!p.name || p.name === p.street ? street : p.name) || label.split(",")[0];
  const city = [p.city, uf].filter(Boolean).join(", ");
  const detail =
    [
      ...new Set(
        [street, p.district, city].filter(
          (v) =>
            v && v !== title && !(v === p.district && p.district === p.city),
        ),
      ),
    ].join(" · ") || label.split(", ").slice(1).join(", ");
  const icon =
    p.category === "highway" || (!p.name && p.street)
      ? "street"
      : [
            "historic",
            "amenity",
            "tourism",
            "building",
            "shop",
            "office",
          ].includes(p.category || "")
        ? "landmark"
        : "pin";
  return { label, point, title, detail, icon, city: p.city, uf };
}
