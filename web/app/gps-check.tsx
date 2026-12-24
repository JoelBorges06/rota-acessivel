import { useState, useRef, useEffect } from "react";
import type { Point } from "../../src/routing";
import type { Map as MapInstance, Marker } from "maplibre-gl";
import { followTheme, streetStyle } from "./map-style";
import Icon from "./planner-icon";
import { openGpsSettings } from "./location";
import { showDialog } from "./dialog";
export function GpsSettings({ action }: { action?: string }) {
  if (!action) return null;
  return (
    <button
      type="button"
      className="gps-settings"
      onClick={() => openGpsSettings(action)}
    >
      {action === "gps"
        ? "Abrir ajustes de localização"
        : "Abrir configurações do app"}
    </button>
  );
}
type Review = {
  start: Point;
  accuracy: number;
  accept: (p: Point, adjusted: boolean) => void;
};
export function useGpsCheck() {
  const [review, set] = useState<Review>();
  function check(coords: GeolocationCoordinates, accept: Review["accept"]) {
    const start: Point = [coords.latitude, coords.longitude];
    if (coords.accuracy <= 30) accept(start, false);
    else set({ start, accuracy: coords.accuracy, accept });
  }
  return {
    check,
    dialog: review ? (
      <GpsCheck review={review} close={() => set(undefined)} />
    ) : null,
  };
}
function GpsCheck({ review, close }: { review: Review; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null),
    container = useRef<HTMLDivElement>(null),
    map = useRef<MapInstance | null>(null),
    marker = useRef<Marker | null>(null);
  const [point, set] = useState(review.start),
    [failed, fail] = useState(false);
  function move(p: Point) {
    set(p);
    marker.current?.setLngLat([p[1], p[0]]);
    map.current?.setCenter([p[1], p[0]]);
  }
  useEffect(() => {
    const d = dialog.current!;
    showDialog(d);
    let live = true;
    import("maplibre-gl")
      .then(({ default: ml }) => {
        if (!live) return;
        const [lat, lon] = review.start;
        const m = (map.current = new ml.Map({
          container: container.current!,
          style: streetStyle(),
          center: [lon, lat],
          zoom: review.accuracy > 300 ? 13 : 16,
        }));
        followTheme(m);
        m.addControl(new ml.NavigationControl({ showCompass: false }));
        const pin = (marker.current = new ml.Marker({
          draggable: true,
          color: "#00645c",
        })
          .setLngLat([lon, lat])
          .addTo(m));
        pin.on("dragend", () => {
          const { lat, lng } = pin.getLngLat();
          move([lat, lng]);
        });
        m.on("click", (e) => move([e.lngLat.lat, e.lngLat.lng]));
      })
      .catch(() => {
        if (live) fail(true);
      });
    return () => {
      live = false;
      map.current?.remove();
      map.current = null;
      marker.current = null;
    };
  }, [review]);
  const [lat, lon] = point;
  const north = Math.round((lat - review.start[0]) * 111320),
    east = Math.round(
      (lon - review.start[1]) * 111320 * Math.cos((lat * Math.PI) / 180),
    );
  const adjusted = point !== review.start;
  return (
    <dialog
      className="gps-check"
      aria-label="Confirme sua localização"
      ref={dialog}
      onCancel={close}
    >
      <div className="between">
        <h2 tabIndex={-1}>Confirme sua localização</h2>
        <button
          className="dismiss"
          type="button"
          aria-label="Cancelar localização"
          onClick={close}
        >
          <Icon name="close" />
        </button>
      </div>
      <p>
        Precisão estimada de <strong>{Math.ceil(review.accuracy)} m</strong>.
        Arraste o marcador ou toque no mapa para ajustar o ponto.
      </p>
      <div
        className="check-map"
        ref={container}
        aria-label="Mapa para ajustar localização"
      />
      {failed && (
        <p role="alert">
          Mapa indisponível. Confira o ponto ou cancele e digite o endereço.
        </p>
      )}
      <div className="nudges" role="group" aria-label="Mover o ponto 10 metros">
        {(["Oeste", "Norte", "Sul", "Leste"] as const).map((dir, i) => (
          <button
            key={dir}
            type="button"
            aria-label={"Mover 10 metros para " + dir}
            title={dir}
            onClick={() =>
              move([
                lat + ([0, 1, -1, 0][i] * 10) / 111320,
                lon +
                  ([-1, 0, 0, 1][i] * 10) /
                    (111320 * Math.cos((lat * Math.PI) / 180)),
              ])
            }
          >
            {["←", "↑", "↓", "→"][i]}
          </button>
        ))}
        <button type="button" onClick={() => move(review.start)}>
          Restaurar
        </button>
      </div>
      <small role="status">
        {adjusted
          ? [
              north &&
                Math.abs(north) + " m ao " + (north > 0 ? "norte" : "sul"),
              east && Math.abs(east) + " m a " + (east > 0 ? "leste" : "oeste"),
            ]
              .filter(Boolean)
              .join(" · ") || "Ponto inicial"
          : "Cada seta move o ponto 10 m."}
      </small>
      <button
        type="button"
        className="go"
        onClick={() => {
          close();
          review.accept(point, adjusted);
        }}
      >
        Confirmar ponto
      </button>
      <button type="button" className="all-area" onClick={close}>
        Cancelar
      </button>
    </dialog>
  );
}
