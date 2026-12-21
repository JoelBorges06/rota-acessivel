"use client";
import dynamic from "next/dynamic";
import { useState, useEffect, useMemo, useRef } from "react";
import { createClient } from "@supabase/supabase-js";
import { rank, type Route, type Obstacle, type Point } from "../../src/routing";
import sample from "../../data/salvador.json";
const MapView = dynamic(() => import("./map"), { ssr: false });
const pilot = sample as Route[];
const types = [
  "Escada",
  "Rampa danificada",
  "Travessia sem rampa",
  "Subida íngreme",
  "Calçada estreita",
  "Buraco",
  "Piso irregular",
  "Falta de piso tátil",
  "Travessia sem sinal sonoro",
];
const profiles: Record<string, number[]> = {
  "Sem preferência": [],
  "Cadeira de rodas": [0, 1, 2, 3, 4, 5, 6],
  "Bengala ou andador": [0, 1, 2, 3, 5, 6],
  "Mobilidade reduzida": [0, 3, 5, 6],
  "Deficiência visual": [5, 6, 7, 8],
  "Carrinho de bebê": [0, 1, 2, 4, 5, 6],
};
const url = process.env.NEXT_PUBLIC_SUPABASE_URL,
  key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const auth = url && key ? createClient(url, key) : null;
