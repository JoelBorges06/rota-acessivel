import { useEffect, useLayoutEffect, useState, useRef, useMemo } from "react";
import { guidancePlan, guidanceUpdate } from "../../src/guidance";
import type { Route, Obstacle } from "../../src/routing";
import ml from "maplibre-gl";
import {
  navigationProgress,
  deviationMonitor,
  offRoute,
  type Point,
} from "../../src/routing";

type Fix = { position: Point; accuracy: number };
export default function Navigation({
  map,
  route,
  items,
  reroute,
  following,
}: {
  map: ml.Map;
  route: Route;
  items: Obstacle[];
  reroute?: (origin: Point, signal: AbortSignal) => Promise<void>;
  following: { current: boolean };
}) {
  const path = route.path;
  const events = useMemo(() => guidancePlan(route, items), [route, items]);
  const spoken = useRef(new Set<string>());
  const [voice, setVoice] = useState(true);
  const [caption, setCaption] = useState("");
  const [audioError, setAudioError] = useState(false);
  const utterance = useRef<SpeechSynthesisUtterance | null>(null);
  function silence() {
    if (!utterance.current) return;
    utterance.current = null;
    window.speechSynthesis?.cancel();
  }
  function speak(text: string) {
    // Queue advance notices. Immediate turns and arrival supersede old prompts.
    if (text.includes("Agora,") || text.includes("chegou ao destino")) silence();
    try {
      const audio = new SpeechSynthesisUtterance(text);
      audio.lang = "pt-BR";
      audio.rate = 1;
      utterance.current = audio;
      audio.onend = () => {
        if (utterance.current === audio) utterance.current = null;
      };
      audio.onerror = () => {
        if (utterance.current === audio) {
          utterance.current = null;
          setAudioError(true);
        }
      };
      window.speechSynthesis.speak(audio);
    } catch {
      utterance.current = null;
      setAudioError(true);
    }
  }
  const [active, setActive] = useState(false);
  const [routing, setRouting] = useState("");
  const latest = useRef({ path, reroute });
  useLayoutEffect(() => {
    latest.current = { path, reroute };
  }, [path, reroute]);
  useLayoutEffect(() => {
    following.current = active;
    return () => {
      following.current = false;
    };
  }, [active, following]);
  const [fix, setFix] = useState<Fix | null>(null);
  const [follow, setFollow] = useState(true);
  const [notice, setNotice] = useState("");
  const marker = useRef<ml.Marker | null>(null);
  useLayoutEffect(() => {
    spoken.current.clear();
    setCaption("");
    if (active) return silence;
  }, [active, path]);
  useEffect(() => {
    if (!active) return;
    if (!fix) {
      setCaption("");
      return;
    }
    const text = guidanceUpdate(
      path,
      events,
      fix.position,
      fix.accuracy,
      spoken.current,
    );
    if (text === null) {
      silence();
      setCaption("");
      return;
    }
    if (text) {
      setCaption(text);
      if (voice) speak(text);
    }
  }, [active, fix, path, events, voice]);
  useEffect(() => {
    if (!caption) return;
    const timer = window.setTimeout(() => setCaption(""), 9000);
    return () => window.clearTimeout(timer);
  }, [caption]);
  useLayoutEffect(() => {
    if (!active) return;
    let live = true;
    let id: number | undefined;
    let stale: number | undefined;
    const pause = () => setFollow(false);
    const check = deviationMonitor();
    let pending: AbortController | undefined;
    function cancel() {
      pending?.abort();
      pending = undefined;
      check(false, Date.now());
      setRouting("");
    }
    const stop = () => {
      cancel();
      setActive(false);
    };
    function update(position: Point, accuracy: number) {
      const { path, reroute } = latest.current;
      if (!reroute || !offRoute(path, position, accuracy)) {
        cancel();
        return;
      }
      if (pending || !check(true, Date.now())) return;
      const request = new AbortController();
      pending = request;
      setRouting("Desvio confirmado. Recalculando…");
      reroute(position, request.signal)
        .then(() => {
          if (live && !request.signal.aborted) setRouting("Rota atualizada.");
        })
        .catch(() => {
          if (live && !request.signal.aborted)
            setRouting("Falha no recálculo. Mantivemos a rota anterior.");
        })
        .finally(() => {
          if (pending === request) pending = undefined;
        });
    }
    map.on("dragstart", pause);
    window.addEventListener("pagehide", stop);
    function unavailable(message: string) {
      if (!live) return;
      silence();
      cancel();
      setFix(null);
      setNotice(message);
    }
    try {
      id = navigator.geolocation.watchPosition(
        ({ coords }) => {
          if (!live) return;
          update([coords.latitude, coords.longitude], coords.accuracy);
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
      pending?.abort();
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
    setRouting("");
    setAudioError(false);
    if (voice) speak("Navegação iniciada.");
    setActive(true);
  }
  function finish() {
    setActive(false);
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
      {active && routing && <div role="status">{routing}</div>}
      {active && caption && (
        <div
          className="nav-caption"
          aria-live={voice && !audioError ? "off" : "polite"}
        >
          {caption}
        </div>
      )}
      {active && audioError && voice && (
        <div role="status">
          Voz indisponível. Confira as orientações na tela.
        </div>
      )}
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
          <div className="flex flex-wrap gap-2">
            <button
              aria-label="Orientações por voz"
              aria-pressed={voice}
              onClick={() => {
                if (voice) silence();
                else {
                  setAudioError(false);
                  speak(caption || "Voz ativada.");
                }
                setVoice(!voice);
              }}
            >
              {voice ? "Silenciar" : "Ativar voz"}
            </button>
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
