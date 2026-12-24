import type { StyleSpecification } from "maplibre-gl";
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
        paint: { "raster-saturation": -0.42, "raster-contrast": -0.05 },
      },
    ],
  };
}
