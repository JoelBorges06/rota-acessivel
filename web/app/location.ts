import type { Point } from "../../src/routing";
export type Area = {
  name: string;
  center: Point;
  zoom: number;
  gps?: boolean;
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

export function position(): Promise<GeolocationCoordinates> {
  const w = window as Window & {
    rotaGps?: boolean;
    ReactNativeWebView?: { postMessage: (message: string) => void };
  };
  return new Promise((resolve, reject) => {
    if (w.rotaGps && w.ReactNativeWebView) {
      const id = crypto.randomUUID();
      const timer = setTimeout(() => finish(), 18000);
      function finish(coords?: GeolocationCoordinates) {
        clearTimeout(timer);
        window.removeEventListener("rota-location", receive);
        if (coords) resolve(coords);
        else reject({ code: 2 });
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
  });
}
