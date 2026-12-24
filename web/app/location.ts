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
      if (nativeGranted) await position(false);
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
type NativeWindow = Window & {
  rotaGps?: boolean;
  rotaGpsV2?: boolean;
  ReactNativeWebView?: { postMessage: (message: string) => void };
};
export function gpsProblem(error: unknown) {
  const failure = error as { code?: number; reason?: string };
  const w = window as NativeWindow;
  if (failure?.reason === "manual")
    return { text: "Toque em Usar minha localização para consultar o GPS." };
  if (failure?.reason === "blocked")
    return {
      text: "No Android, abra Permissões → Localização, permita durante o uso e tente novamente.",
      action: "permission",
    };
  if (failure?.reason === "disabled")
    return {
      text: "Ative a localização do dispositivo e tente novamente.",
      action: "gps",
    };
  if (failure?.reason === "denied" || failure?.code === 1)
    return {
      text: w.ReactNativeWebView
        ? "Toque em Usar minha localização e permita o acesso durante o uso do app."
        : "Permita a localização no navegador e tente novamente.",
    };
  if (failure?.code === 3)
    return {
      text: "A localização demorou demais. Confira o GPS e tente novamente.",
    };
  return {
    text: "Não foi possível obter a posição. Confira a permissão de localização e o sinal do GPS.",
  };
}
export function openGpsSettings(action: string) {
  (window as NativeWindow).ReactNativeWebView?.postMessage(
    "settings:" + action,
  );
}
export function position(interactive = true): Promise<GeolocationCoordinates> {
  const w = window as NativeWindow;
  return new Promise<GeolocationCoordinates>((resolve, reject) => {
    if (
      w.ReactNativeWebView &&
      (w.rotaGps || navigator.userAgent.includes("RotaOpening/1"))
    ) {
      if (!interactive && !w.rotaGpsV2) return reject({ reason: "manual" });
      const id = crypto.randomUUID();
      const timer = setTimeout(
        () => finish(undefined, "timeout"),
        interactive ? 45000 : 20000,
      );
      function finish(coords?: GeolocationCoordinates, reason?: string) {
        clearTimeout(timer);
        window.removeEventListener("rota-location", receive);
        if (coords) {
          nativeGranted = true;
          resolve(coords);
        } else reject({ code: reason === "timeout" ? 3 : 2, reason });
      }
      function receive(e: Event) {
        const data = (e as CustomEvent).detail;
        if (data?.id === id) finish(data.coords, data.error);
      }
      window.addEventListener("rota-location", receive);
      w.ReactNativeWebView.postMessage(
        (interactive ? "location:" : "location-auto:") + id,
      );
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
