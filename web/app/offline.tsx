import { useState, useEffect } from "react";
import type { Point, Route } from "../../src/routing";
import { validPoint } from "./trips";
type Area = {
  name: string;
  center: Point;
  roads: Point[][];
  path: Point[];
  date: string;
};
const base = process.env.NEXT_PUBLIC_PAGES_PATH || "";
export function Offline({
  center,
  route,
  name,
}: {
  center?: Point;
  route?: Route;
  name: string;
}) {
  const [areas, set] = useState<Area[]>([]),
    [status, note] = useState(""),
    [busy, wait] = useState(false),
    [view, show] = useState<Area>();
  useEffect(() => {
    try {
      const list = JSON.parse(localStorage.getItem("rota-offline") || "[]");
      if (!Array.isArray(list)) throw Error();
      const valid = list.filter(
        (a: Area) =>
          typeof a?.name === "string" &&
          typeof a.date === "string" &&
          validPoint(a.center) &&
          Array.isArray(a.path) &&
          a.path.every(validPoint) &&
          Array.isArray(a.roads) &&
          a.roads.every(
            (line) => Array.isArray(line) && line.every(validPoint),
          ),
      );
      set(valid);
      if (valid.length !== list.length)
        note(
          "Alguns mapas salvos estão incompletos. Baixe essas regiões novamente.",
        );
    } catch {
      note("Não foi possível abrir os mapas.");
    }
  }, []);
  function store(list: Area[]) {
    localStorage.setItem("rota-offline", JSON.stringify(list));
    set(list);
  }
  async function download() {
    if (!center) return;
    wait(true);
    note("Baixando ruas e preparando a consulta offline…");
    try {
      if (
        !("serviceWorker" in navigator) ||
        process.env.NODE_ENV !== "production"
      )
        throw Error("production");
      let timeout: ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([
          navigator.serviceWorker
            .register(base + "/rota-offline.js")
            .then(() => navigator.serviceWorker.ready),
          new Promise<never>((_, reject) => {
            timeout = setTimeout(() => reject(Error("offline")), 15000);
          }),
        ]);
      } finally {
        clearTimeout(timeout);
      }
      const [y, x] = center;
      const query =
        "[out:json][timeout:18];way[highway](" +
        (y - 0.009) +
        "," +
        (x - 0.009) +
        "," +
        (y + 0.009) +
        "," +
        (x + 0.009) +
        ");out geom(" +
        (y - 0.01) +
        "," +
        (x - 0.01) +
        "," +
        (y + 0.01) +
        "," +
        (x + 0.01) +
        ");";
      const res = await fetch("https://overpass-api.de/api/interpreter", {
        method: "POST",
        body: new URLSearchParams({ data: query }),
        signal: AbortSignal.timeout(25000),
      });
      if (!res.ok) throw Error();
      const { elements } = await res.json();
      const roads: Point[][] = [];
      for (const way of elements) {
        let line: Point[] = [];
        for (const p of way.geometry ?? []) {
          if (!p) {
            if (line.length > 1) roads.push(line);
            line = [];
            continue;
          }
          line.push([+p.lat.toFixed(5), +p.lon.toFixed(5)]);
        }
        if (line.length > 1) roads.push(line);
      }
      if (!roads.length) throw Error();
      const area = {
        center,
        roads,
        name,
        path: route?.path ?? [],
        date: new Date().toLocaleDateString("pt-BR"),
      };
      store([
        area,
        ...areas.filter((a) => String(a.center) !== String(center)),
      ]);
      show(area);
      note("Mapa salvo neste dispositivo.");
    } catch (e) {
      note(
        e instanceof Error && e.message === "production"
          ? "Requer o site publicado com suporte offline."
          : "Falha ao baixar. Confira a conexão, a cobertura e o espaço disponível.",
      );
    } finally {
      wait(false);
    }
  }
  return (
    <details className="tools">
      <summary>Mapas offline · {areas.length}</summary>
      <small>
        Ruas em cerca de 2 km ao redor da origem ou cidade. O download envia
        essa área ao Overpass e salva o traçado selecionado neste dispositivo.
        Sem cálculo offline.
      </small>
      <button disabled={busy || !center} onClick={download}>
        {center ? "Baixar região · " + name : "Escolha uma cidade ou origem"}
      </button>
      <p role="status">{status}</p>
      {areas.map((a, i) => (
        <div key={i}>
          <button onClick={() => show(a)}>
            {a.name} · {a.date} · {a.center.map((n) => n.toFixed(3)).join(", ")}
          </button>
          <button
            aria-label={"Remover mapa " + a.name}
            disabled={busy}
            onClick={() => {
              try {
                store(areas.filter((v) => v !== a));
                if (view === a) show(undefined);
              } catch {
                note("Não foi possível excluir.");
              }
            }}
          >
            ×
          </button>
        </div>
      ))}
      {view && (
        <>
          <a href={base + "/offline.html#" + areas.indexOf(view)}>
            Ver ruas da região selecionada
          </a>
          <small>© OpenStreetMap e colaboradores · ODbL</small>
        </>
      )}
      {areas.length > 0 && !view && (
        <a href={base + "/offline.html"}>Abrir consulta offline</a>
      )}
    </details>
  );
}
