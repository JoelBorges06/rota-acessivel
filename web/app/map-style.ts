import type { Map, StyleSpecification } from "maplibre-gl";

// Only shade the street tiles. Keep route colors and markers unchanged.
function streetPaint() {
  const dark = document.documentElement.classList.contains("contrast-mode");
  return {
    "raster-saturation": dark ? -0.65 : -0.42,
    "raster-contrast": -0.05,
    "raster-brightness-min": dark ? 0.98 : 0,
    "raster-brightness-max": dark ? 0.025 : 1,
    "raster-hue-rotate": dark ? 180 : 0,
  };
}

export function followTheme(map: Map) {
  const update = () => {
    if (!map.getLayer("streets")) return;
    for (const [key, value] of Object.entries(streetPaint()))
      map.setPaintProperty("streets", key, value);
  };
  const observer = new MutationObserver(update);
  observer.observe(document.documentElement, { attributeFilter: ["class"] });
  map.once("load", update);
  map.once("remove", () => observer.disconnect());
}
export function streetStyle(): StyleSpecification {
  return {
    version: 8,
    sources: {
      osm: {
        type: "raster",
        tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
        tileSize: 256,
        maxzoom: 19,
        attribution:
          '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      },
    },
    layers: [
      {
        id: "streets",
        type: "raster",
        source: "osm",
        paint: streetPaint(),
      },
    ],
  };
}
