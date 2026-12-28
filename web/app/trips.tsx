import { useState, useEffect } from "react";
import type { Point, Result } from "../../src/routing";
import { mobileBridge } from "./mobile-navigation";

export const quality = (m: number) =>
  m <= 15 ? "Bom" : m <= 30 ? "Regular" : "Ruim";
export const minutes = (m: number, speed: number) =>
  Math.max(1, Math.ceil((m * 0.06) / speed));
type Place = { point: Point; label: string };
type Trip = [Place, Place];
type Library = {
  home?: Place;
  work?: Place;
  history: Trip[];
  speed: number;
  eco: boolean;
};
const empty: Library = { history: [], speed: 4, eco: false };
export function validPoint(p: unknown): p is Point {
  return (
    Array.isArray(p) &&
    p.length === 2 &&
    p.every(Number.isFinite) &&
    Math.abs(p[0]) <= 90 &&
    Math.abs(p[1]) <= 180
  );
}
function place(p: Place) {
  return validPoint(p?.point) && typeof p.label === "string";
}
export function parseTrip(hash: string) {
  if (!hash.startsWith("#trajeto=")) return;
  const coords = hash.slice(9).split(",");
  if (coords.length !== 4 || coords.some((v) => !v.trim())) return;
  const a = coords.slice(0, 2).map(Number),
    b = coords.slice(2).map(Number);
  if (validPoint(a) && validPoint(b)) return [a, b] as [Point, Point];
}
export function useLibrary(account: string) {
  const id = account || "local",
    key = "rota-trips-v1:" + id;
  const [saved, set] = useState({ key: "", data: empty }),
    [error, warn] = useState("");
  const data = saved.key === key ? saved.data : empty;
  useEffect(() => {
    warn("");
    try {
      const v = JSON.parse(localStorage.getItem(key) || "null");
      set({
        key,
        data: {
          home: place(v?.home) ? v.home : undefined,
          work: place(v?.work) ? v.work : undefined,
          speed: [1, 2, 3, 4, 5, 6, 8, 10, 12].includes(v?.speed) ? v.speed : 4,
          eco: v?.eco === true,
          history: Array.isArray(v?.history)
            ? v.history
                .filter(
                  (t: Trip) =>
                    Array.isArray(t) && t.length === 2 && t.every(place),
                )
                .slice(0, 10)
            : [],
        },
      });
    } catch {
      warn("Não foi possível abrir os trajetos salvos.");
    }
  }, [key]);
  function save(change: Partial<Library>) {
    const next = { ...data, ...change };
    set({ key, data: next });
    try {
      localStorage.setItem(key, JSON.stringify(next));
      warn("");
    } catch {
      warn("Sem espaço para salvar as alterações neste dispositivo.");
    }
  }
  function label(point: Point): Place {
    try {
      const recent: Place[] = JSON.parse(
        localStorage.getItem("rota-addresses-v1:" + id) || "[]",
      );
      const found = recent.find(
        (p) => place(p) && String(p.point) === String(point),
      );
      if (found) return { point, label: found.label };
    } catch {}
    return { point, label: point.map((n) => n.toFixed(5)).join(", ") };
  }
  function remember(a: Point, b: Point) {
    save({
      history: [
        [label(a), label(b)],
        ...data.history.filter(
          (t) =>
            String(t[0].point) !== String(a) ||
            String(t[1].point) !== String(b),
        ),
      ].slice(0, 10) as Trip[],
    });
  }
  return { data, save, label, remember, error };
}
export function Trips({
  library,
  points,
  restore,
  disabled,
}: {
  library: ReturnType<typeof useLibrary>;
  points: (Point | null)[];
  restore: (p: (Point | null)[]) => void;
  disabled: boolean;
}) {
  const { data, save, label, error } = library;
  return (
    <details className="tools">
      <summary>Favoritos e trajetos recentes</summary>
      <small>
        Salvos neste dispositivo. Selecione um ponto para definir um favorito.
      </small>
      {(["home", "work"] as const).map((k) => {
        const spot = data[k];
        const title = k === "home" ? "Casa" : "Trabalho";
        return (
          <section key={k}>
            <strong>{title}</strong> {spot?.label}
            <div>
              {spot ? (
                <>
                  <button
                    disabled={disabled}
                    onClick={() => restore([spot.point, points[1]])}
                  >
                    Sair daqui
                  </button>
                  <button
                    disabled={disabled}
                    onClick={() => restore([points[0], spot.point])}
                  >
                    Ir para cá
                  </button>
                  <button
                    aria-label={"Remover " + title}
                    onClick={() => save({ [k]: undefined })}
                  >
                    ×
                  </button>
                </>
              ) : (
                points.map((p, i) => (
                  <button
                    key={i}
                    disabled={!p || disabled}
                    onClick={() => p && save({ [k]: label(p) })}
                  >
                    Salvar {i ? "destino" : "origem"}
                  </button>
                ))
              )}
            </div>
          </section>
        );
      })}
      <strong>Histórico de rotas</strong>
      {data.history.length === 0 && (
        <small>Seu próximo trajeto calculado aparecerá aqui.</small>
      )}
      {data.history.map(([a, b], i) => (
        <div key={i}>
          <button
            disabled={disabled}
            onClick={() => restore([a.point, b.point])}
          >
            {a.label} → {b.label}
          </button>
          <button
            aria-label={"Remover trajeto " + (i + 1)}
            onClick={() =>
              save({ history: data.history.filter((_, j) => i !== j) })
            }
          >
            ×
          </button>
        </div>
      ))}
      {error && <p role="alert">{error}</p>}
    </details>
  );
}
export function Pace({ library }: { library: ReturnType<typeof useLibrary> }) {
  const { save, data } = library;
  return (
    <details className="tools">
      <summary>
        Ritmo · {data.speed} km/h{data.eco ? " · Econômico" : ""}
      </summary>
      <div>
        {[1, 2, 3, 4, 5, 6, 8, 10, 12].map((speed) => (
          <button
            key={speed}
            aria-pressed={speed === data.speed}
            onClick={() => save({ speed })}
          >
            {speed} km/h
          </button>
        ))}
      </div>
      <small>
        Tempo estimado sem paradas. Preferências salvas neste dispositivo.
      </small>
      <button aria-pressed={data.eco} onClick={() => save({ eco: !data.eco })}>
        Economia de bateria · {data.eco ? "Ativa" : "Desativada"}
      </button>
      <small>
        Na próxima navegação, o GPS poderá atualizar com menos frequência e
        atrasar avisos.
      </small>
    </details>
  );
}
export function Compare({
  rows,
  speed,
  select,
  selected,
}: {
  rows: Result[];
  speed: number;
  select: (i: number) => void;
  selected: Result;
}) {
  const peaks = rows.map((r) => r.route.terrain?.peak ?? Infinity);
  return (
    <section className="tools">
      <h3>Comparar acessibilidade</h3>
      <ol className="route-cards">
        {rows.map(({ route: r, alerts }, i) => {
          const peak = r.terrain?.peak;
          const active = selected === rows[i];
          const shortest = r.m === Math.min(...rows.map((v) => v.route.m));
          const flat = peak !== undefined && peak === Math.min(...peaks);
          const fewer =
            alerts.length === Math.min(...rows.map((v) => v.alerts.length));
          const tags = [
            rows[i].priority.length === 0 &&
              rows.some((row) => row.priority.length > 0) &&
              "Sem barreiras prioritárias registradas",
            shortest && rows.some((v) => v.route.m > r.m) && "Mais curta",
            flat &&
              peaks.some((x) => Number.isFinite(x) && x > peak) &&
              "Mais plana medida",
            fewer &&
              rows.some((v) => v.alerts.length > alerts.length) &&
              "Menos relatos",
          ].filter(Boolean);
          return (
            <li key={i}>
              <button
                type="button"
                aria-pressed={active}
                onClick={() => select(i)}
              >
                <strong>Rota {i + 1}</strong>
                <span>{active ? "✓ Selecionada" : "Selecionar"}</span>
              </button>
              <dl>
                {[
                  ["Distância", r.m.toLocaleString("pt-BR") + " m"],
                  ["Tempo", minutes(r.m, speed) + " min"],
                  [
                    "Inclinação máx.",
                    peak === undefined
                      ? "Sem dados"
                      : peak.toLocaleString("pt-BR", {
                          maximumFractionDigits: 2,
                        }) +
                        "% · " +
                        (peak < 3
                          ? "Plana"
                          : peak <= 8
                            ? "Moderada"
                            : "Íngreme"),
                  ],
                  ["Escadas", alerts.filter((o) => o.type === "Escada").length],
                  ["Barreiras", alerts.length],
                ].map(([name, value]) => (
                  <div key={name}>
                    <dt>{name}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
              {tags.length > 0 && <small>{tags.join(" · ")}</small>}
            </li>
          );
        })}
      </ol>
      <small>
        Contamos relatos disponíveis a até 25 m da rota. Trechos sem relatos
        podem ter obstáculos. A comparação de inclinação considera apenas rotas
        medidas.
      </small>
    </section>
  );
}
export function Share({ a, b }: { a: Point; b: Point }) {
  const [link, set] = useState("");
  return (
    <section className="tools">
      <button
        onClick={async () => {
          const url =
            location.origin +
            location.pathname +
            "#trajeto=" +
            [...a, ...b].map((n) => n.toFixed(6)).join(",");
          const text =
            "Confira origem e destino no Rota Acessível. Recalcule com suas preferências.";
          set(url);
          if (mobileBridge()) mobileBridge()?.postMessage("share:" + url);
          else if (navigator.share)
            try {
              await navigator.share({ text, url });
            } catch {}
        }}
      >
        Compartilhar origem e destino
      </button>
      <small>
        O link inclui as coordenadas dos dois pontos. O caminho será
        recalculado.
      </small>
      {link && (
        <>
          <input
            aria-label="Link do trajeto"
            readOnly
            value={link}
            onFocus={(e) => e.target.select()}
          />
          <a
            target="_blank"
            rel="noreferrer"
            href={"https://wa.me/?text=" + encodeURIComponent(link)}
          >
            Enviar por WhatsApp
          </a>
        </>
      )}
    </section>
  );
}
export function Connection() {
  const [offline, set] = useState(false);
  useEffect(() => {
    const update = () => set(!navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  return offline ? (
    <div className="connection" role="alert">
      Sem internet · Busca, relevo e recálculo indisponíveis. O GPS pode
      continuar ativo.
    </div>
  ) : null;
}
