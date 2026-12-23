import type { Point } from "../../src/routing";
export type Area = {
  name: string;
  center: Point;
  zoom: number;
  gps?: boolean;
  city?: string;
  uf?: string;
  bounds?: [Point, Point];
};
export const brazil: Area = {
  name: "Brasil",
  center: [-14, -52],
  zoom: 3,
  bounds: [
    [-34, -74],
    [5.5, -28],
  ],
};

// Keep fixes in memory only, shared by the two address fields.
let recent: { point: Point; time: number } | undefined;
let refreshing = false;
let nativeGranted = false;
export function rememberFix(point: Point) {
  if (point.every(Number.isFinite)) recent = { point, time: Date.now() };
}
export function nearbyPoint() {
  return recent && Date.now() - recent.time < 120000 ? recent.point : undefined;
}
export async function refreshNearby() {
  if (refreshing || nearbyPoint()) return;
  refreshing = true;
  try {
    if ((window as Window & { rotaGps?: boolean }).rotaGps) {
      if (nativeGranted) await position();
    } else if (
      (await navigator.permissions?.query({ name: "geolocation" }))?.state ===
      "granted"
    ) {
      await position();
    }
  } catch {
    /* Region ranking works without location access. */
  } finally {
    refreshing = false;
  }
}
export function position(): Promise<GeolocationCoordinates> {
  const w = window as Window & {
    rotaGps?: boolean;
    ReactNativeWebView?: { postMessage: (message: string) => void };
  };
  return new Promise<GeolocationCoordinates>((resolve, reject) => {
    if (w.rotaGps && w.ReactNativeWebView) {
      const id = crypto.randomUUID();
      const timer = setTimeout(() => finish(), 18000);
      function finish(coords?: GeolocationCoordinates) {
        clearTimeout(timer);
        window.removeEventListener("rota-location", receive);
        if (coords) {
          nativeGranted = true;
          resolve(coords);
        } else reject({ code: 2 });
      }
      function receive(e: Event) {
        const data = (e as CustomEvent).detail;
        if (data.id === id) finish(data.coords);
      }
      window.addEventListener("rota-location", receive);
      w.ReactNativeWebView.postMessage("location:" + id);
    } else if (navigator.geolocation)
      navigator.geolocation.getCurrentPosition(
        (p) => resolve(p.coords),
        reject,
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
      );
    else reject({ code: 2 });
  }).then((coords) => {
    rememberFix([coords.latitude, coords.longitude]);
    return coords;
  });
}
