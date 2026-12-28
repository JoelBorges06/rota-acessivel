"use client";
import { useEffect, useRef, useState } from "react";
import { followTheme, streetStyle } from "./map-style";
import ml from "maplibre-gl";
import Navigation from "./navigation";
import { slopeSegments } from "../../src/routing";
const colors = {
  flat: "#00864d",
  moderate: "#ffcd16",
  steep: "#d51e35",
  unknown: "#52657b",
};
import type { Point, Obstacle, Route } from "../../src/routing";
import { brazil, type Area } from "./location";
type Props = {
  guidance: import("./journey").Settings;
  speed: number;
  eco: boolean;
  highlight?: Point;
  region: Area;
  points: (Point | null)[];
  items: Obstacle[];
  alerts: Obstacle[];
  route?: Route;
  adding: boolean;
  checking: boolean;
  reroute?: (
    origin: Point,
    signal: AbortSignal,
    stage: (message: string) => void,
  ) => Promise<void>;
  session: number;
  onPick: (p: Point) => void;
};
const ll = ([y, x]: Point): Point => [x, y];

export default function MapView({
  guidance,
  speed,
  eco,
  highlight,
  region,
  points,
  items,
  alerts,
  route,
  onPick,
  adding,
  checking,
  reroute,
  session,
}: Props) {
  const following = useRef(false);
  const container = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<ml.Map>();
  useEffect(() => {
    if (!map || !highlight) return;
    const marker = new ml.Marker({ color: "#bc2860" })
      .setLngLat(ll(highlight))
      .addTo(map);
    map.easeTo({
      center: ll(highlight),
      zoom: Math.max(16, map.getZoom()),
      duration: 180,
    });
    return () => {
      marker.remove();
    };
  }, [map, highlight]);
  const [legend, setLegend] = useState(false);
  const [error, setError] = useState(false);
  const pick = useRef(onPick);
  pick.current = onPick;
  useEffect(() => {
    if (!container.current) return;
    let m: ml.Map;
    try {
      m = new ml.Map({
        container: container.current,
        style: streetStyle(),
        center: ll(brazil.center),
        zoom: 3,
      });
    } catch {
      setError(true);
      return;
    }
    m.addControl(new ml.NavigationControl({ showCompass: false }), "top-right");
    followTheme(m);
    m.on("load", () => {
      (window as Window & { rotaMapReady?: boolean }).rotaMapReady = true;
      window.dispatchEvent(new Event("rota-map-ready"));
      m.addSource("way", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      for (const [id, width, color] of [
        ["outline", 12, "#fff"],
        ["edge", 9, "#23384b"],
        ["path", 7, null],
      ] as const)
        m.addLayer({
          id,
          type: "line",
          source: "way",
          layout: { "line-join": "round", "line-cap": "round" },
          paint: {
            "line-color": color ?? [
              "match",
              ["get", "band"],
              "flat",
              colors.flat,
              "moderate",
              colors.moderate,
              "steep",
              colors.steep,
              colors.unknown,
            ],
            "line-width": width,
          },
        });
      setMap(m);
    });
    return () => m.remove();
  }, []);
  useEffect(() => {
    if (!map) return;
    const markers = [
      ...points.flatMap((p, i) =>
        p
          ? [
              {
                p,
                text: i ? "B" : "A",
                title: i ? "Destino" : "Origem",
              },
            ]
          : [],
      ),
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
    map.getSource<ml.GeoJSONSource>("way")?.setData({
      type: "FeatureCollection",
      features: route
        ? slopeSegments(route).map(({ path, ...properties }) => ({
            type: "Feature" as const,
            properties,
            geometry: {
              type: "LineString" as const,
              coordinates: path.map(ll),
            },
          }))
        : [],
    });
  }, [map, route]);

  useEffect(() => {
    if (!map) return;
    const resize = () => {
      const panel = document
        .querySelector(".planner aside")
        ?.getBoundingClientRect();
      map.setPadding({
        left:
          panel && matchMedia("(min-width: 900px)").matches
            ? Math.round(panel.right)
            : 0,
      });
    };
    resize();
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, [map]);
  useEffect(() => {
    if (!map || region.bounds || points.some(Boolean) || adding) return;
    const el = document.createElement("div");
    el.className = "area-pin";
    el.title = region.name;
    const logo = document.createElement("img");
    logo.src = (process.env.NEXT_PUBLIC_PAGES_PATH || "") + "/rota.svg";
    logo.alt = "";
    el.appendChild(logo);
    const marker = new ml.Marker({ element: el, anchor: "bottom" })
      .setLngLat(ll(region.center))
      .addTo(map);
    return () => {
      marker.remove();
    };
  }, [map, region, points, adding]);
  const path = route?.path;
  useEffect(() => {
    if (!map) return;
    const b = new ml.LngLatBounds();
    if (path) {
      if (following.current) return;
      path.forEach((p) => b.extend(ll(p)));
      map.fitBounds(b, {
        padding: { top: 40, left: 36, right: 56, bottom: 104 },
        maxZoom: 17,
        duration: 450,
      });
    } else {
      const placed = points.filter((p): p is Point => !!p);
      if (!placed.length) {
        if (region.bounds)
          map.fitBounds([ll(region.bounds[0]), ll(region.bounds[1])], {
            duration: 0,
            padding: 32,
          });
        else map.jumpTo({ center: ll(region.center), zoom: region.zoom });
      } else if (placed.length === 1)
        map.easeTo({
          center: ll(placed[0]),
          zoom: Math.max(14, map.getZoom()),
          duration: 350,
        });
      else {
        // A and B can be in either order, not necessarily southwest to northeast.
        placed.forEach((point) => b.extend(ll(point)));
        map.fitBounds(b, {
          linear: true,
          padding: 48,
          maxZoom: 17,
          duration: 350,
        });
      }
    }
  }, [path, map, points, region]);
  useEffect(() => {
    if (!map) return;
    const popup = new ml.Popup({
      className: "grade-popup",
      offset: 12,
      closeOnClick: false,
      focusAfterOpen: false,
    });
    const click = (e: ml.MapMouseEvent) => {
      popup.remove();
      if (following.current && (adding || !route?.terrain)) return;
      if (adding || !route?.terrain) {
        pick.current([e.lngLat.lat, e.lngLat.lng]);
        return;
      }
      const { x, y } = e.point;
      const options = { layers: ["path"] };
      const hit =
        map.queryRenderedFeatures(e.point, options)[0] ??
        map.queryRenderedFeatures(
          [
            [x - 8, y - 8],
            [x + 8, y + 8],
          ],
          options,
        )[0];
      const p = hit?.properties;
      if (!p || !Number.isFinite(p.grade)) return;
      const sense =
        p.direction > 0 ? "Subida" : p.direction < 0 ? "Descida" : "Plano";
      const percent = p.grade.toLocaleString("pt-BR", {
        minimumFractionDigits: 1,
        maximumFractionDigits: 1,
      });
      const content = document.createElement("div");
      content.setAttribute("role", "status");
      const title = document.createElement("strong");
      title.textContent = sense + " · " + Math.round(p.meters) + " m";
      const detail = document.createElement("div");
      detail.textContent = "Inclinação média ≈ " + percent + "%";
      const note = document.createElement("small");
      note.textContent = "Sentido A → B";
      content.append(title, detail, note);
      popup.setLngLat(e.lngLat).setDOMContent(content).addTo(map);
      popup
        .getElement()
        .querySelector("button")
        ?.setAttribute("aria-label", "Fechar detalhes do trecho");
    };
    const enter = () => {
      if (route?.terrain && !adding) map.getCanvas().style.cursor = "pointer";
    };
    const leave = () => {
      map.getCanvas().style.cursor = "";
    };
    map.on("click", click);
    map.on("mouseenter", "outline", enter);
    map.on("mouseleave", "outline", leave);
    return () => {
      map.off("click", click);
      map.off("mouseenter", "outline", enter);
      map.off("mouseleave", "outline", leave);
      leave();
      popup.remove();
    };
  }, [map, route, adding]);
  return (
    <div className="mapbox relative h-full min-w-0">
      <div
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
        }}
        ref={container}
        aria-label="Mapa de trajetos"
      />
      {map && route && !error && (
        <Navigation
          guidance={guidance}
          speed={speed}
          eco={eco}
          destination={points[1] ?? route.path[route.path.length - 1]}
          checking={checking}
          key={session}
          map={map}
          route={route}
          items={alerts}
          reroute={reroute}
          following={following}
        />
      )}
      {route && !error && (
        <div
          className="slope-key"
          aria-label="Inclinação estimada"
          role="group"
        >
          <button
            type="button"
            aria-expanded={legend}
            onClick={() => setLegend(!legend)}
          >
            {legend ? "Ocultar legenda" : "Inclinação"}
          </button>
          {route.terrain ? (
            <>
              <span>
                <i style={{ background: colors.flat }} />
                Plano <b>&lt; 3%</b>
              </span>
              <span>
                <i style={{ background: colors.moderate }} />
                Moderado <b>3 a 8%</b>
              </span>
              <span>
                <i style={{ background: colors.steep }} />
                Íngreme <b>&gt; 8%</b>
              </span>
            </>
          ) : (
            <span>
              <i style={{ background: colors.unknown }} />
              Sem estimativa de inclinação
            </span>
          )}
        </div>
      )}
      {error && (
        <p className="relative bg-white p-4">
          Mapa indisponível. Verifique o suporte a WebGL.
        </p>
      )}
    </div>
  );
}
