"use client";
import { useEffect, useRef, useState } from "react";
import ml from "maplibre-gl";
import type { Point, Obstacle, Route } from "../../src/routing";
type Props = {
  points: Point[];
  items: Obstacle[];
  route?: Route;
  onPick: (p: Point) => void;
};
const ll = ([y, x]: Point): Point => [x, y];
export default function MapView({ points, items, route, onPick }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<ml.Map>();
  const [error, setError] = useState(false);
  const pick = useRef(onPick);
  pick.current = onPick;
  useEffect(() => {
    if (!container.current) return;
    let m: ml.Map;
    try {
      m = new ml.Map({
        container: container.current,
        style: {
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
          layers: [{ id: "streets", type: "raster", source: "osm" }],
        },
        center: [-53, -14],
        zoom: 3,
      });
    } catch {
      setError(true);
      return;
    }
    m.addControl(new ml.NavigationControl({ showCompass: false }), "top-right");
    m.on("click", (e) => pick.current([e.lngLat.lat, e.lngLat.lng]));
    m.on("load", () => {
      m.addSource("way", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      for (const [id, width, color] of [
        ["outline", 11, "#fff"],
        ["path", 7, "#007564"],
      ] as const)
        m.addLayer({
          id,
          type: "line",
          source: "way",
          paint: { "line-color": color, "line-width": width },
        });
      setMap(m);
    });
    return () => m.remove();
  }, []);
  useEffect(() => {
    if (!map) return;
    const markers = [
      ...points.map((p, i) => ({
        p,
        text: i ? "B" : "A",
        title: i ? "Destino" : "Origem",
      })),
      ...items.map((o) => ({ p: o.p, text: "!", title: o.type })),
    ].map((o) => {
      const el = document.createElement("span");
      el.className = "pin";
      el.textContent = o.text;
      el.title = o.title;
      if (o.text === "!") el.style.background = "#a53a07";
      return new ml.Marker({ element: el }).setLngLat(ll(o.p)).addTo(map);
    });
    return () => markers.forEach((m) => m.remove());
  }, [map, items, points]);
  useEffect(() => {
    if (!map) return;
    map
      .getSource<ml.GeoJSONSource>("way")
      ?.setData(
        route
          ? {
              type: "Feature",
              properties: {},
              geometry: { type: "LineString", coordinates: route.path.map(ll) },
            }
          : { type: "FeatureCollection", features: [] },
      );
    const b = new ml.LngLatBounds();
    if (route) {
      route.path.forEach((p) => b.extend(ll(p)));
      map.fitBounds(b, { padding: 65, maxZoom: 17, duration: 450 });
    } else if (!points.length)
      map.fitBounds(
        [
          [-74, -34],
          [-34, 6],
        ],
        { padding: 20, duration: 0 },
      );
  }, [route, map, points]);
  return (
    <div className="mapbox relative h-full min-w-0">
      <div
        style={{position:"absolute",inset:0,width:"100%",height:"100%"}}
        ref={container}
        aria-label="Mapa do Brasil"
      />
      {error && (
        <p className="relative bg-white p-4">
          Mapa indisponível. Verifique o suporte a WebGL.
        </p>
      )}
    </div>
  );
}

