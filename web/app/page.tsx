"use client";
import { report as diagnostic } from "./diagnostics";
import {
  Trips,
  Pace,
  Compare,
  Share,
  Connection,
  useLibrary,
  minutes,
  parseTrip,
  validPoint,
} from "./trips";
import { Reports, Photo } from "./reports";
import { Offline } from "./offline";
import dynamic from "next/dynamic";
import Recovery from "./recovery";
import { Reading, Assessment } from "./access";
import "./access.css";
import Regions from "./regions";
import { brazil, type Area } from "./location";
import { VoiceControls } from "./voice";
import { measure } from "./elevation";
import { needsDetour, type SearchResult } from "../../src/detours";
import Icon from "./planner-icon";
import contours from "../../mobile/assets/contours.png";
import "./planner.css";
import { Overview, useJourney } from "./journey";
import "./light.css";
import "./dark.css";
import "./tools.css";
import Picker from "./picker";
import Address, { selectedPoint, selectedGps } from "./address";
import { walkingRoutes, findAlternatives } from "./route-service";
import { useState, useEffect, useMemo, useRef } from "react";
import { AuthClient, createClient } from "@supabase/supabase-js";
import {
  samples,
  locate,
  rank,
  type Terrain,
  type Route,
  type Obstacle,
  type Point,
} from "../../src/routing";
import sample from "../../data/salvador.json";
const MapView = dynamic(() => import("./map"), { ssr: false });
// Maneuvers at cumulative OSRM distances for the two saved Barra geometries.
const pilot = (sample as Route[]).map((r, i) => ({
  ...r,
  turns: (i === 0
    ? [
        [46.4, "Vire à direita"],
        [87.9, "Mantenha-se à esquerda"],
        [940.1, "Vire à esquerda"],
        [952.7, "Vire à direita"],
      ]
    : [
        [100.3, "Vire à esquerda"],
        [109.7, "Vire à direita"],
        [432.4, "Vire à esquerda"],
        [457.1, "Faça o retorno"],
        [529.8, "Vire à esquerda"],
        [771.7, "Vire à esquerda"],
        [1050, "Vire à esquerda"],
        [1062.6, "Vire à direita"],
      ]
  ).map(([at, instruction]) => ({
    at: Number(at),
    instruction: String(instruction),
  })),
}));
const percent = (value: number) =>
  value.toLocaleString("pt-BR", { maximumFractionDigits: 2 }) + "%";
function TerrainChart({
  data,
  local,
  focus,
}: {
  focus: (index: number) => void;
  data: Terrain;
  local: boolean;
}) {
  const [cursor, move] = useState<{ data: Terrain; i: number }>();
  const index = cursor?.data === data ? cursor.i : undefined;
  function inspect(i: number) {
    move({ data, i });
    focus(i);
  }
  const { levels, start, end, step, peak } = data;
  const low = Math.min(...levels),
    high = Math.max(...levels);
  const x = (i: number) => (300 * i) / (levels.length - 1);
  const line = levels
    .map(
      (h, i) => x(i) + "," + (70 - (62 * (h - low)) / Math.max(10, high - low)),
    )
    .join(" ");
  const meters = (i: number) => Math.round((i * step) / 10) * 10;
  return (
    <section className="my-3 rounded-xl bg-slate-50 p-3 text-sm">
      <h3 className="font-semibold">Perfil de elevação estimado</h3>
      <svg
        onClick={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          inspect(
            Math.round(
              Math.min(1, Math.max(0, (e.clientX - box.left) / box.width)) *
                (levels.length - 1),
            ),
          );
        }}
        style={{ cursor: "crosshair" }}
        preserveAspectRatio="none"
        viewBox="0 0 300 72"
        className="w-full my-1"
        aria-hidden="true"
      >
        <polygon points={"0,72 " + line + " 300,72"} fill="#ccece3" />
        <polyline points={line} stroke="#006854" strokeWidth="2" fill="none" />
        <polyline
          points={line
            .split(" ")
            .slice(start, end + 1)
            .join(" ")}
          stroke="#b54a07"
          strokeWidth="3"
          fill="none"
        />
        {index !== undefined && (
          <line
            x1={x(index)}
            x2={x(index)}
            y1={0}
            y2={72}
            stroke="#c13668"
            strokeWidth={3}
          />
        )}
      </svg>
      <input
        type="range"
        aria-label="Explorar elevação no mapa"
        min={0}
        max={levels.length - 1}
        value={index ?? 0}
        onChange={(e) => inspect(Number(e.target.value))}
        className="w-full"
      />
      <small aria-live="polite">
        {index === undefined
          ? "Toque no gráfico ou mova o controle para localizar um trecho."
          : Math.round(index * step) +
            " m do início · Altitude estimada " +
            Math.round(levels[index]) +
            " m" +
            (index > 0
              ? " · " +
                (levels[index] > levels[index - 1]
                  ? "Subida"
                  : levels[index] < levels[index - 1]
                    ? "Descida"
                    : "Plano") +
                " " +
                percent(
                  (Math.abs(levels[index] - levels[index - 1]) * 100) / step,
                ) +
                " no último intervalo"
              : "")}
      </small>
      <div className="flex justify-between text-xs mb-2">
        <span>A · {Math.round(levels[0])} m</span>
        <span>B · {Math.round(levels.at(-1)!)} m</span>
      </div>
      {peak >= 1 && (
        <p>
          Maior inclinação ·{" "}
          {levels[end] > levels[start] ? "subida" : "descida"} de cerca de{" "}
          {percent(peak)} entre {meters(start)} e {meters(end)} m da origem.
        </p>
      )}
      <small className="mt-2">
        {local ? "Copernicus GLO-30" : "Mapzen · Terrarium"} · O relevo estimado
        pode incluir prédios e árvores. A inclinação da calçada pode ser
        diferente.
      </small>
      {local ? (
        <details>
          <summary className="cursor-pointer py-2">Fonte da elevação</summary>
          <small>
            produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and ©
            Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by
            the European Union and ESA; all rights reserved.
          </small>
        </details>
      ) : (
        <small>
          Dados de elevação ©{" "}
          <a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md">
            Mapzen e colaboradores
          </a>{" "}
          · AWS Open Data
        </small>
      )}
    </section>
  );
}
import mobility from "../../src/mobility.json";
const types = mobility.types;
const profiles: Record<string, number[]> = mobility.profiles;
const defaults = (name: string) => profiles[name].map((i) => types[i]);
const url = process.env.NEXT_PUBLIC_SUPABASE_URL,
  key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const hosted = process.env.NEXT_PUBLIC_ROTA_COMMUNITY === "1";
