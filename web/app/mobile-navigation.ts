import type { Point } from "../../src/routing";
type Bridge = { postMessage: (payload: string) => void };
export function mobileBridge() {
  if (typeof window === "undefined") return;
  const w = window as Window & {
    ReactNativeWebView?: Bridge;
    rotaNative?: boolean;
  };
  return w.rotaNative ? w.ReactNativeWebView : undefined;
}
export type MobileUpdate = {
  id: string;
  status: "ready" | "foreground" | "fix" | "error" | "waiting" | "audio";
  position?: Point;
  accuracy?: number;
  heading?: number | null;
  speed?: number | null;
  remaining?: number;
  message?: string;
};
