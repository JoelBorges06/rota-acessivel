import { minutes, quality } from "./trips";
import Icon from "./planner-icon";
import "./navigation.css";
import { rememberFix } from "./location";
import { useEffect, useLayoutEffect, useState, useRef, useMemo } from "react";
import { guidancePlan, guidanceUpdate } from "../../src/guidance";
import type { Route, Obstacle } from "../../src/routing";
import ml from "maplibre-gl";
import { mobileBridge, type MobileUpdate } from "./mobile-navigation";
import {
  track,
  playback,
  navigationBearing,
  navigationProgress,
  deviationMonitor,
  offRoute,
  type Point,
} from "../../src/routing";

type Fix = {
  bearing: number | null;
  progress: ReturnType<typeof track>;
  path: Point[];
  position: Point;
  accuracy: number;
};
export default function Navigation({
  speed,
  eco,
  map,
  route,
  destination,
  items,
  checking,
  reroute,
  following,
}: {
  speed: number;
  map: ml.Map;
  eco: boolean;
  route: Route;
  destination: Point;
  items: Obstacle[];
  checking: boolean;
  reroute?: (origin: Point, signal: AbortSignal) => Promise<void>;
  following: { current: boolean };
}) {
  const path = route.path;
  const events = useMemo(() => guidancePlan(route, items), [route, items]);
  const spoken = useRef(new Set<string>());
  const [last, remember] = useState("");
  const [voice, setVoice] = useState(true);
  const nativeId = useRef("");
  const [background, setBackground] = useState<boolean | null>(null);
  const [caption, setCaption] = useState("");
  const [audioError, setAudioError] = useState(false);
  const [simulation, setSimulation] = useState(false);
  const [paused, setPaused] = useState(false);
  const [rate, setRate] = useState(4);
  const [meters, setMeters] = useState(0);
  const sample = useMemo(
    () => (simulation ? playback(path, destination) : null),
    [simulation, path, destination],
  );
  function previewVoice(text: string) {
    const bridge = mobileBridge();
    if (
      !simulation ||
      !bridge ||
      !(window as Window & { rotaPreviewVoice?: boolean }).rotaPreviewVoice
    )
      return false;
    bridge.postMessage(
      JSON.stringify({ type: "preview-voice", id: "preview", text }),
    );
    return true;
  }
  const utterance = useRef<SpeechSynthesisUtterance | null>(null);
  function silence() {
    if (previewVoice("")) return;
    if (!utterance.current) return;
    utterance.current = null;
    window.speechSynthesis?.cancel();
  }
  function speak(text: string) {
    if (simulation ? previewVoice(text) : mobileBridge()) return;
    if (simulation) silence();
    // Queue advance notices. Immediate turns and arrival supersede old prompts.
    if (text.includes("Agora,") || text.includes("chegou ao destino"))
      silence();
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
  const latest = useRef({ path, reroute, destination });
  useLayoutEffect(() => {
    latest.current = { path, reroute, destination };
  }, [path, reroute, destination]);
  useLayoutEffect(() => {
    following.current = active;
    map.resize();
    // The planning sidebar disappears without a window resize.
    const sidebar = map
      .getContainer()
      .closest(".planner")
      ?.querySelector("aside");
    map.setPadding({
      left:
        !active && sidebar && matchMedia("(min-width: 900px)").matches
          ? Math.round(sidebar.getBoundingClientRect().right)
          : 0,
    });
    return () => {
      if (active) map.jumpTo({ pitch: 0, bearing: 0 });
      following.current = false;
    };
  }, [active, following, map]);
  const [realFix, setFix] = useState<Fix | null>(null);
  const fix = useMemo(
    () => (sample ? { ...sample(meters), path, accuracy: 0 } : realFix),
    [sample, meters, path, realFix],
  );
  const total = sample && fix ? fix.progress.total : 0;
  const ended = simulation && meters >= total;
  function seek(value: number) {
    silence();
    spoken.current.clear();
    setCaption("");
    remember("");
    setMeters(value);
    setFollow(true);
  }
  useEffect(() => {
    if (!simulation || paused || ended) return;
    let lastTime = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      const elapsed = Math.min(1000, now - lastTime);
      lastTime = now;
      setMeters((m) => Math.min(total, m + (elapsed * speed * rate) / 3600));
    }, 400);
    const hide = () => {
      if (document.hidden) {
        setPaused(true);
        silence();
      }
    };
    document.addEventListener("visibilitychange", hide);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", hide);
    };
  }, [simulation, paused, ended, total, speed, rate]);
  const [follow, setFollow] = useState(true);
  const [notice, setNotice] = useState("");
  const marker = useRef<ml.Marker | null>(null);
  useLayoutEffect(() => {
    spoken.current.clear();
    remember("");
    setCaption("");
    if (active) return silence;
  }, [active, path]);
  useEffect(() => {
    if (!active) return;
    if (simulation ? paused : mobileBridge()) return;
    if (!fix || fix.path !== path) {
      setCaption("");
      return;
    }
    const text = guidanceUpdate(
      path,
      events,
      fix.position,
      fix.accuracy,
      spoken.current,
      fix.progress,
      simulation ? setCaption : undefined,
    );
    if (text === null) {
      silence();
      remember("");
      setCaption("");
      return;
    }
    if (text) {
      if (
        !simulation ||
        spoken.current.has("arrival") ||
        spoken.current.has("mapped-end")
      )
        setCaption(text);
      remember(text);
      if (voice) speak(text);
    }
  }, [active, fix, path, events, voice, simulation, paused]);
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
    const manualRotation = (event: { originalEvent?: unknown }) => {
      if (event.originalEvent) pause();
    };
    map.on("rotatestart", manualRotation);
    if (simulation) {
      map.on("dragstart", pause);
      return () => {
        map.off("dragstart", pause);
        map.off("rotatestart", manualRotation);
      };
    }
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
      map.resetNorth({ duration: 350 });
      setActive(false);
    };
    let bearing: number | null = null;
    let bearingPath = latest.current.path;
    let cursor: { path: Point[]; remaining: number } | undefined;
    function update(
      position: Point,
      accuracy: number,
      motion: Pick<MobileUpdate, "heading" | "speed" | "message">,
      nativeRemaining?: number,
    ) {
      if (
        !Array.isArray(position) ||
        position.length !== 2 ||
        !position.every(Number.isFinite) ||
        Math.abs(position[0]) > 90 ||
        Math.abs(position[1]) > 180 ||
        !Number.isFinite(accuracy) ||
        accuracy < 0
      ) {
        unavailable("Posição inválida. Aguardando GPS…");
        return;
      }
      setNotice("");
      window.clearTimeout(stale);
      stale = window.setTimeout(
        () => unavailable("Sem atualização recente. Aguardando sinal…"),
        60000,
      );
      rememberFix(position);
      const { path, reroute, destination } = latest.current;
      const progress = track(
        path,
        position,
        destination,
        nativeRemaining ??
          (cursor?.path === path ? cursor.remaining : undefined),
      );
      if (accuracy <= 30 && progress.nearest <= 25)
        cursor = { path, remaining: progress.remaining };
      bearing = navigationBearing(
        path,
        progress,
        accuracy,
        motion,
        path === bearingPath ? bearing : null,
      );
      bearingPath = path;
      setFix({ position, accuracy, progress, path, bearing });
      if (accuracy > 30 || progress.nearest > 25) {
        remember("");
        setCaption("");
      }
      if (motion.message) {
        setCaption(motion.message);
        remember(motion.message);
      }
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
      window.clearTimeout(stale);
      setCaption("");
      remember("");
      silence();
      cancel();
      bearing = null;
      setFix(null);
      setNotice(message);
    }
    const bridge = mobileBridge();
    if (bridge) {
      const session = crypto.randomUUID();
      nativeId.current = session;
      setBackground(null);
      const receive = (event: Event) => {
        const data = (event as CustomEvent<MobileUpdate>).detail;
        if (!live || data?.id !== session) return;
        if (data.status === "error") {
          unavailable(data.message || "Não foi possível iniciar o GPS.");
          stop();
        } else if (data.status === "waiting") {
          unavailable(data.message || "Aguardando GPS…");
        } else if (data.status === "ready" || data.status === "foreground") {
          setBackground(data.status === "ready");
          setNotice("Aguardando localização…");
        } else if (data.status === "audio") {
          setAudioError(true);
        } else if (data.position && data.accuracy !== undefined) {
          update(data.position, data.accuracy, data, data.remaining);
        }
      };
      window.addEventListener("rota-position", receive);
      bridge.postMessage(
        JSON.stringify({
          type: "start",
          eco,
          id: session,
          path: latest.current.path,
          destination: latest.current.destination,
          events,
          voice,
        }),
      );
      return () => {
        live = false;
        pending?.abort();
        window.clearTimeout(stale);
        window.removeEventListener("rota-position", receive);
        map.off("dragstart", pause);
        map.off("rotatestart", manualRotation);
        window.removeEventListener("pagehide", stop);
        bridge.postMessage(JSON.stringify({ type: "stop", id: session }));
        nativeId.current = "";
      };
    }
    try {
      id = navigator.geolocation.watchPosition(
        ({ coords }) => {
          if (!live) return;
          update([coords.latitude, coords.longitude], coords.accuracy, coords);
        },
        (error) => {
          if (!live) return;
          if (error.code === 1) {
            unavailable("Permita a localização no navegador para iniciar.");
            stop();
          } else unavailable("Sinal indisponível. Tentando novamente…");
        },
        {
          enableHighAccuracy: !eco,
          timeout: 15000,
          maximumAge: eco ? 4000 : 0,
        },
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
      map.off("rotatestart", manualRotation);
      window.removeEventListener("pagehide", stop);
    };
  }, [active, map, simulation]);
  useEffect(() => {
    if (active && nativeId.current)
      mobileBridge()?.postMessage(
        JSON.stringify({
          type: "update",
          id: nativeId.current,
          path,
          destination,
          events,
          voice,
        }),
      );
  }, [active, path, destination, events, voice]);

  useEffect(() => {
    if (!active) return;
    const dot = document.createElement("span");
    dot.className = "live-position";
    dot.setAttribute("role", "img");
    dot.setAttribute("aria-label", "Sua posição atual");
    marker.current = new ml.Marker({
      element: dot,
      rotationAlignment: "viewport",
      pitchAlignment: "viewport",
    });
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
    const bearing = fix.path === path ? fix.bearing : null;
    const element = pin.getElement();
    element.classList.toggle("directional", bearing !== null);
    element.classList.toggle("eco", eco);
    element.setAttribute(
      "aria-label",
      simulation
        ? "Posição simulada"
        : bearing === null
          ? "Sua posição atual"
          : "Sua posição atual e direção de navegação",
    );
    pin.setRotationAlignment(follow ? "viewport" : "map");
    pin.setRotation(follow ? 0 : (bearing ?? 0));
    pin.setLngLat([lon, lat]);
    if (!pin.getElement().isConnected) pin.addTo(map);
    if (follow)
      map.easeTo({
        center: [lon, lat],
        bearing: bearing ?? map.getBearing(),
        zoom: Math.max(17, map.getZoom()),
        pitch: eco ? 0 : 42,
        offset: [
          0,
          Math.max(0, (map.getContainer().clientHeight - 530) * 0.27),
        ],
        duration: 350,
      });
  }, [map, active, fix, follow, path, eco, simulation]);

  function simulate() {
    setFix(null);
    setMeters(0);
    setRate(4);
    setPaused(false);
    setAudioError(false);
    setBackground(null);
    setNotice("");
    setRouting("");
    setFollow(true);
    setSimulation(true);
    setActive(true);
  }

  function start() {
    if (
      !mobileBridge() &&
      (!window.isSecureContext || !navigator.geolocation)
    ) {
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
    setSimulation(false);
    setFix(null);
  }
  const wasActive = useRef(false);
  useLayoutEffect(() => {
    const ended = wasActive.current && !active;
    wasActive.current = active;
    if (!ended) return;
    const bounds = new ml.LngLatBounds();
    path.forEach(([lat, lon]) => bounds.extend([lon, lat]));
    map.fitBounds(bounds, {
      bearing: 0,
      pitch: 0,
      padding: { top: 76, left: 36, right: 52, bottom: 94 },
      maxZoom: 17,
      duration: 350,
    });
  }, [active, map, path]);
  const progress = fix?.path === path ? fix.progress : null;
  const reliable =
    progress && fix && fix.accuracy <= 30 && progress.nearest <= 25;
  const remaining = reliable ? progress.remaining : null;
  const arrived =
    reliable &&
    progress.remaining <= 12 &&
    progress.direct <= 12 &&
    fix.accuracy <= 15 &&
    progress.nearest <= 12;
  const next =
    reliable && !arrived
      ? route.turns?.find((t) => t.at >= progress.at - 4)
      : null;
  const gap = next && progress ? Math.max(0, next.at - progress.at) : null;
  const eta =
    remaining === null ? null : arrived ? 0 : minutes(remaining, speed);
  const seconds = Math.ceil(
    (Math.max(0, total - meters) * 3.6) / (speed * rate),
  );
  const distance = (m: number) =>
    m >= 1000
      ? (m / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + " km"
      : Math.round(m) + " m";
  const instruction =
    notice ||
    (!fix
      ? "Buscando localização…"
      : !progress
        ? "Atualizando rota…"
        : !reliable
          ? fix.accuracy > 30
            ? "GPS impreciso"
            : "Fora da rota"
          : arrived
            ? "Você chegou ao destino"
            : next?.instruction ||
              (progress.remaining <= 20
                ? navigationProgress(path, fix.position, fix.accuracy, progress)
                : "Siga pela rota"));
  const symbol = !reliable
    ? "gps"
    : arrived
      ? "check"
      : instruction.includes("direita")
        ? "right"
        : instruction.includes("esquerda")
          ? "left"
          : instruction.includes("retorno")
            ? "uturn"
            : instruction.includes("rotatória")
              ? "repeat"
              : next || progress.remaining <= 20
                ? "pin"
                : "straight";
  return (
    <section className={active ? "drive" : "nav-panel"} aria-label="Navegação">
      {!active && (
        <button
          className="primary"
          disabled={checking}
          aria-describedby="access-report"
          onClick={start}
        >
          <Icon name="route" />
          {checking ? "Verificando rota…" : "Iniciar navegação"}
        </button>
      )}
      {!active && notice && <div role="status">{notice}</div>}
      {!active && (
        <button
          className="simulate-start"
          disabled={checking || path.length < 2}
          onClick={simulate}
        >
          <Icon name="play" />
          Simular navegação
        </button>
      )}
      {active && (
        <>
          <div className="drive-top">
            {simulation && (
              <div className="simulation-label" role="status">
                {ended
                  ? "Simulação concluída"
                  : paused
                    ? "Simulação pausada"
                    : "Simulação"}{" "}
                · sem GPS
              </div>
            )}
            <div className="maneuver">
              <span className="direction">
                <Icon name={symbol} />
              </span>
              <div>
                <strong>
                  {gap === null
                    ? instruction
                    : gap <= 9
                      ? "Agora"
                      : distance(gap)}
                </strong>
                {gap !== null && (
                  <div aria-live={voice && !audioError ? "off" : "polite"}>
                    {instruction}
                  </div>
                )}
                {next?.street && <small>{next.street}</small>}
              </div>
            </div>
            <div role="status">{routing}</div>
            {caption && (
              <div
                className="drive-warning"
                aria-live={voice && !audioError ? "off" : "polite"}
              >
                <Icon name="info" />
                <span>{caption}</span>
              </div>
            )}
            {audioError && voice && (
              <div role="status">
                Voz indisponível. Confira as orientações na tela.
              </div>
            )}
          </div>
          {!follow && fix && (
            <button
              onClick={() => setFollow(true)}
              aria-label="Recentrar"
              title="Recentrar"
              className="recenter"
            >
              <Icon name="gps" />
            </button>
          )}
          <div className="drive-bottom">
            <div className="drive-summary">
              <div>
                <strong>
                  {eta === null
                    ? "Rota Acessível"
                    : arrived
                      ? "Chegada"
                      : eta + " min"}
                </strong>
                {remaining !== null && !arrived && (
                  <span className="remaining">{distance(remaining)}</span>
                )}
                {simulation ? (
                  <small>
                    {ended
                      ? "Fim do percurso"
                      : `Simulação restante · ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`}
                  </small>
                ) : eta !== null && !arrived ? (
                  <small>
                    Chegada prevista às{" "}
                    {new Date(Date.now() + eta * 60000).toLocaleTimeString(
                      "pt-BR",
                      { hour: "2-digit", minute: "2-digit" },
                    )}
                  </small>
                ) : null}
              </div>
              <button
                onClick={finish}
                aria-label={
                  simulation ? "Encerrar simulação" : "Encerrar navegação"
                }
              >
                Encerrar
              </button>
            </div>
            {simulation && (
              <input
                type="range"
                aria-label="Progresso da simulação"
                min={0}
                max={total}
                step="any"
                value={Math.min(meters, total)}
                aria-valuetext={distance(meters) + " de " + distance(total)}
                onChange={(e) => seek(Number(e.target.value))}
              />
            )}

            {!simulation && (
              <div className="trip-progress">
                {reliable && progress.total > 0 && (
                  <progress
                    aria-label="Progresso do trajeto"
                    value={arrived ? progress.total : progress.at}
                    max={progress.total}
                  />
                )}
                {fix && (
                  <small>
                    GPS {quality(fix.accuracy)} · ±{Math.ceil(fix.accuracy)} m
                    {background !== null &&
                      (background
                        ? " · Funciona com tela bloqueada"
                        : " · Mantenha a tela aberta")}
                  </small>
                )}
              </div>
            )}
            <div className="drive-tools">
              {simulation && (
                <>
                  <button
                    className="playback-button"
                    onClick={() => {
                      if (ended) {
                        seek(0);
                        setPaused(false);
                        return;
                      }
                      if (!paused) silence();
                      setPaused(!paused);
                    }}
                  >
                    <Icon name={ended ? "repeat" : paused ? "play" : "pause"} />
                    {ended ? "Reiniciar" : paused ? "Retomar" : "Pausar"}
                  </button>
                  <select
                    aria-label="Velocidade da simulação"
                    value={rate}
                    onChange={(e) => setRate(Number(e.target.value))}
                  >
                    {[1, 4, 10, 20].map((n) => (
                      <option key={n} value={n}>
                        {n}×
                      </option>
                    ))}
                  </select>
                </>
              )}
              <button
                aria-label={
                  voice ? "Silenciar orientações por voz" : "Ativar voz"
                }
                title={voice ? "Silenciar" : "Ativar voz"}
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
                <Icon name={voice ? "sound" : "quiet"} />
                {!simulation && (voice ? "Silenciar" : "Ativar voz")}
              </button>

              <button
                aria-label="Repetir orientação"
                title="Repetir orientação"
                disabled={!voice || !last}
                onClick={() => {
                  setCaption(last);
                  if (nativeId.current)
                    mobileBridge()?.postMessage(
                      JSON.stringify({
                        type: "repeat",
                        id: nativeId.current,
                      }),
                    );
                  else {
                    silence();
                    speak(last);
                  }
                }}
              >
                <Icon name="repeat" />
              </button>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
