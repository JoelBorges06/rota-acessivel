/// <reference types="next/image-types/global" />
"use client";

import { useLayoutEffect, useRef, useState } from "react";
import contours from "../../mobile/assets/contours.png";
import "./opening.css";

const base = process.env.NEXT_PUBLIC_PAGES_PATH || "";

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
    // The installed app already owns the entire opening animation.
    if (browser.rotaNative || browser.ReactNativeWebView) {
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
      const logo = main
        ?.querySelector("header h1 img")
        ?.getBoundingClientRect();
      const mark = root.querySelector("img")!.getBoundingClientRect();
      if (
        logo?.width &&
        mark.width &&
        logo.top >= 0 &&
        logo.bottom <= innerHeight
      ) {
        const x = logo.left + logo.width / 2 - mark.left - mark.width / 2;
        const y = logo.top + logo.height / 2 - mark.top - mark.height / 2;
        root.style.setProperty(
          "--destination",
          `translate(${x}px,${y}px) scale(${logo.width / mark.width})`,
        );
      }
      root.classList.add("leaving");
      timers.push(window.setTimeout(finish, 1080));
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
        Math.max(0, 3120 - elapsed),
      ),
    );
    timers.push(window.setTimeout(onReady, Math.max(0, 8000 - elapsed)));
    if (ready && motion.matches) finish();
    window.addEventListener("rota-map-ready", onReady);
    window.addEventListener("rota-version", finish);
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
      <img src={`${base}/rota.svg`} alt="" fetchPriority="high" />
      <div className="opening-caption" aria-hidden="true">
        <strong>
          Rota<span>Acessível</span>
        </strong>
        <div className="opening-track" />
      </div>
    </div>
  );
}
