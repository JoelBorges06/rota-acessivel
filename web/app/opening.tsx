/// <reference types="next/image-types/global" />
"use client";

import { useLayoutEffect, useRef, useState } from "react";
import contours from "../../mobile/assets/contours.png";
import "./opening.css";

const base = process.env.NEXT_PUBLIC_PAGES_PATH || "";
const route =
  "M22 147h29q9 0 16-7l29-29q7-7 18-7h132q10 0 17-7l29-29q7-7 16-7h30";

export default function Opening() {
  const layer = useRef<HTMLDivElement>(null);
  const [done, setDone] = useState(false);

  useLayoutEffect(() => {
    const root = layer.current;
    if (!root || done) return;
    const browser = window as Window & {
      rotaNative?: boolean;
      ReactNativeWebView?: unknown;
      rotaMapReady?: boolean;
    };
    const finish = () => setDone(true);
    // Older APKs still draw their own animation over the WebView.
    const sharedOpening = navigator.userAgent.includes("RotaOpening/1");
    if (!sharedOpening && (browser.rotaNative || browser.ReactNativeWebView)) {
      finish();
      return;
    }

    // CSS starts with the initial HTML, before React hydrates.
    const elapsed = Number(root.getAnimations?.()[0]?.currentTime || 0);
    if (elapsed >= 8000) {
      finish();
      return;
    }
    const main = document.querySelector("main");
    if (main) main.inert = true;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const timers: number[] = [];
    let ready = browser.rotaMapReady;
    let intro = false;
    let leaving = false;
    function leave() {
      if (leaving || !root) return;
      if (motion.matches) return finish();
      if (!intro) return;
      leaving = true;
      root.classList.add("leaving");
      timers.push(window.setTimeout(finish, 560));
    }
    function onReady() {
      ready = true;
      leave();
    }
    timers.push(
      window.setTimeout(
        () => {
          intro = true;
          if (ready) leave();
        },
        Math.max(0, 2080 - elapsed),
      ),
    );
    timers.push(window.setTimeout(onReady, Math.max(0, 8000 - elapsed)));
    if (ready && motion.matches) finish();
    window.addEventListener("rota-map-ready", onReady);
    if (!sharedOpening) window.addEventListener("rota-version", finish);
    motion.addEventListener("change", finish);
    return () => {
      timers.forEach(clearTimeout);
      window.removeEventListener("rota-map-ready", onReady);
      window.removeEventListener("rota-version", finish);
      motion.removeEventListener("change", finish);
      if (main) main.inert = false;
    };
  }, [done]);

  if (done) return null;
  return (
    <div
      ref={layer}
      className="opening"
      role="status"
      aria-label="Carregando Rota Acessível"
    >
      <div className="opening-background">
        <div style={{ backgroundImage: `url("${contours.src}")` }} />
      </div>
      <div className="opening-brand" aria-hidden="true">
        <div className="opening-symbol">
          <svg viewBox="0 0 360 208" fill="none" stroke="currentColor">
            <circle cx="180" cy="104" r="92" opacity=".12" />
            <circle cx="180" cy="104" r="72" opacity=".28" />
            <path d={route} strokeWidth="3" opacity=".16" />
            <path
              className="opening-route"
              d={route}
              pathLength="1"
              stroke="#dcff08"
              strokeWidth="3"
              strokeLinecap="round"
            />
            <circle
              className="opening-start"
              cx="22"
              cy="147"
              r="6"
              fill="#dcff08"
              stroke="#074d4a"
              strokeWidth="3"
            />
            <circle
              className="opening-end"
              cx="338"
              cy="61"
              r="7"
              fill="#dcff08"
              stroke="#074d4a"
              strokeWidth="3"
            />
          </svg>
          <img src={`${base}/rota.svg`} alt="" fetchPriority="high" />
        </div>
        <strong>
          Rota<span>Acessível</span>
        </strong>
      </div>
    </div>
  );
}
