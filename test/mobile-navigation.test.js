const test = require("node:test");
const assert = require("node:assert/strict");
const ts = require("typescript");
const fs = require("node:fs");
const code = ts.transpileModule(
  fs.readFileSync("mobile/navigation.ts", "utf8"),
  {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  },
).outputText;
const trips = {};
const planner = ts.transpileModule(
  fs.readFileSync("web/app/trips.tsx", "utf8"),
  {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
    },
  },
).outputText;
new Function("exports", "require", planner)(trips, (name) =>
  name === "./mobile-navigation" ? {} : require(name),
);
test("Elevação parcial mantém a opção medida e exclui a desconhecida do limite", async () => {
  const routing = require("../src/routing");
  const code = ts.transpileModule(
    fs.readFileSync("web/app/elevation.ts", "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    },
  ).outputText;
  const api = {};
  let missing = true;
  const pixels = new Uint8ClampedArray(256 * 256 * 4);
  for (let i = 0; i < pixels.length; i += 4) {
    pixels[i] = 128;
    pixels[i + 3] = 255;
  }
  const canvas = {
    getContext: () => ({
      drawImage() {},
      getImageData: () => ({ data: pixels }),
    }),
  };
  new Function(
    "exports",
    "require",
    "fetch",
    "createImageBitmap",
    "document",
    code,
  )(
    api,
    () => routing,
    async (url) => ({
      ok: !missing || !url.includes("/2049/"),
      blob: async () => ({}),
    }),
    async () => ({ width: 256, height: 256, close() {} }),
    { createElement: () => canvas },
  );
  const routes = [0.04, 0.12].map((lon) => ({
    m: 222,
    min: 4,
    path: [
      [0.04, lon],
      [0.042, lon],
    ],
  }));
  const ctrl = new AbortController();
  const first = await api.measure(routes, ctrl.signal);
  assert.equal(first.incomplete, true);
  assert.equal(first.measured[1].terrain, null);
  assert.equal(routing.rank(first.measured, [], [], 2).length, 1);
  missing = false;
  const second = await api.measure(routes, ctrl.signal);
  assert.equal(second.incomplete, false);
  assert.equal(routing.rank(second.measured, [], [], 2).length, 2);
  ctrl.abort();
  await assert.rejects(api.measure(routes, ctrl.signal), {
    name: "AbortError",
  });
});
test("Ritmo e qualidade do GPS respeitam os limites", () => {
  assert.equal(trips.minutes(1000, 4), 15);
  assert.equal(trips.minutes(1000, 2), 30);
  assert.deepEqual([15, 16, 30, 31].map(trips.quality), [
    "Bom",
    "Regular",
    "Regular",
    "Ruim",
  ]);
});
test("Links de trajeto preservam pontos e recusam números inválidos", () => {
  assert.deepEqual(trips.parseTrip("#trajeto=-13,-38,-12,-37"), [
    [-13, -38],
    [-12, -37],
  ]);
  for (const value of ["1,2,3,", "91,0,0,0", "0,NaN,0,0", "0,0,0,181", "1,2,3"])
    assert.equal(trips.parseTrip("#trajeto=" + value), undefined);
});
const flush = () => new Promise((resolve) => setImmediate(resolve));

function gpsDevice(permission, enabled = true) {
  const gps = ts.transpileModule(fs.readFileSync("mobile/gps.ts", "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const calls = [];
  const mock = {
    Accuracy: { High: "high", Balanced: "balanced" },
    getForegroundPermissionsAsync: async () => permission,
    requestForegroundPermissionsAsync: async () => {
      calls.push("request");
      return { granted: true };
    },
    hasServicesEnabledAsync: async () => enabled,
    getCurrentPositionAsync: async ({ accuracy }) => {
      calls.push(accuracy);
      if (accuracy === "high") throw Error("No fix");
      return { coords: { latitude: -13, longitude: -38.5, accuracy: 70 } };
    },
  };
  const api = {};
  new Function("require", "exports", gps)(() => mock, api);
  return { calls, locate: api.locateDevice };
}

test("WebView encaminha o toque ao GPS com origem Android ou URL completa", async () => {
  const origin = "https://rotaacessivel.vercel.app";
  const app = gpsDevice({ granted: false, canAskAgain: true });
  const source = ts.transpileModule(fs.readFileSync("mobile/App.tsx", "utf8"), {
    fileName: "App.tsx",
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.React,
    },
  }).outputText;
  let receive;
  const web = Symbol("WebView");
  const react = {
    useCallback: (fn) => fn,
    useState: (value) => [value, () => {}],
    createElement(type, props) {
      if (type === web) receive = props.onMessage;
    },
  };
  const modules = {
    react: {
      default: react,
      useRef: () => ({ current: null }),
      useEffect: () => {},
    },
    "react-native-webview": { WebView: web },
    "./gps": { locateDevice: app.locate },
  };
  const api = {};
  new Function("require", "exports", "process", source)(
    (name) => modules[name] || {},
    api,
    { env: { EXPO_PUBLIC_WEB_URL: origin + "/" } },
  );
  api.default();
  const tap = (url) =>
    receive({
      nativeEvent: {
        url,
        data: "location:00000000-0000-4000-8000-000000000001",
      },
    });
  for (const url of [undefined, "https://outro.example", origin + ".example/"])
    tap(url);
  await flush();
  assert.deepEqual(app.calls, []);
  for (const url of [origin, origin + "/", origin + "/?app=1"]) {
    tap(url);
    await flush();
    assert.deepEqual(app.calls.splice(0), ["request", "high", "balanced"]);
  }
});

test("GPS solicita permissão só no toque e tenta precisão equilibrada", async () => {
  const app = gpsDevice({ granted: false, canAskAgain: true });
  assert.deepEqual(await app.locate(false), { error: "denied" });
  assert.deepEqual(app.calls, []);
  assert.equal((await app.locate(true)).coords.accuracy, 70);
  assert.deepEqual(app.calls, ["request", "high", "balanced"]);
});

test("GPS separa permissão bloqueada de localização desligada", async () => {
  const blocked = gpsDevice({ granted: false, canAskAgain: false });
  assert.deepEqual(await blocked.locate(true), { error: "blocked" });
  assert.deepEqual(blocked.calls, []);
  const disabled = gpsDevice({ granted: true }, false);
  assert.deepEqual(await disabled.locate(true), { error: "disabled" });
  assert.deepEqual(disabled.calls, []);
});

function device(allowed = true) {
  const vibrations = [];
  let task,
    listener,
    registered = false,
    saved = null,
    foreground = false;
  const settings = [],
    spoken = [],
    messages = [];
  const state = {
    currentState: "active",
    addEventListener: (_, cb) => {
      listener = cb;
      return { remove() {} };
    },
  };
  const mocks = {
    "react-native": {
      Vibration: { vibrate: (pattern) => vibrations.push(pattern) },
      AppState: state,
      Alert: { alert: (_, __, actions) => actions[1].onPress() },
    },
    "expo-file-system": {
      Paths: { cache: "" },
      File: class {
        get exists() {
          return !!saved;
        }
        write(s) {
          saved = s;
        }
        textSync() {
          return saved;
        }
        delete() {
          saved = null;
        }
      },
    },
    "expo-location": {
      Accuracy: { BestForNavigation: 6 },
      ActivityType: { Fitness: 3 },
      requestForegroundPermissionsAsync: async () => ({ granted: true }),
      requestBackgroundPermissionsAsync: async () => ({ granted: allowed }),
      hasStartedLocationUpdatesAsync: async () => registered,
      startLocationUpdatesAsync: async () => {
        registered = true;
      },
      stopLocationUpdatesAsync: async () => {
        registered = false;
      },
      watchPositionAsync: async () => {
        foreground = true;
        return {
          remove() {
            foreground = false;
          },
        };
      },
    },
    "expo-audio": { setAudioModeAsync: async () => {} },
    "expo-speech": {
      speak: (s, options) => {
        spoken.push(s);
        settings.push(options);
      },
      stop: async () => {},
    },
    "expo-task-manager": {
      defineTask: (_, cb) => (task = cb),
      isAvailableAsync: async () => true,
    },
    "../src/routing": require("../src/routing"),
    "../src/guidance": require("../src/guidance"),
  };
  const api = {};
  new Function("require", "exports", code)((name) => mocks[name], api);
  api.connect((m) => messages.push(m));
  const command = async (type, voice = true, destination, preferences = {}) => {
    api.command(
      JSON.stringify({
        type,
        id: "trip",
        ...preferences,
        destination,
        path: [
          [0, 0],
          [0, 0.01],
        ],
        events: preferences.events ?? [
          { at: 100, text: "Vire à direita", turn: true },
        ],
        voice,
      }),
    );
    await flush();
  };
  return {
    spoken,
    vibrations,
    settings,
    messages,
    preview: async (text) => {
      api.command(
        JSON.stringify({ type: "preview-voice", id: "preview", text }),
      );
      await flush();
    },
    command,
    status: () => [registered, foreground, !!saved],
    change: (s) => {
      state.currentState = s;
      listener(s);
    },
    fix: (longitude, timestamp = Date.now()) =>
      task({
        data: {
          locations: [
            {
              timestamp,
              coords: {
                latitude: 0,
                longitude,
                accuracy: 5,
                heading: 90,
                speed: 1.2,
              },
            },
          ],
        },
      }),
  };
}
test("Android usa volume e ritmo por orientação e recusa valores fora da faixa", async () => {
  const d = device();
  await d.command("start", true, undefined, { volume: 0.35, speechRate: 0.8 });
  assert.equal(d.settings.at(-1).volume, 0.35);
  assert.equal(d.settings.at(-1).rate, 0.8);
  await d.command("update", true, undefined, { volume: 12, speechRate: -1 });
  await d.fix(0.0007);
  assert.equal(d.settings.at(-1).volume, 1);
  assert.equal(d.settings.at(-1).rate, 1);
  await d.command("stop");
});
test("Simulação fala sem iniciar GPS ou interferir na navegação real", async () => {
  const d = device();
  await d.preview("Vire à esquerda");
  assert.deepEqual(d.spoken, ["Vire à esquerda"]);
  assert.deepEqual(d.status(), [false, false, false]);
  await d.command("start");
  const n = d.spoken.length;
  await d.preview("Teste");
  assert.equal(d.spoken.length, n);
});
test("Android repete a última instrução apenas na sessão ativa com voz", async () => {
  const d = device();
  await d.command("start");
  await d.fix(0.0007);
  const n = d.spoken.length;
  await d.command("repeat");
  assert.equal(d.spoken.length, n + 1);
  assert.match(d.spoken.at(-1), /direita/);
  await d.command("update", false);
  await d.command("repeat");
  assert.equal(d.spoken.length, n + 1);
  await d.command("stop");
});
test("Android descarta posições atrasadas e coordenadas inválidas", async () => {
  const d = device();
  await d.command("start");
  const now = Date.now();
  await d.fix(0.0007, now + 1);
  const n = d.messages.length;
  await d.fix(0.0001, now);
  await d.fix(NaN, now + 2);
  await d.fix(181, now + 3);
  assert.equal(d.messages.length, n);
  await d.fix(0.001, now + 4);
  assert.deepEqual(d.messages.at(-1).position, [0, 0.001]);
  await d.command("stop");
});
test("Android respeita o destino original mesmo em segundo plano", async () => {
  const d = device();
  await d.command("start", true, [0, 0.011]);
  d.change("background");
  await d.fix(0.01);
  assert.match(d.spoken.at(-1), /Fim da rota mapeada/);
  await d.command("stop");
});
test("Tela bloqueada: fala sem WebView, respeita silêncio e recupera a posição ao voltar", async () => {
  const d = device();
  await d.command("start");
  assert.deepEqual(d.status(), [true, false, true]);
  d.change("background");
  await d.fix(0.0007);
  assert.match(d.spoken.at(-1), /direita/);
  assert.equal(d.messages.at(-1).status, "ready");
  await d.command("update", false);
  await d.fix(0.00088);
  assert.equal(d.spoken.length, 2);
  d.change("active");
  assert.deepEqual(d.messages.at(-1).position, [0, 0.00088]);
  assert.equal(d.messages.at(-1).heading, 90);
  assert.equal(d.messages.at(-1).speed, 1.2);
  await d.command("stop");
  assert.deepEqual(d.status(), [false, false, false]);
});
test("Permissão de segundo plano negada mantém somente GPS em primeiro plano", async () => {
  const d = device(false);
  await d.command("start");
  assert.deepEqual(d.status(), [false, true, false]);
  assert.equal(d.messages.at(-1).status, "foreground");
  await d.command("stop");
  assert.deepEqual(d.status(), [false, false, false]);
});

test("Android distingue curva, barreira antecipada e chegada sem voz", async () => {
  const d = device();
  await d.command("start", false, undefined, {
    haptic: true,
    advance: 75,
    events: [
      { at: 70, text: "Escada" },
      { at: 110, turn: true, text: "Vire" },
    ],
  });
  await d.fix(0);
  await d.fix(0.00075);
  await d.fix(0.01);
  assert.deepEqual(
    d.vibrations.map((v) => v.length),
    [4, 2, 6],
  );
  await d.command("stop");
});
