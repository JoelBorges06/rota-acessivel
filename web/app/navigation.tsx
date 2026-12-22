import { useEffect, useState, useRef } from "react";
import ml from "maplibre-gl";
import { navigationProgress, type Point } from "../../src/routing";

type Fix = { position: Point; accuracy: number };
export default function Navigation({
  map,
  path,
}: {
  map: ml.Map;
  path: Point[];
}) {
  const [tracking, setTracking] = useState<Point[] | null>(null);
  const active = tracking === path;
  const [fix, setFix] = useState<Fix | null>(null);
  const [follow, setFollow] = useState(true);
  const [notice, setNotice] = useState("");
  const marker = useRef<ml.Marker | null>(null);
  useEffect(() => {
    setTracking(null);
    setFix(null);
    setNotice("");
  }, [path]);

  useEffect(() => {
    if (!active) return;
    let live = true;
    let id: number | undefined;
    let stale: number | undefined;
    const pause = () => setFollow(false);
    const stop = () => setTracking(null);
    map.on("dragstart", pause);
    window.addEventListener("pagehide", stop);
    function unavailable(message: string) {
      if (!live) return;
      setFix(null);
      setNotice(message);
    }
    try {
      id = navigator.geolocation.watchPosition(
        ({ coords }) => {
          if (!live) return;
          setFix({
            position: [coords.latitude, coords.longitude],
            accuracy: coords.accuracy,
          });
          setNotice("");
          window.clearTimeout(stale);
          stale = window.setTimeout(
            () => unavailable("Sem atualização recente. Aguardando sinal…"),
            60000,
          );
        },
        (error) => {
          if (!live) return;
          if (error.code === 1) {
            unavailable("Permita a localização no navegador para iniciar.");
            stop();
          } else unavailable("Sinal indisponível. Tentando novamente…");
        },
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
      );
    } catch {
      unavailable("Não foi possível acessar a localização.");
      stop();
    }
    return () => {
      live = false;
      window.clearTimeout(stale);
      if (id !== undefined) navigator.geolocation.clearWatch(id);
      map.off("dragstart", pause);
      window.removeEventListener("pagehide", stop);
    };
  }, [active, map]);

  useEffect(() => {
    if (!active) return;
    const dot = document.createElement("span");
    dot.className = "live-position";
    dot.setAttribute("role", "img");
    dot.setAttribute("aria-label", "Sua posição atual");
    marker.current = new ml.Marker({ element: dot });
    return () => {
      marker.current?.remove();
      marker.current = null;
    };
  }, [active, map]);
  useEffect(() => {
    if (!active || !fix) {
      marker.current?.remove();
      return;
    }
    const [lat, lon] = fix.position;
    const pin = marker.current!;
    pin.setLngLat([lon, lat]);
    if (!pin.getElement().isConnected) pin.addTo(map);
    if (follow)
      map.easeTo({
        center: [lon, lat],
        zoom: Math.max(16, map.getZoom()),
        duration: 350,
      });
  }, [map, active, fix, follow]);

  function start() {
    if (!window.isSecureContext || !navigator.geolocation) {
      setNotice("Localização indisponível. Use HTTPS ou localhost.");
      return;
    }
    setFix(null);
    setNotice("Buscando localização…");
    setFollow(true);
    setTracking(path);
  }
  function finish() {
    setTracking(null);
    setFix(null);
    setNotice("");
    const bounds = new ml.LngLatBounds();
    path.forEach(([lat, lon]) => bounds.extend([lon, lat]));
    map.fitBounds(bounds, {
      padding: { top: 76, left: 36, right: 52, bottom: 94 },
      maxZoom: 17,
      duration: 350,
    });
  }
  return (
    <section className="nav-panel" aria-label="Navegação">
      {!active && (
        <button className="primary" onClick={start}>
          Iniciar navegação
        </button>
      )}
      {notice && <div role="status">{notice}</div>}
      {active && (
        <>
          {fix && (
            <div>
              <strong>
                {navigationProgress(path, fix.position, fix.accuracy)}
              </strong>
              <small>Precisão estimada · {Math.ceil(fix.accuracy)} m</small>
            </div>
          )}
          <div className="flex gap-2">
            {!follow && (
              <button onClick={() => setFollow(true)}>Recentrar</button>
            )}
            <button onClick={finish} aria-label="Encerrar navegação">
              Encerrar
            </button>
          </div>
        </>
      )}
    </section>
  );
}