const api = process.env.NEXT_PUBLIC_API || "http://localhost:3001";
const localKey = "rota-v1";
function local() {
  try {
    return JSON.parse(localStorage.getItem(localKey) || "[]") as Obstacle[];
  } catch {
    return [];
  }
}
export default function Page() {
  const [points, setPoints] = useState<Point[]>([]),
    [routes, setRoutes] = useState<Route[]>([]),
    [selected, select] = useState(0);
  const [reports, setReports] = useState<Obstacle[]>([]),
    [demo, setDemo] = useState(false),
    [trial, setTrial] = useState<Obstacle[]>([]);
  const [profile, setProfile] = useState("Cadeira de rodas"),
    [avoid, setAvoid] = useState(types.slice(0, 7));
  const [type, setType] = useState("Escada"),
    [draft, setDraft] = useState<Point>(),
    [adding, setAdding] = useState(false);
  const [msg, say] = useState("Amplie o mapa e toque na origem e no destino."),
    [token, setToken] = useState(""),
    [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const seq = useRef(0);
  const items = demo ? trial : reports;
  const ranked = useMemo(
    () => rank(routes, items, avoid),
    [routes, items, avoid],
  );
  const current = ranked[selected] || ranked[0];
  async function request(resource: string, method = "GET", body?: unknown) {
    const res = await fetch(api + "/" + resource, {
      method,
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) throw Error();
    return res.json();
  }
  useEffect(() => {
    const sub = auth?.auth.onAuthStateChange((_, s) =>
      setToken(s?.access_token || ""),
    );
    return () => sub?.data.subscription.unsubscribe();
  }, []);
  useEffect(() => {
    let live = true;
    setReports([]);
    if (!token) setReports(local());
    else
      request("obstacles")
        .then((list) => {
          if (live) setReports(list);
        })
        .catch(() => say("Não foi possível acessar seus registros."));
    return () => {
      live = false;
    };
  }, [token]);
  function reset(example: boolean) {
    seq.current++;
    setBusy(false);
    setAdding(false);
    setDraft(undefined);
    setTrial([]);
    setDemo(example);
    select(0);
    setPoints(example ? [pilot[0].path[0], pilot[0].path.at(-1)!] : []);
    setRoutes(example ? pilot : []);
    say(
      example
        ? "Exemplo de Salvador. Registros temporários."
        : "Amplie o mapa e toque na origem e no destino.",
    );
  }
  function pick(p: Point) {
    if (adding) {
      setDraft(p);
      return;
    }
    if (points.length >= 2 || busy) return;
    setPoints([...points, p]);
    say(
      points.length
        ? "Calcule o percurso entre A e B."
        : "Agora marque o destino.",
    );
  }
  async function calculate() {
    const n = ++seq.current;
    setBusy(true);
    say("Calculando…");
    try {
      const coords = points.map(([y, x]) => x + "," + y).join(";");
      const res = await fetch(
        "https://routing.openstreetmap.de/routed-foot/route/v1/driving/" +
          coords +
          "?overview=full&geometries=geojson&alternatives=true",
        { signal: AbortSignal.timeout(15000) },
      );
      const data = await res.json();
      if (!data.routes?.length) throw Error();
      if (n !== seq.current) return;
      setRoutes(
        data.routes.map(
          (r: {
            distance: number;
            duration: number;
            geometry: { coordinates: Point[] };
          }) => ({
            m: Math.round(r.distance),
            min: Math.max(1, Math.round(r.duration / 60)),
            path: r.geometry.coordinates.map(([x, y]) => [y, x]),
          }),
        ),
      );
      select(0);
      say("Opções a pé calculadas. Confira as barreiras.");
    } catch {
      if (n === seq.current)
        say("Não foi possível calcular. Confira a conexão e os pontos.");
    } finally {
      if (n === seq.current) setBusy(false);
    }
  }
  async function change(remove?: number) {
    if (busy) return;
    setBusy(true);
    const added = { type, p: draft! };
    try {
      let next =
        remove === undefined
          ? [added, ...items]
          : items.filter((_, i) => i !== remove);
      if (demo) setTrial(next);
      else {
        if (token) {
          if (remove === undefined) await request("obstacles", "POST", added);
          else await request("obstacles/" + items[remove].id, "DELETE");
          next = await request("obstacles");
        } else localStorage.setItem(localKey, JSON.stringify(next));
        setReports(next);
      }
      select(0);
      setDraft(undefined);
      setAdding(false);
      say(
        demo
          ? "Simulação atualizada. Nenhum registro real foi alterado."
          : "Registros atualizados.",
      );
    } catch {
      say(
        "Falha ao atualizar os registros. Confira a conexão ou o armazenamento.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="grid md:grid-cols-[390px_1fr] md:h-dvh">
      <aside className="order-2 md:order-first overflow-auto bg-white p-5 shadow-lg">
        <header className="flex justify-between items-center">
          <h1 className="font-bold text-2xl tracking-tight">
            Rota<span className="text-emerald-800">Acessível</span>
          </h1>
          <span className="rounded-full bg-teal-50 text-teal-900 text-xs px-3 py-2">
            {demo ? "Demonstração" : token ? "Minha conta" : "Local"}
          </span>
        </header>
        <h2 className="font-semibold text-xl mt-5">Planeje seu caminho</h2>
        <label htmlFor="profile">Como você se desloca?</label>
        <select
          id="profile"
          value={profile}
          onChange={(e) => {
            setProfile(e.target.value);
            select(0);
            setAvoid(profiles[e.target.value].map((i) => types[i]));
          }}
        >
          {Object.keys(profiles).map((p) => (
            <option key={p}>{p}</option>
          ))}
          <option disabled>Personalizado</option>
        </select>
        <details className="my-3">
          <summary className="cursor-pointer font-medium text-teal-800">
            Ajustar barreiras prioritárias
          </summary>
          {types.map((t) => (
            <label key={t} className="flex gap-2 items-center">
              <input
                style={{ width: 21, minHeight: 21, height: 21 }}
                type="checkbox"
                checked={avoid.includes(t)}
                onChange={() => {
                  setProfile("Personalizado");
                  select(0);
                  setAvoid(
                    avoid.includes(t)
                      ? avoid.filter((v) => v !== t)
                      : [...avoid, t],
                  );
                }}
              />
              {t}
            </label>
          ))}
          <small>Obras e calçadas bloqueadas sempre contam.</small>
        </details>
        <div className="bg-slate-50 rounded-xl p-3 text-sm leading-7">
          {["Origem", "Destino"].map((n, i) => (
            <div key={n}>
              <strong>{i ? "B" : "A"} · </strong>
              {demo
                ? i
                  ? "Morro do Cristo"
                  : "Farol da Barra"
                : points[i]?.map((v) => v.toFixed(5)).join(", ") ||
                  n + " no mapa"}
            </div>
          ))}
        </div>
        <div className="flex gap-2 my-3">
          <button
            className="primary flex-1"
            disabled={busy || (!demo && points.length < 2)}
            onClick={() => (demo ? reset(false) : calculate())}
          >
            {demo ? "Sair da demonstração" : "Calcular rota"}
          </button>
          {!demo && (
            <button disabled={busy} onClick={() => reset(false)}>
              Limpar
            </button>
          )}
        </div>
        {!demo && (
          <button
            className="w-full text-teal-800"
            disabled={busy}
            onClick={() => reset(true)}
          >
            Testar exemplo em Salvador →
          </button>
        )}
        <p role="status" className="text-sm py-3">
          {msg}
        </p>
        {ranked.map((v, i) => (
          <button
            key={i}
            className="card"
            aria-pressed={v === current}
            onClick={() => select(i)}
          >
            <strong>
              {v.route.min} min · {v.route.m} m
            </strong>
            <small>
              {v.alerts.length} registro(s) · {v.priority.length} prioritário(s)
            </small>
          </button>
        ))}
        {!!current?.alerts.length && (
          <p className="p-3 bg-orange-50 text-orange-900">
            {current.alerts.map((o) => o.type).join(", ")}
          </p>
        )}
        {demo && (
          <button
            className="w-full mb-2"
            disabled={busy}
            onClick={() => {
              setAdding(true);
              setDraft([-13.00999, -38.5306]);
              setType("Escada");
            }}
          >
            Testar escada na orla
          </button>
        )}
        <button
          className="w-full"
          disabled={busy}
          onClick={() => {
            setAdding(!adding);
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
            <label htmlFor="type">Tipo de obstáculo</label>
            <select
              id="type"
              value={type}
              onChange={(e) => setType(e.target.value)}
            >
              {[...types, "Calçada bloqueada", "Obra na via"].map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
            <small>
              {draft?.map((v) => v.toFixed(5)).join(", ") || "Posição pendente"}
            </small>
            <button
              className="primary w-full my-2"
              disabled={!draft || busy}
              onClick={() => change()}
            >
              {demo ? "Aplicar teste" : "Salvar obstáculo"}
            </button>
          </section>
        )}
        {items.map((o, i) => (
          <div className="flex justify-between items-center my-2" key={i}>
            {o.type}
            <button
              disabled={busy}
              onClick={() => {
                if (confirm("Excluir este obstáculo?")) change(i);
              }}
            >
              Excluir
            </button>
          </div>
        ))}
        <small className="mt-4">
          Rotas a pé. Só analisamos os registros disponíveis a até 25 m. Um
          trecho sem relatos pode ter barreiras. Coordenadas da rota são
          enviadas ao OSRM.
        </small>
        {auth && !demo && (
          <details>
            <summary>Conta</summary>
            {token ? (
              <button onClick={() => auth.auth.signOut()}>Sair</button>
            ) : (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const { error } = await auth.auth.signInWithOtp({
                    email,
                    options: { emailRedirectTo: location.origin },
                  });
                  say(error ? "Falha no envio." : "Confira seu e-mail.");
                }}
              >
                <label htmlFor="email">E-mail</label>
                <input
                  required
                  id="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
                <button>Receber link de acesso</button>
              </form>
            )}
          </details>
        )}
      </aside>
      <MapView
        points={points}
        items={draft ? [...items, { type, p: draft }] : items}
        route={current?.route}
        onPick={pick}
      />
    </main>
  );
}
