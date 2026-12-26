"use client";
import { useEffect } from "react";
import { mobileBridge } from "./mobile-navigation";
const reported = new Set<string>();
export function report(
  code: "interface" | "promise" | "route" | "terrain" | "address" | "audio",
) {
  if (
    typeof window === "undefined" ||
    location.origin !== "https://rotaacessivel.vercel.app" ||
    reported.has(code) ||
    !navigator.onLine
  )
    return;
  reported.add(code);
  void fetch("/api/diagnostics", {
    method: "POST",
    credentials: "omit",
    referrerPolicy: "no-referrer",
    keepalive: true,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      code,
      platform: mobileBridge() ? "android" : "web",
    }),
  }).catch(() => {});
}
export default function Diagnostics() {
  useEffect(() => {
    const error = () => report("interface");
    const rejection = (e: PromiseRejectionEvent) => {
      if (e.reason?.name !== "AbortError") report("promise");
    };
    window.addEventListener("error", error);
    window.addEventListener("unhandledrejection", rejection);
    return () => {
      window.removeEventListener("error", error);
      window.removeEventListener("unhandledrejection", rejection);
    };
  }, []);
  return null;
}