const localAuth = process.env.NEXT_PUBLIC_LOCAL_AUTH_URL;
const auth = localAuth
  ? new AuthClient({
      url: localAuth,
      storageKey: "rota-auth-local",
      detectSessionInUrl: false,
    })
  : url && key && (hosted || process.env.NEXT_PUBLIC_API)
    ? createClient(url, key, { auth: { detectSessionInUrl: !hosted } }).auth
    : null;
const api = process.env.NEXT_PUBLIC_API || "http://localhost:3001";
const localKey = "rota-v1";
const pages = process.env.NEXT_PUBLIC_PAGES_PATH || "";
function local() {
  try {
    const raw = JSON.parse(localStorage.getItem(localKey) || "[]");
    return Array.isArray(raw)
      ? raw.filter(
          (o): o is Obstacle =>
            typeof o?.type === "string" &&
            validPoint(o.p) &&
            (o.photo == null || typeof o.photo === "string"),
        )
      : [];
  } catch {
    return [];
  }
}
export default function Page() {
  const [region, setRegion] = useState<Area>(brazil);
  const [prefs, setPrefs] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const report = useRef<HTMLButtonElement>(null);
  const results = useRef<HTMLDivElement>(null);
  const [session, newSession] = useState(0);
  const [fieldKeys, setFieldKeys] = useState([0, 1]);
  const [points, setPoints] = useState<(Point | null)[]>([null, null]),
    [routes, setRoutes] = useState<Route[]>([]),
    [selected, select] = useState(0);
  const [reports, setReports] = useState<Obstacle[]>([]),
    [demo, setDemo] = useState(false),
    [trial, setTrial] = useState<Obstacle[]>([]);
  const [profile, setProfile] = useState("Cadeira de rodas"),
    [avoid, setAvoid] = useState(defaults("Cadeira de rodas"));
  const [account, setAccount] = useState("");
  const library = useLibrary(account);
  const journey = useJourney(account);
  const drag = useRef<number | null>(null);
  const moved = useRef(false);
  const [highlight, highlightAt] = useState<{ route: Route; point: Point }>();
  const [shared, setShared] = useState<[Point, Point]>();
  useEffect(() => {
    function check() {
      setShared(parseTrip(location.hash));
    }
    check();
    window.addEventListener("hashchange", check);
    return () => window.removeEventListener("hashchange", check);
  }, []);
  function restore(next: (Point | null)[]) {
    reset(false);
    setPoints(next);
    say(
      next.every(Boolean)
        ? "Confira os pontos e calcule o percurso."
        : "Complete o trajeto.",
    );
  }
  const [limit, setLimit] = useState<string | null>(null);
  const maxGrade =
    limit === null
      ? null
      : /^\d{1,3}([.,]\d{1,2})?$/.test(limit)
        ? Number(limit.replace(",", "."))
        : NaN;
  const invalid =
    maxGrade !== null && (!Number.isFinite(maxGrade) || maxGrade > 100);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState("");
  const active = useRef("");
  const [retry, setRetry] = useState(0);
  const [loadFailed, setLoadFailed] = useState(false);
  const [processing, prepare] = useState(false);
  const [photo, setPhoto] = useState<string>(),
    [publish, setPublish] = useState(false);

  const [type, setType] = useState("Escada"),
    [draft, setDraft] = useState<Point>(),
    [adding, setAdding] = useState(false);
  useEffect(() => {
    prepare(false);
    setPhoto(undefined);
    setPublish(false);
  }, [adding, account, demo]);
  const [msg, say] = useState(
      "Busque os endereços ou marque os pontos no mapa.",
    ),
    [token, setToken] = useState(""),
    [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [register, setRegister] = useState(false);
  const [confirmEmail, setConfirmEmail] = useState("");
  const [recover, setRecover] = useState<"request" | "code">();
  const accountBox = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    function openCode() {
      if (auth && (localAuth || hosted) && location.hash === "#recuperar") {
        document
          .querySelector<HTMLDialogElement>("dialog.regions[open]")
          ?.close();
        setRecover("code");
      }
    }
    openCode();
    window.addEventListener("hashchange", openCode);
    return () => window.removeEventListener("hashchange", openCode);
  }, []);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");
  const seq = useRef(0);
  const calculation = useRef<AbortController | null>(null);
  const reportRead = useRef(0);
  useEffect(() => () => calculation.current?.abort(), []);
  const items = demo ? trial : reports;
  const [analysis, setAnalysis] = useState<{
    routes: Route[];
    data?: Awaited<ReturnType<typeof measure>>;
  }>();
  const [attempt, setAttempt] = useState(0);
  const hasRoutes = routes.length > 0;
  const settled = analysis?.routes === routes;
  const grid = settled ? analysis.data : undefined;
  const demError = settled && !grid;
  const measured = grid?.measured ?? routes;
  useEffect(() => {
    if (!routes.length || settled) return;
    const controller = new AbortController();
    measure(routes, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setAnalysis({ routes, data });
          select(0);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          diagnostic("terrain");
          setAnalysis({ routes });
        }
      });
    return () => controller.abort();
  }, [routes, attempt, settled]);
  const [search, setSearch] = useState<
    SearchResult & {
      routes: Route[];
      limit: number | null;
      avoid: string[];
      items: Obstacle[];
    }
  >();
  const searched =
    search?.routes === routes &&
    search.limit === maxGrade &&
    search.items === items &&
    search.avoid === avoid
      ? search
      : undefined;
  const searching =
    hasRoutes &&
    settled &&
    !busy &&
    !searched &&
    !demo &&
    !loading &&
    !invalid &&
    needsDetour(rank(measured, items, avoid, maxGrade)[0], maxGrade, avoid);
  const [start, end] = points;
  const samePoint =
    !!start && !!end && start[0] === end[0] && start[1] === end[1];
  useEffect(() => {
    if (!searching || !start || !end) return;
    const controller = new AbortController();
    // Avoid launching a search for every digit as the user types.
    const timer = setTimeout(() => {
      findAlternatives(
        start,
        end,
        measured,
        maxGrade,
        items,
        avoid,
        controller.signal,
      )
        .catch(() => ({ extra: [], partial: true }))
        .then((result) => {
          if (controller.signal.aborted) return;
          setSearch({ ...result, routes, limit: maxGrade, items, avoid });
          select(0);
        });
    }, 450);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [searching, start, end, measured, maxGrade, items, avoid, routes]);
  const ranked = useMemo(
    () =>
      invalid || loading
        ? []
        : rank(
            searched ? [...measured, ...searched.extra] : measured,
            items,
            avoid,
            maxGrade,
          ),
    [measured, items, avoid, maxGrade, invalid, loading, searched],
  );
  const shortest = Math.min(...routes.map((r) => r.m));
  const current = ranked[selected] || ranked[0];
  const gaps = current
    ? points
        .map((point, i) => {
          const endpoint = current.route.path.at(i === 0 ? 0 : -1);
          if (!point || !endpoint) return null;
          const meters = locate([point, endpoint], point).total;
          return meters > 25
            ? `${Math.round(meters)} m ${i === 0 ? "na origem" : "no destino"}`
            : null;
        })
        .filter(Boolean)
    : [];
  function changeLimit(value: string | null) {
    setLimit(value);
    select(0);
    setFeedback("");
    if (hasRoutes) newSession((s) => s + 1);
  }
  async function request(resource: string, method = "GET", body?: unknown) {
    if (!token || !account || active.current !== account) throw Error();
    if (hosted && !localAuth) {
      if (!url || !key) throw Error();
      const response = await fetch(url + "/rest/v1/rpc/rota_community", {
        method: "POST",
        cache: "no-store",
        headers: {
          apikey: key,
          Authorization: "Bearer " + token,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ resource, verb: method, payload: body ?? {} }),
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok || active.current !== account) throw Error();
      const data = await response.json();
      if (active.current !== account) throw Error();
      return data;
    }
    const res = await fetch(api + "/" + resource, {
      method,
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) throw Error();
    const data = await res.json();
    if (active.current !== account) throw Error();
    return data;
  }
  useEffect(() => {
    const sub = auth?.onAuthStateChange((_, s) => {
      const id = s?.user.id || "";
      if (active.current !== id) {
        reportRead.current++;
        if (calculation.current) {
          calculation.current.abort();
          calculation.current = null;
          seq.current++;
          setBusy(false);
          say("A conta mudou. Calcule a rota novamente.");
        }
        setConfirmEmail("");
        setReports([]);
        setPublish(false);
        setPhoto(undefined);
        setNotice("");
        setEmail("");
      }
      active.current = id;
      setAccount(id);
      setToken(s?.access_token || "");
    });
    return () => sub?.data.subscription.unsubscribe();
  }, []);
  useEffect(() => {
    let live = true;
    setProfile("Cadeira de rodas");
    setLimit(null);
    setAvoid(defaults("Cadeira de rodas"));
    select(0);
    setFeedback("");
    setSaving(false);
    setLoadFailed(false);
    setLoading(!!account);
    if (!account) {
      try {
        const saved = JSON.parse(
          localStorage.getItem("rota-profile-v1") || "null",
        );
        if (
          saved &&
          Object.hasOwn(profiles, saved.profile) &&
          Array.isArray(saved.avoid)
        ) {
          setProfile(saved.profile);
          setLimit(
            saved.maxGrade == null
              ? null
              : String(saved.maxGrade).replace(".", ","),
          );
          setAvoid(saved.avoid.filter((t: string) => types.includes(t)));
        }
      } catch {
        setFeedback("Não foi possível carregar o perfil local.");
      }
    }
    if (account)
      request("mobility")
        .then((data) => {
          if (!live) return;
          if (data.profile) {
            setProfile(data.profile);
            setLimit(
              data.maxGrade == null
                ? null
                : String(data.maxGrade).replace(".", ","),
            );
            setAvoid(data.avoid);
            select(0);
            setFeedback("Preferências da sua conta aplicadas.");
          }
        })
        .catch(() => {
          if (live) setLoadFailed(true);
        })
        .finally(() => {
          if (live) setLoading(false);
        });
    return () => {
      live = false;
    };
  }, [account, retry]);
  async function saveProfile() {
    if (invalid) return;
    setSaving(true);
    try {
      if (!account)
        localStorage.setItem(
          "rota-profile-v1",
          JSON.stringify({ profile, avoid, maxGrade }),
        );
      else await request("mobility", "PUT", { profile, avoid, maxGrade });
      if (active.current === account)
        setFeedback("Preferências salvas para os próximos trajetos.");
    } catch {
      if (active.current === account)
        setFeedback("Não foi possível salvar. Tente novamente.");
    } finally {
      if (active.current === account) setSaving(false);
    }
  }
  function toggle(t: string, label = t, icon?: string) {
    return (
      <label key={t} className="route-choice">
        {icon && (
          <svg
            aria-hidden="true"
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d={icon} />
          </svg>
        )}
        <span>{label}</span>
        <input
          type="checkbox"
          checked={avoid.includes(t)}
          onChange={() => {
            const next = new Set(avoid);
            if (next.has(t)) {
              next.delete(t);
              if (t === "Ladeira") next.delete("Subida íngreme");
              if (t === "Subida íngreme") next.delete("Ladeira");
            } else {
              next.add(t);
              if (t === "Ladeira") next.add("Subida íngreme");
            }
            setAvoid([...next]);
            select(0);
            setFeedback("");
          }}
        />
      </label>
    );
  }
  useEffect(() => {
    let live = true;
    const revision = ++reportRead.current;
    if (!token) setReports(local());
    else
      request("obstacles")
        .then((list) => {
          if (live && reportRead.current === revision) setReports(list);
        })
        .catch(() => {
          if (live && reportRead.current === revision)
            say("Não foi possível acessar seus registros.");
        });
    return () => {
      live = false;
    };
  }, [token]);
  function reset(example: boolean, origin: Point | null = null) {
    calculation.current?.abort();
    calculation.current = null;
    const keepDestination = origin && !demo ? points[1] : null;
    setCollapsed(false);
    setPrefs(false);
    document.querySelector(".planner aside")?.scrollTo(0, 0);
    newSession((s) => s + 1);
    seq.current++;
    setBusy(false);
    setAdding(false);
    setDraft(undefined);
    setTrial([]);
    setDemo(example);
    select(0);
    setFieldKeys((keys) =>
      keys.map((k, i) => (i === 1 && keepDestination ? k : k + 2)),
    );
    setPoints(
      example
        ? [pilot[0].path[0], pilot[0].path.at(-1)!]
        : [origin, keepDestination],
    );
    setRoutes(example ? pilot : []);
    say(
      example
        ? "Exemplo de Salvador. Registros temporários."
        : keepDestination
          ? "Calcule o percurso entre A e B."
          : origin
            ? "Escolha o destino."
            : "Busque os endereços ou marque os pontos no mapa.",
    );
  }
  function choose(index: number, p: Point | null) {
    const next = points.map((old, i) => (i === index ? p : old));
    setPoints(next);
    setRoutes([]);
    select(0);
    say(
      !next[0]
        ? "Escolha a origem."
        : !next[1]
          ? "Escolha o destino."
          : "Calcule o percurso entre A e B.",
    );
  }
  function pick(p: Point) {
    if (busy) return;
    if (adding) {
      setDraft(p);
      setCollapsed(false);
      requestAnimationFrame(() =>
        report.current?.scrollIntoView({ block: "center" }),
      );
      return;
    }
    setCollapsed(false);
    const index = points.indexOf(null);
    if (index < 0 || busy) return;
    setFieldKeys((keys) => keys.map((k, i) => (i === index ? k + 2 : k)));
    choose(index, selectedPoint(p));
  }
  async function reroute(
    origin: Point,
    signal: AbortSignal,
    stage: (message: string) => void,
  ) {
    const n = seq.current;
    const destination = points[1]!;
    const options = await walkingRoutes(origin, destination, signal);
    stage("Conferindo relevo e barreiras…");
    // Keep the current navigation mounted until the replacement has been checked.
    const data = await measure(options, signal).catch(() => undefined);
    signal.throwIfAborted();
    if (data && maxGrade !== null)
      stage("Verificando alternativas mais planas…");
    const alternatives =
      data && maxGrade !== null
        ? await findAlternatives(
            origin,
            destination,
            data.measured,
            maxGrade,
            items,
            avoid,
            signal,
          )
        : undefined;
    if (signal.aborted || n !== seq.current) return;
    const blocked =
      maxGrade !== null &&
      (!data ||
        !rank(
          [...data.measured, ...(alternatives?.extra ?? [])],
          items,
          avoid,
          maxGrade,
        ).length);
    if (maxGrade !== null) {
      if (alternatives)
        setSearch({
          ...alternatives,
          routes: options,
          limit: maxGrade,
          items,
          avoid,
        });
      setAnalysis({ routes: options, data });
      if (blocked) {
        setCollapsed(false);
        requestAnimationFrame(() =>
          results.current?.scrollIntoView({ block: "start" }),
        );
      }
    }
    if (maxGrade === null) setAnalysis({ routes: options, data });
    setPoints([origin, destination]);
    setFieldKeys((keys) => [keys[0] + 2, keys[1]]);
    setRoutes(options);
    select(0);
    say(
      blocked
        ? "Navegação interrompida. Não foi possível confirmar um trajeto dentro do limite após o desvio."
        : "Rota recalculada da posição atual com suas preferências. Confira as barreiras.",
    );
  }
  async function calculate() {
    if (busy || invalid || loading || samePoint || !start || !end) return;
    const controller = new AbortController();
    calculation.current?.abort();
    calculation.current = controller;
    newSession((s) => s + 1);
    const n = ++seq.current;
    setBusy(true);
    say("Calculando…");
    try {
      const options = await walkingRoutes(start, end, controller.signal);
      if (n !== seq.current) return;
      library.remember(points[0]!, points[1]!);
      setRoutes(options);
      select(0);
      say("Percursos a pé. Confira as barreiras e as condições da calçada.");
      requestAnimationFrame(() =>
        results.current?.scrollIntoView({ block: "start" }),
      );
    } catch {
      if (n === seq.current) diagnostic("route");
      if (n === seq.current)
        say("Não foi possível calcular. Confira a conexão e os pontos.");
    } finally {
      if (calculation.current === controller) calculation.current = null;
      if (n === seq.current) setBusy(false);
    }
  }
  async function change(remove?: number) {
    if (busy || (remove === undefined && (!draft || processing))) return;
    setBusy(true);
    const added = {
      type,
      p: draft!,
      photo: demo ? undefined : photo,
      shared: !!token && publish && !demo,
    };
    try {
      let refreshFailed = false;
      let next: Obstacle[] =
        remove === undefined
          ? [added, ...items]
          : items.filter((_, i) => i !== remove);
      if (demo) setTrial(next);
      else {
        if (token) {
          if (remove === undefined) {
            const result = await request("obstacles", "POST", added);
            next[0] = {
              ...added,
              id: result.id,
              mine: true,
              confirmations: 0,
              disputes: 0,
            };
          } else await request("obstacles/" + items[remove].id, "DELETE");
          // A confirmed write must not be retried just because the list failed to reload.
          try {
            next = await request("obstacles");
          } catch {
            refreshFailed = true;
          }
          if (active.current !== account) return;
        } else localStorage.setItem(localKey, JSON.stringify(next));
        reportRead.current++;
        setReports(next);
      }
      select(0);
      setDraft(undefined);
      setAdding(false);
      say(
        demo
          ? "Simulação atualizada. Nenhum registro real foi alterado."
          : refreshFailed
            ? "Alteração salva. Não foi possível atualizar os outros relatos."
            : "Registros atualizados.",
      );
    } catch {
      if (active.current === account)
        say(
          "Falha ao atualizar os registros. Confira a conexão ou o armazenamento.",
        );
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className={"planner" + (collapsed ? " compact" : "")}>
      <Connection />
      {recover && (
        <Recovery
          initial={email}
          withCode={recover === "code"}
          close={(login, id) => {
            setRecover(undefined);
            if (location.hash === "#recuperar")
              history.replaceState(
                history.state,
                "",
                location.pathname + location.search,
              );
            if (login && (!account || account === id)) {
              setConfirmEmail("");
              setRegister(false);
              setNotice("");
              setEmail(login);
              setCollapsed(false);
              if (account && auth) void auth.signOut({ scope: "local" });
              requestAnimationFrame(() => {
                if (accountBox.current) {
                  accountBox.current.open = true;
                  accountBox.current.scrollIntoView({ block: "center" });
                  document.getElementById("password")?.focus();
                }
              });
            }
          }}
        />
      )}
      <header style={{ backgroundImage: "url(" + contours.src + ")" }}>
        <h1>
          <img src={pages + "/rota.svg"} width={52} height={52} alt="" />
          <span>
            Rota<span>Acessível</span>
          </span>
        </h1>
        <Reading />
        <Regions
          region={region}
          hasTrip={points.some(Boolean) || adding}
          disabled={busy}
          onChange={(next, fix) => {
            reset(false, fix ? selectedGps(next.center, fix) : null);
            setRegion(next);
          }}
        />
      </header>
      <aside aria-label="Planejamento de rota">
        <button
          className="grip"
          aria-label={collapsed ? "Expandir painel" : "Recolher painel"}
          aria-expanded={!collapsed}
          onPointerDown={(e) => {
            if (!e.isPrimary) return;
            drag.current = e.clientY;
            moved.current = false;
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (!e.isPrimary || drag.current === null) return;
            const delta = e.clientY - drag.current;
            if (Math.abs(delta) > 24) {
              moved.current = true;
              setCollapsed(delta > 0);
              drag.current = null;
            }
          }}
          onLostPointerCapture={() => {
            drag.current = null;
          }}
          onClick={(e) => {
            if (!e.detail || !moved.current) setCollapsed(!collapsed);
          }}
        >
          <i />
        </button>
        <div className="between">
          <h2>{demo ? "Demonstração" : "Planeje seu caminho"}</h2>
          {!demo && (
            <button
              className="clear"
              disabled={busy && !calculation.current}
              onClick={() => reset(false)}
            >
              Limpar
            </button>
          )}
        </div>
        {!demo && !points.some(Boolean) && journey.points && (
          <section className="overview">
            <h3>Trajeto interrompido</h3>
            <p>
              Confira a última posição e o destino antes de recalcular com suas
              preferências atuais.
            </p>
            <button
              className="go"
              disabled={busy}
              onClick={() => {
                restore(journey.points!);
                journey.discard();
              }}
            >
              Retomar trajeto
            </button>
            <button onClick={journey.discard}>Descartar</button>
          </section>
        )}
        {!demo && (
          <section className="places" aria-label="Endereços no Brasil">
            {points.map((p, i) => (
              <Address
                eco={library.data.eco}
                account={account}
                key={fieldKeys[i]}
                region={region}
                index={i}
                point={p}
                disabled={busy || adding}
                choose={(value) => choose(i, value)}
              />
            ))}
            <button
              className="swap"
              aria-label="Inverter origem e destino"
              disabled={busy}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                newSession((s) => s + 1);
                setRoutes([]);
                select(0);
                setPoints([points[1], points[0]]);
                setFieldKeys([fieldKeys[1], fieldKeys[0]]);
                say("Origem e destino invertidos.");
              }}
            >
              <Icon name="swap" />
            </button>
          </section>
        )}
        {shared && (
          <section className="tools">
            Trajeto compartilhado ·{" "}
            {shared.map((p) => p.join(", ")).join(" → ")}
            <button
              disabled={busy}
              onClick={() => {
                restore(shared);
                setShared(undefined);
                history.replaceState(null, "", location.pathname);
              }}
            >
              Usar pontos
            </button>
            <button
              onClick={() => {
                setShared(undefined);
                history.replaceState(null, "", location.pathname);
              }}
            >
              Ignorar
            </button>
          </section>
        )}
        {!demo && (
          <Trips
            library={library}
            points={points}
            restore={restore}
            disabled={busy || adding}
          />
        )}
        <Pace library={library} />
        <VoiceControls />
        <Picker
          value={profile}
          disabled={loading || saving}
          onChange={(name) => {
            setProfile(name);
            setAvoid(defaults(name));
            select(0);
            setFeedback("");
          }}
        />
        <button
          className="prefs"
          aria-expanded={prefs}
          onClick={() => setPrefs(!prefs)}
        >
          <Icon name="settings" />
          <span>
            Barreiras e inclinação
            <small>
              {invalid
                ? "Revise o limite · "
                : maxGrade !== null
                  ? "Máx. " + percent(maxGrade) + " · "
                  : ""}
              {avoid.length
                ? "Evitar: " +
                  [
                    "Escada",
                    "Piso irregular",
                    "Ladeira",
                    ...types.filter(
                      (t) =>
                        !["Escada", "Piso irregular", "Ladeira"].includes(t),
                    ),
                  ]
                    .filter((t) => avoid.includes(t))
                    .slice(0, 2)
                    .join(", ") +
                  (avoid.length > 2 ? " +" + (avoid.length - 2) : "")
                : "Personalizar trajeto"}
            </small>
          </span>
          <Icon name="down" />
        </button>
        <fieldset
          className={"profile" + (prefs ? " expanded" : "")}
          disabled={loading || saving}
        >
          <fieldset className="route-options">
            <legend>O que você quer evitar?</legend>
            {toggle(
              "Ladeira",
              "Ladeiras",
              "M3 19h18V7L3 19ZM4 11l9-6M8 4l5 1-1 5",
            )}
            {toggle("Escada", "Escadas", "M2 20h5v-5h5v-5h5V5h5")}
            {toggle(
              "Piso irregular",
              "Piso irregular",
              "M2 10l4-4 5 6 5-5 6 5M2 18h4m4 0h4m4 0h4",
            )}
            <details>
              <summary>
                Outras barreiras{" "}
                <span>
                  {
                    avoid.filter(
                      (t) =>
                        !["Ladeira", "Escada", "Piso irregular"].includes(t),
                    ).length
                  }{" "}
                  em uso
                </span>
              </summary>
              {types
                .filter(
                  (t) => !["Ladeira", "Escada", "Piso irregular"].includes(t),
                )
                .map((t) => toggle(t))}
            </details>
          </fieldset>
          <fieldset className="grade-limit" disabled={loading || saving}>
            <label className="route-choice">
              <Icon name="slope" />
              <span>Limitar inclinação máxima</span>
              <input
                type="checkbox"
                checked={limit !== null}
                onChange={(e) => changeLimit(e.target.checked ? "" : null)}
              />
            </label>
            {limit !== null && (
              <>
                <div className="grade-field">
                  <label htmlFor="max-grade">Subidas e descidas</label>
                  <input
                    id="max-grade"
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    value={limit}
                    placeholder="Ex. 6,5"
                    aria-invalid={invalid}
                    aria-describedby="grade-hint"
                    onChange={(e) => changeLimit(e.target.value)}
                  />
                  <span>%</span>
                </div>
                <div className="grade-presets">
                  {[3, 5, 8, 10].map((value) => (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={value === maxGrade}
                      onClick={() => changeLimit(String(value))}
                    >
                      {value}%
                    </button>
                  ))}
                </div>
                <small id="grade-hint" role="status">
                  {invalid
                    ? "Informe de 0 a 100%, com até duas casas decimais."
                    : "Só entram rotas com inclinação estimada dentro do limite em todos os trechos avaliados."}
                </small>
                <small>
                  Estimativa em trechos de cerca de 90 m. Rampas curtas podem
                  passar despercebidas.
                </small>
              </>
            )}
          </fieldset>
        </fieldset>
        {!demo && (
          <button
            className="go"
            disabled={
              busy || loading || invalid || samePoint || points.includes(null)
            }
            onClick={calculate}
          >
            <Icon name="route" />
            {busy ? "Aguarde…" : "Calcular rota"}
          </button>
        )}
        <div ref={results} role="status" className="text-sm py-3">
          {!demo && samePoint && !adding
            ? "Origem e destino são o mesmo ponto. Altere um endereço ou limpe um dos campos para marcar outro ponto no mapa."
            : msg}
        </div>
        {searching && maxGrade === null && (
          <p role="status">Buscando alternativas para suas preferências…</p>
        )}
        {searched?.partial && maxGrade === null && (
          <p role="status">
            Busca de alternativas incompleta. Confira os trajetos disponíveis.
          </p>
        )}
        {current && settled && !searching && (
          <Overview
            result={current}
            speed={library.data.speed}
            blocked={ranked.every((r) => r.priority.length > 0)}
            limit={maxGrade}
            gap={!!gaps.length}
          />
        )}
        {current && (
          <Assessment result={current} settled={settled} gap={!!gaps.length} />
        )}
        {hasRoutes && maxGrade !== null && !invalid && (
          <p className="grade-result" role="status">
            {!settled
              ? "Verificando a inclinação antes de liberar a navegação…"
              : searching
                ? "Buscando caminhos mais planos por outras ruas, mesmo que sejam mais longos…"
                : ranked.length
                  ? `Limite de ${percent(maxGrade)} · ${ranked.length} de ${routes.length + (searched?.extra.length ?? 0)} opções dentro do limite estimado.`
                  : `Nenhuma rota confirmada até ${percent(maxGrade)}. ` +
                    (searched?.partial
                      ? "A busca por desvios ficou incompleta. "
                      : searched
                        ? "Não encontramos um desvio compatível entre as alternativas testadas. "
                        : measured.some((r) => !r.terrain)
                          ? "Há opções sem elevação suficiente para verificar."
                          : "Todas as opções encontradas ultrapassam o limite.") +
                    " Tente outra origem ou destino."}
            {searched?.partial && !ranked.length && (
              <button onClick={() => setSearch(undefined)}>
                Tentar buscar desvios novamente
              </button>
            )}
          </p>
        )}
        {hasRoutes && (
          <small>
            Obras e bloqueios sempre contam. A elevação ajuda a comparar rotas
            com o mesmo número de barreiras prioritárias.
          </small>
        )}
        {hasRoutes && (
          <div role="status" className="text-sm mb-2">
            {demError || grid?.incomplete ? (
              <>
                {demError
                  ? "Elevação indisponível."
                  : "Parte dos dados de elevação não carregou. Com um limite de inclinação ativo, só mostramos rotas com medição completa."}{" "}
                <button
                  onClick={() => {
                    setSearch(undefined);
                    setAnalysis(undefined);
                    setAttempt(attempt + 1);
                  }}
                >
                  Tentar de novo
                </button>
              </>
            ) : maxGrade !== null ? null : !grid ? (
              "Calculando elevação…"
            ) : measured.some((r) => !r.terrain) ? (
              "Cobertura incompleta ou trajeto fora do intervalo de 90 m a 100 km. Com preferência por relevo, priorizamos rotas com dados de inclinação em caso de empate nas barreiras."
            ) : ranked.length === 1 ? (
              "Só há um trajeto disponível. Não foi possível comparar alternativas."
            ) : avoid.includes("Ladeira") ? (
              "Preferência por trajetos mais planos aplicada."
            ) : null}
          </div>
        )}
        {current && journey.controls}
        {current && ranked.length > 1 && (
          <Compare
            rows={ranked}
            selected={current}
            speed={library.data.speed}
            select={(i) => {
              if (ranked[i] !== current) newSession((s) => s + 1);
              select(i);
            }}
          />
        )}
        {current && start && end && !demo && (
          <Share key={String(points)} a={start} b={end} />
        )}
        {ranked.map((v, i) => (
          <button
            key={i}
            className="card"
            aria-pressed={v === current}
            onClick={() => {
              if (v !== current) newSession((s) => s + 1);
              select(i);
            }}
          >
            <strong>
              {i === 0 && "Sugerida · "}
              {minutes(v.route.m, library.data.speed)} min · {v.route.m} m
            </strong>
            {v.route.detour && (
              <small className="font-semibold text-teal-800">
                Desvio alternativo
                {v.route.m > shortest
                  ? " · +" +
                    (v.route.m - shortest) +
                    " m em relação à opção inicial mais curta"
                  : ""}
              </small>
            )}
            <small>
              {v.alerts.length} registro(s) · {v.priority.length} prioritário(s)
            </small>
            {v.route.terrain && (
              <small>
                ↑ {Math.round(v.route.terrain.up)} m · ↓{" "}
                {Math.round(v.route.terrain.down)} m · Inclinação máx. ≈{" "}
                {percent(v.route.terrain.peak)}
              </small>
            )}
          </button>
        ))}
        {gaps.length > 0 && (
          <p role="status" className="p-3 bg-orange-50 text-orange-900">
            O percurso traçado não cobre a distância até o ponto marcado (
            {gaps.join(" e ")}). A inclinação nesse intervalo não foi
            verificada.
          </p>
        )}
        {current?.route.terrain && (
          <TerrainChart
            focus={(i) => {
              const point = samples(current.route.path)?.points[i];
              if (point) {
                highlightAt({ point, route: current.route });
              }
            }}
            data={current.route.terrain}
            local={current.route.localTerrain ?? !!grid?.local}
          />
        )}
        {!!current?.alerts.length && (
          <p className="p-3 bg-orange-50 text-orange-900">
            {current.alerts.map((o) => o.type).join(", ")}
          </p>
        )}
        <fieldset disabled={loading || saving || invalid}>
          {!demo && !loadFailed && (
            <button
              type="button"
              className="w-full mt-2 text-teal-900"
              onClick={saveProfile}
            >
              {loading
                ? "Carregando perfil…"
                : saving
                  ? "Salvando…"
                  : account
                    ? "Salvar preferências na conta"
                    : "Salvar preferências neste dispositivo"}
            </button>
          )}
        </fieldset>
        <div role="status" className="text-sm mb-3">
          {loadFailed ? (
            <>
              Perfil indisponível. Usando ajustes temporários.{" "}
              <button onClick={() => setRetry(retry + 1)}>
                Tentar novamente
              </button>
            </>
          ) : demo ? (
            "Alterações na demonstração não são salvas automaticamente."
          ) : account ? (
            feedback
          ) : auth ? (
            "Sem login, os dados ficam neste dispositivo. Entre em Conta para compartilhar novos relatos."
          ) : (
            feedback || "Preferências e relatos ficam apenas neste dispositivo."
          )}
        </div>
        {demo && (
          <>
            <div className="bg-slate-50 rounded-xl p-3 text-sm leading-7">
              <div>A · Farol da Barra</div>
              <div>B · Morro do Cristo</div>
            </div>
            <button
              className="primary w-full my-3"
              disabled={busy}
              onClick={() => reset(false)}
            >
              Sair da demonstração
            </button>
          </>
        )}
        {!demo && (
          <button
            className="w-full text-teal-800"
            disabled={busy}
            onClick={() => reset(true)}
          >
            Testar exemplo em Salvador →
          </button>
        )}

        {!demo && (
          <Offline
            name={start ? "Origem" : region.name}
            center={start ?? (region.zoom > 4 ? region.center : undefined)}
            route={current?.route}
          />
        )}
        {demo &&
          ["Escada", "Ladeira"].map((barrier) => (
            <button
              key={barrier}
              className="w-full mb-2"
              disabled={busy}
              onClick={() => {
                setAdding(true);
                setDraft([-13.00999, -38.5306]);
                setType(barrier);
              }}
            >
              Testar {barrier.toLowerCase()} na orla
            </button>
          ))}
        <button
          ref={report}
          className="w-full"
          disabled={busy}
          onClick={() => {
            setAdding(!adding);
            setCollapsed(false);
            setDraft(undefined);
            say(
              adding
                ? "Registro cancelado."
                : "Toque no mapa para posicionar a barreira.",
            );
          }}
        >
          {adding ? "Cancelar" : "+ Registrar obstáculo"}
        </button>
        {adding && (
          <section>
            <Picker obstacle value={type} disabled={busy} onChange={setType} />
            {!demo && (
              <Photo
                key={account}
                processing={prepare}
                preview={photo}
                onChange={setPhoto}
              />
            )}
            {token && !demo && (
              <label className="tools">
                <input
                  type="checkbox"
                  checked={publish}
                  onChange={(e) => setPublish(e.target.checked)}
                />
                Compartilhar tipo, posição e foto com outras contas para
                confirmação
              </label>
            )}
            <small>
              {draft?.map((v) => v.toFixed(5)).join(", ") || "Posição pendente"}
            </small>
            <button
              className="primary w-full my-2"
              disabled={!draft || busy || processing}
              onClick={() => change()}
            >
              {demo ? "Aplicar teste" : "Salvar obstáculo"}
            </button>
          </section>
        )}
        <Reports
          key={account + String(demo)}
          token={demo ? "" : token}
          items={items}
          request={request}
          remove={change}
          refresh={(list) => {
            reportRead.current++;
            setReports(list);
          }}
          busy={busy}
        />
        {auth && !demo && (
          <details ref={accountBox}>
            <summary>Conta{account ? " · Conectada" : ""}</summary>
            {hosted && (
              <small>
                Somente os relatos marcados para compartilhamento serão visíveis
                para outras contas. Seus registros locais continuam no
                dispositivo.
              </small>
            )}
            {token ? (
              <button
                disabled={pending || busy || saving}
                onClick={async () => {
                  setPending(true);
                  try {
                    const { error } = await auth.signOut({ scope: "local" });
                    if (error) throw error;
                    setNotice("Você saiu da conta.");
                  } catch {
                    setNotice(
                      "Não foi possível sair. Confira a conexão e tente novamente.",
                    );
                  } finally {
                    setPending(false);
                  }
                }}
              >
                Sair
              </button>
            ) : confirmEmail ? (
              <form
                onSubmit={async (event) => {
                  event.preventDefault();
                  if (pending) return;
                  const form = event.currentTarget;
                  const resend =
                    (event.nativeEvent as SubmitEvent).submitter?.getAttribute(
                      "value",
                    ) === "resend";
                  setPending(true);
                  setNotice("");
                  try {
                    const { error } = resend
                      ? await auth.resend({
                          type: "signup",
                          email: confirmEmail,
                          options: { emailRedirectTo: location.origin + "/" },
                        })
                      : await auth.verifyOtp({
                          type: "signup",
                          email: confirmEmail,
                          token: String(new FormData(form).get("code")).trim(),
                        });
                    setNotice(
                      error?.status === 429
                        ? "Muitas tentativas. Aguarde um pouco e tente novamente."
                        : error &&
                            (resend || !error.status || error.status >= 500)
                          ? "Serviço indisponível. Tente novamente."
                          : error
                            ? "Código inválido ou expirado. Confira o último e-mail ou peça outro código."
                            : resend
                              ? "Confira o novo código no seu e-mail, inclusive na pasta de spam."
                              : "Cadastro confirmado. Você entrou na conta.",
                    );
                    if (!error && resend) form.reset();
                  } catch {
                    setNotice("Confira sua conexão e tente novamente.");
                  } finally {
                    setPending(false);
                  }
                }}
              >
                <p style={{ overflowWrap: "anywhere" }}>
                  Digite o código enviado para <strong>{confirmEmail}</strong>{" "}
                  para confirmar o cadastro. Confira também a pasta de spam.
                </p>
                <label htmlFor="signup-code">Código de verificação</label>
                <input
                  id="signup-code"
                  name="code"
                  autoComplete="one-time-code"
                  inputMode="numeric"
                  pattern="[0-9]{6,10}"
                  required
                  title="Digite o código numérico do e-mail"
                  autoFocus
                  readOnly={pending}
                />
                <button type="submit" className="go" disabled={pending}>
                  {pending ? "Aguarde…" : "Confirmar meu cadastro"}
                </button>
                <button
                  type="submit"
                  value="resend"
                  formNoValidate
                  disabled={pending}
                >
                  Reenviar código
                </button>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => {
                    setConfirmEmail("");
                    setNotice("");
                  }}
                >
                  Voltar para entrar
                </button>
              </form>
            ) : (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const form = e.currentTarget;
                  setPending(true);
                  setNotice("");
                  try {
                    if (localAuth || hosted) {
                      const password = String(
                        new FormData(form).get("password"),
                      );
                      const credentials = { email: email.trim(), password };
                      const { data, error } = register
                        ? await auth.signUp({
                            ...credentials,
                            ...(hosted
                              ? {
                                  options: {
                                    emailRedirectTo: location.origin + "/",
                                  },
                                }
                              : {}),
                          })
                        : await auth.signInWithPassword(credentials);
                      if (
                        hosted &&
                        !localAuth &&
                        (error?.code === "email_not_confirmed" ||
                          (register && !error && !data.session))
                      ) {
                        setRegister(false);
                        setConfirmEmail(credentials.email);
                        return;
                      }
                      if (error) {
                        setNotice(
                          error.status === 400 || error.status === 422
                            ? register
                              ? "Confira os dados ou entre com uma conta existente."
                              : "Confira o e-mail e a senha."
                            : error.status === 429
                              ? "Muitas tentativas. Aguarde antes de tentar novamente."
                              : error.code === "email_not_confirmed"
                                ? "Confirme seu e-mail antes de entrar."
                                : "Serviço indisponível. Tente novamente.",
                        );
                      } else {
                        form.reset();
                        setRegister(false);
                        setNotice(
                          data.session
                            ? "Você entrou na conta."
                            : "Confirme seu e-mail e volte aqui para entrar com a senha.",
                        );
                      }
                      return;
                    }
                    const { error } = await auth.signInWithOtp({
                      email,
                      options: { emailRedirectTo: location.origin },
                    });
                    setNotice(
                      error ? "Falha no envio." : "Confira seu e-mail.",
                    );
                  } catch {
                    setNotice(
                      "Não foi possível conectar ao serviço de acesso.",
                    );
                  } finally {
                    setPending(false);
                  }
                }}
              >
                <label htmlFor="email">E-mail</label>
                <input
                  required
                  id="email"
                  readOnly={pending}
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
                {(localAuth || hosted) && (
                  <>
                    <label htmlFor="password">
                      Senha (mínimo de 10 caracteres)
                    </label>
                    <input
                      id="password"
                      name="password"
                      type="password"
                      required
                      minLength={10}
                      autoComplete={
                        register ? "new-password" : "current-password"
                      }
                    />
                  </>
                )}
                <button disabled={pending}>
                  {pending
                    ? "Aguarde…"
                    : localAuth || hosted
                      ? register
                        ? "Cadastrar"
                        : "Entrar"
                      : "Receber link de acesso"}
                </button>
                {(localAuth || hosted) && !register && (
                  <button
                    className="forgot"
                    type="button"
                    disabled={pending}
                    onClick={() => {
                      setNotice("");
                      setRecover("request");
                    }}
                  >
                    Esqueci minha senha
                  </button>
                )}
                {(localAuth || hosted) && (
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => {
                      setRegister(!register);
                      setNotice("");
                    }}
                  >
                    {register
                      ? "Já tenho conta"
                      : hosted
                        ? "Criar conta"
                        : "Criar conta local"}
                  </button>
                )}
              </form>
            )}
            <p role="status">{notice}</p>
          </details>
        )}
      </aside>
      <MapView
        guidance={journey.settings}
        speed={library.data.speed}
        eco={library.data.eco}
        highlight={
          highlight && highlight.route === current?.route
            ? highlight.point
            : undefined
        }
        checking={!settled || searching}
        region={region}
        points={points}
        items={draft ? [...items, { type, p: draft }] : items}
        alerts={current?.alerts ?? []}
        session={session}
        reroute={demo ? undefined : reroute}
        route={current?.route}
        adding={adding}
        onPick={pick}
      />
      {!hasRoutes && !demo && (
        <button
          className="report"
          disabled={busy}
          onClick={() => {
            report.current?.click();
            if (!adding)
              requestAnimationFrame(() =>
                report.current?.scrollIntoView({ block: "center" }),
              );
          }}
        >
          <Icon name="alert" />
          {adding ? "Cancelar" : "Registrar obstáculo"}
        </button>
      )}
    </main>
  );
}
