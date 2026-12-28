import { useState, useEffect, useMemo } from "react";
import { slopeSegments, type Point, type Result } from "../../src/routing";
import { minutes, validPoint } from "./trips";
import { mobileBridge } from "./mobile-navigation";
import "./journey.css";

const defaults = { advance: 45, haptic: false, simple: false, resume: false };
export type Settings = typeof defaults & { key: string };
const choices = [25, 45, 75, 100];
export function forgetTrip(key: string) {
  try {
    localStorage.removeItem(key);
  } catch {}
}
export function checkpoint(key: string, start: Point, end: Point) {
  try {
    localStorage.setItem(key, JSON.stringify({ start, end, time: Date.now() }));
  } catch {}
}
export function useJourney(account: string) {
  const key = "rota-interrompida-" + account;
  const [state, set] = useState<Settings>({ ...defaults, key: "" });
  const [trip, save] = useState<{ key: string; points: [Point, Point] }>();
  const [native, detect] = useState(false);
  const [error, warn] = useState(false);
  useEffect(() => {
    const sync = () =>
      detect(
        !!mobileBridge() &&
          !!(window as Window & { rotaJourney?: boolean }).rotaJourney,
      );
    sync();
    window.addEventListener("rota-version", sync);
    save(undefined);
    try {
      const data = JSON.parse(localStorage.getItem(key + "-options") || "{}");
      const settings = {
        key,
        simple: data.simple === true,
        haptic: data.haptic === true,
        resume: data.resume === true,
        advance: choices.includes(data.advance) ? data.advance : 45,
      };
      set(settings);
      const saved = JSON.parse(localStorage.getItem(key) || "null");
      const age = Date.now() - saved?.time;
      if (
        settings.resume &&
        validPoint(saved?.start) &&
        validPoint(saved?.end) &&
        age >= 0 &&
        age < 7200000
      )
        save({ key, points: [saved.start, saved.end] });
      else forgetTrip(key);
    } catch {
      forgetTrip(key);
      warn(true);
    }
    return () => window.removeEventListener("rota-version", sync);
  }, [key]);
  const settings = state.key === key ? state : { ...defaults, key };
  function discard() {
    forgetTrip(key);
    save(undefined);
  }
  function change(patch: Partial<typeof defaults>) {
    const next = { ...settings, ...patch };
    set(next);
    if (!next.resume) discard();
    try {
      localStorage.setItem(key + "-options", JSON.stringify(next));
      warn(false);
    } catch {
      warn(true);
    }
  }
  const controls = (
    <details className="journey-options">
      <summary>Alertas e navegação</summary>
      <p>Antecedência para ladeiras e obstáculos</p>
      <div className="cue-distance">
        {choices.map((n) => (
          <button
            key={n}
            aria-pressed={settings.advance === n}
            onClick={() => change({ advance: n })}
          >
            {n} m
          </button>
        ))}
      </div>
      <small>Distâncias aproximadas. As curvas têm aviso próprio.</small>
      <label>
        <input
          type="checkbox"
          checked={settings.simple}
          onChange={(e) => change({ simple: e.target.checked })}
        />
        Navegação simplificada
      </label>
      {native && (
        <label>
          <input
            type="checkbox"
            checked={settings.haptic}
            onChange={(e) => change({ haptic: e.target.checked })}
          />
          Vibrar em curvas, riscos e chegada
        </label>
      )}
      <label>
        <input
          type="checkbox"
          checked={settings.resume}
          onChange={(e) => change({ resume: e.target.checked })}
        />
        Permitir retomar o trajeto
      </label>
      <small>
        Guarda a última posição e o destino neste dispositivo para retomar em
        até 2 horas. Ao encerrar, os pontos de retomada são apagados.
      </small>
      {error && (
        <p role="alert">
          Armazenamento local indisponível. A retomada pode falhar.
        </p>
      )}
    </details>
  );
  return {
    settings,
    controls,
    discard,
    points: trip?.key === key ? trip.points : undefined,
  };
}

export function Overview({
  result,
  speed,
  blocked,
  limit,
  gap,
}: {
  result: Result;
  speed: number;
  blocked: boolean;
  limit: number | null;
  gap: boolean;
}) {
  const { route, alerts, priority } = result;
  const totals = useMemo(() => {
    const lengths = { flat: 0, moderate: 0, steep: 0 };
    for (const piece of slopeSegments(route))
      if (piece.band !== "unknown") lengths[piece.band] += piece.meters;
    return Object.values(lengths);
  }, [route]);
  const total = totals.reduce((a, b) => a + b, 0);
  const format = (v: number) =>
    v.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
  return (
    <section className="overview" aria-label="Resumo da rota">
      <h3>Resumo da rota</h3>
      <dl>
        {[
          [minutes(route.m, speed) + " min", "Duração"],
          [
            route.m >= 1000 ? format(route.m / 1000) + " km" : route.m + " m",
            "Distância",
          ],
          [
            route.terrain ? format(route.terrain.peak) + "%" : "—",
            "Inclinação máx.",
          ],
        ].map(([value, label]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {total > 0 ? (
        <>
          <div className="bands" aria-hidden="true">
            {totals.map((m, i) => (
              <i key={i} style={{ flex: m }} />
            ))}
          </div>
          <div className="band-labels">
            {totals.map((m, i) => (
              <span key={i}>
                {m > 0 && m / total < 0.01 ? "<1" : format((m * 100) / total)}%{" "}
                {["plano", "moderado", "íngreme"][i]}
              </span>
            ))}
          </div>
          {limit !== null && !gap && (
            <p>
              Dentro do limite estimado de {format(limit)}% nos trechos
              avaliados.
            </p>
          )}
        </>
      ) : (
        <p>Sem dados de inclinação.</p>
      )}
      {priority.length > 0 && (
        <p role="alert">
          {blocked
            ? "Todas as opções avaliadas têm barreiras prioritárias."
            : "Esta opção tem barreiras prioritárias."}{" "}
          {Array.from(new Set(priority.map((o) => o.type))).join(", ")}. Confira
          antes de sair.
        </p>
      )}
      {alerts.some((o) => o.type === "Escada") ? (
        <p>Há escada registrada.</p>
      ) : (
        <p>Sem registro de escadas. Pode haver barreiras sem relato.</p>
      )}
    </section>
  );
}
