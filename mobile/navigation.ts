import * as Location from "expo-location";
import * as Tasks from "expo-task-manager";
import * as Speech from "expo-speech";
import { setAudioModeAsync } from "expo-audio";
import { File, Paths } from "expo-file-system";
import { Alert, AppState, Vibration } from "react-native";
import { guidanceUpdate, type guidancePlan } from "../src/guidance";
import { track, offRoute, type Point } from "../src/routing";

const TASK = "rota-active-trip-v1";
type Plan = {
  advance?: number;
  haptic?: boolean;
  volume?: number;
  speechRate?: number;
  eco?: boolean;
  id: string;
  voice: boolean;
  path: Point[];
  destination?: Point;
  events: ReturnType<typeof guidancePlan>;
};
type Session = Plan & {
  last?: string;
  remaining?: number;
  checkpoint?: number;
  heard: string[];
  updated: number;
  outside: boolean;
};
type Send = (data: Record<string, unknown>) => void;
let send: Send = () => {};
let session: Session | undefined;
let foreground: Location.LocationSubscription | undefined;
let lastFix: Location.LocationObject | undefined;
let background = false;
let enabled = false;
let serial = Promise.resolve();
const file = () => new File(Paths.cache, "active-route.json");
function save() {
  if (session && background) {
    session.checkpoint = session.remaining;
    file().write(JSON.stringify(session));
  }
}
function notify(status: string, message?: string) {
  if (session) send({ id: session.id, status, message });
}
function speechSettings(plan: Plan) {
  const { volume, speechRate } = plan;
  return {
    volume:
      typeof volume === "number" && volume >= 0 && volume <= 1 ? volume : 1,
    rate:
      typeof speechRate === "number" && speechRate >= 0.6 && speechRate <= 1.6
        ? speechRate
        : 1,
  };
}
function speak(message: string) {
  if (!session?.voice || !message) return;
  try {
    Speech.speak(message, {
      ...speechSettings(session),
      language: "pt-BR",
      useApplicationAudioSession: true,
      onError: () => notify("audio"),
    });
  } catch {
    notify("audio");
  }
}
function usable(fix: Location.LocationObject) {
  const { latitude, longitude, accuracy } = fix.coords;
  return (
    Number.isFinite(fix.timestamp) &&
    fix.timestamp <= Date.now() + 5000 &&
    Number.isFinite(latitude) &&
    Math.abs(latitude) <= 90 &&
    Number.isFinite(longitude) &&
    Math.abs(longitude) <= 180 &&
    (accuracy == null || (Number.isFinite(accuracy) && accuracy >= 0))
  );
}
function position(fix: Location.LocationObject, silent = false) {
  if (
    !session ||
    !enabled ||
    !usable(fix) ||
    (lastFix && fix.timestamp < lastFix.timestamp) ||
    Date.now() - fix.timestamp > 30000 ||
    fix.timestamp < session.updated
  )
    return;
  lastFix = fix;
  const { latitude, longitude } = fix.coords;
  const accuracy = fix.coords.accuracy ?? 9999;
  const point: Point = [latitude, longitude];
  const progress = track(
    session.path,
    point,
    session.destination,
    session.remaining,
  );
  if (accuracy <= 30 && progress.nearest <= 25)
    session.remaining = progress.remaining;
  if (silent) return;
  const heard = new Set(session.heard);
  let hazard = false;
  let message = guidanceUpdate(
    session.path,
    session.events,
    point,
    accuracy,
    heard,
    progress,
    () => {
      hazard = true;
    },
    session.advance,
  );
  if (message && session.haptic) {
    const arrival = heard.has("arrival");
    Vibration.vibrate(
      arrival
        ? [0, 150, 100, 150, 100, 350]
        : hazard || heard.has("mapped-end")
          ? [0, 240, 120, 240]
          : [0, 120],
    );
  }
  const outside = offRoute(session.path, point, accuracy);
  if (outside && !session.outside)
    message = "Você está fora da rota. Confira o trajeto no mapa.";
  if (message === null) {
    session.last = undefined;
    if (!session.outside) void Speech.stop().catch(() => {});
  }
  if (message) {
    session.last = message;
    speak(message);
  }
  if (
    message ||
    outside !== session.outside ||
    (background &&
      session.remaining !== undefined &&
      (session.checkpoint === undefined ||
        Math.abs(session.remaining - session.checkpoint) >= 40))
  ) {
    session.outside = outside;
    session.heard = [...heard];
    save();
  }
  if (AppState.currentState === "active")
    send({
      id: session.id,
      status: "fix",
      position: point,
      accuracy,
      heading: fix.coords.heading,
      speed: fix.coords.speed,
      message,
      remaining: session.remaining,
    });
}
async function unregister() {
  if (await Location.hasStartedLocationUpdatesAsync(TASK))
    await Location.stopLocationUpdatesAsync(TASK);
}
// Expo may launch the task before React mounts. The cache contains no GPS history.
Tasks.defineTask<{ locations: Location.LocationObject[] }>(
  TASK,
  async ({ data, error }) => {
    if (!session) {
      try {
        const stored = file();
        if (stored.exists) {
          const saved: Session = JSON.parse(stored.textSync());
          if (Date.now() - saved.updated < 12 * 3600000) {
            session = saved;
            background = enabled = true;
            await audio();
          }
        }
      } catch {
        session = undefined;
      }
    }
    if (!session || Date.now() - session.updated >= 12 * 3600000) {
      notify("error", "Sessão expirada. Inicie uma nova navegação.");
      await stop();
      return;
    }
    if (error) {
      notify("waiting", "Sinal de GPS indisponível.");
      return;
    }
    const fixes = data?.locations
      ?.filter(usable)
      .sort((a, b) => a.timestamp - b.timestamp);
    fixes?.forEach((fix, i) => position(fix, i < fixes.length - 1));
  },
);
async function audio() {
  await setAudioModeAsync({
    playsInSilentMode: true,
    shouldPlayInBackground: true,
    interruptionMode: "mixWithOthers",
  }).catch(() => notify("audio"));
}
async function stop() {
  enabled = false;
  background = false;
  session = undefined;
  lastFix = undefined;
  foreground?.remove();
  foreground = undefined;
  const stored = file();
  try {
    if (stored.exists) stored.delete();
  } finally {
    await Speech.stop().catch(() => {});
    await unregister();
  }
}
function confirmBackground() {
  return new Promise<boolean>((resolve) =>
    Alert.alert(
      "Navegar com a tela bloqueada?",
      "O Rota Acessível usa sua localização durante a navegação para acompanhar o trajeto e avisar sobre curvas e obstáculos, mesmo em segundo plano. Autorize o acesso sempre nas configurações. Toque em Encerrar para parar.",
      [
        { text: "Só com a tela aberta", onPress: () => resolve(false) },
        { text: "Continuar", onPress: () => resolve(true) },
      ],
      { cancelable: false },
    ),
  );
}
async function start(plan: Plan) {
  await stop();
  if (requested !== plan.id) return;
  session = { ...plan, heard: [], updated: Date.now(), outside: false };
  if (!(await Location.requestForegroundPermissionsAsync()).granted) {
    notify("error", "Permita a localização nas configurações do aplicativo.");
    return;
  }
  if (requested !== plan.id) return;
  const allow = await confirmBackground();
  if (requested !== plan.id) return;
  await audio();
  const options = {
    accuracy: plan.eco
      ? Location.Accuracy.High
      : Location.Accuracy.BestForNavigation,
    distanceInterval: plan.eco ? 6 : 3,
    timeInterval: plan.eco ? 4000 : 2000,
  };
  if (allow) {
    try {
      const permission = await Location.requestBackgroundPermissionsAsync();
      if (requested !== plan.id) return;
      if (permission.granted && (await Tasks.isAvailableAsync())) {
        background = true;
        save();
        await Location.startLocationUpdatesAsync(TASK, {
          ...options,
          activityType: Location.ActivityType.Fitness,
          pausesUpdatesAutomatically: false,
          showsBackgroundLocationIndicator: true,
          foregroundService: {
            notificationTitle: "Rota Acessível",
            notificationBody: "Navegação ativa. Abra o mapa para encerrar.",
            killServiceOnDestroy: true,
          },
        });
      }
    } catch {
      background = false;
      if (file().exists) file().delete();
      await unregister();
    }
  }
  if (requested !== plan.id) return;
  enabled = true;
  if (!background) {
    foreground = await Location.watchPositionAsync(options, position);
    notify("foreground");
  } else notify("ready");
  speak(
    background ? "Navegação iniciada." : "Navegação apenas em primeiro plano.",
  );
}
let requested = "";
function queue(task: () => Promise<void>) {
  serial = serial.then(task).catch(async () => {
    send({
      id: requested,
      status: "error",
      message: "Não foi possível iniciar o GPS. Confira as permissões.",
    });
    await stop().catch(() => {});
  });
}
export function endTrip() {
  requested = "";
  enabled = false;
  queue(stop);
}
export function connect(listener: Send) {
  send = listener;
  const sub = AppState.addEventListener("change", (state) => {
    if (state !== "active" || !enabled) return;
    if (lastFix && Date.now() - lastFix.timestamp < 30000) position(lastFix);
    else notify("waiting", "Atualizando localização…");
  });
  return () => {
    sub.remove();
    send = () => {};
    endTrip();
  };
}
export function command(raw: string) {
  let msg: Plan & { type: string; text?: string };
  try {
    msg = JSON.parse(raw);
  } catch {
    return;
  }
  if (!msg?.id || typeof msg.id !== "string") return;
  if (msg.type === "preview-voice") {
    if (requested || enabled || session || typeof msg.text !== "string") return;
    const text = msg.text.slice(0, 500);
    queue(async () => {
      if (requested || enabled || session) return;
      await Speech.stop().catch(() => {});
      if (text && AppState.currentState === "active")
        Speech.speak(text, { language: "pt-BR", ...speechSettings(msg) });
    });
    return;
  }
  if (
    msg.type === "repeat" &&
    session?.id === msg.id &&
    session.last &&
    enabled
  ) {
    speak(session.last);
    return;
  }
  if (msg.type === "stop" && msg.id === requested) {
    endTrip();
    return;
  }
  if (
    !Array.isArray(msg.path) ||
    msg.path.length < 2 ||
    !Array.isArray(msg.events)
  )
    return;
  const data: Plan = {
    advance: msg.advance,
    haptic: msg.haptic === true,
    volume: msg.volume,
    speechRate: msg.speechRate,
    id: msg.id,
    path: msg.path,
    eco: msg.eco === true,
    destination: msg.destination,
    events: msg.events,
    voice: msg.voice === true,
  };
  if (msg.type === "start") {
    requested = data.id;
    queue(() => start(data));
  } else if (msg.type === "update" && data.id === requested) {
    queue(async () => {
      if (!session || session.id !== data.id) return;
      const changed =
        JSON.stringify(data.path) !== JSON.stringify(session.path) ||
        JSON.stringify(data.destination) !==
          JSON.stringify(session.destination);
      if (changed || !data.voice) await Speech.stop();
      if (changed) {
        session.remaining = undefined;
        session.checkpoint = undefined;
        session.last = undefined;
        session.heard = [];
        session.outside = false;
      }
      Object.assign(session, data);
      save();
    });
  }
}
