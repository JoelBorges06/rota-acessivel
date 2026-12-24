import { useEffect, useRef, useState, useMemo } from "react";
import type { Result } from "../../src/routing";
import { unreported } from "../../src/coverage";
import Icon from "./planner-icon";
import { outside } from "./picker";
import { showDialog } from "./dialog";

export function Reading() {
  const modal = useRef<HTMLDialogElement>(null);
  const [options, set] = useState({ contrast: false, large: false });
  useEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem("rota-reading") || "{}");
      set({ contrast: stored.contrast === true, large: stored.large === true });
    } catch {}
  }, []);
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("contrast-mode", options.contrast);
    root.classList.toggle("large-mode", options.large);
    return () => root.classList.remove("contrast-mode", "large-mode");
  }, [options]);
  return (
    <>
      <button
        className="reading"
        aria-label="Acessibilidade visual"
        aria-haspopup="dialog"
        onClick={() => showDialog(modal.current)}
      >
        Aa
      </button>
      <dialog
        className="reader"
        ref={modal}
        aria-label="Acessibilidade visual"
        onClick={outside}
      >
        <div className="between">
          <h2 tabIndex={-1}>Acessibilidade visual</h2>
          <button
            className="dismiss"
            aria-label="Fechar"
            onClick={() => modal.current?.close()}
          >
            <Icon name="close" />
          </button>
        </div>
        <p>Ajuste a leitura neste dispositivo.</p>
        {(["large", "contrast"] as const).map((key) => (
          <button
            key={key}
            type="button"
            className="read-toggle"
            aria-pressed={options[key]}
            onClick={() => {
              const next = { ...options, [key]: !options[key] };
              set(next);
              try {
                localStorage.setItem("rota-reading", JSON.stringify(next));
              } catch {}
            }}
          >
            {key === "large" ? "Texto ampliado" : "Tema escuro"}
            <span>{options[key] ? "Ativado" : "Desativado"}</span>
          </button>
        ))}
        <button className="go" onClick={() => modal.current?.close()}>
          Concluir
        </button>
      </dialog>
    </>
  );
}
export function Assessment({
  result,
  settled,
  gap,
}: {
  result: Result;
  settled: boolean;
  gap: boolean;
}) {
  const { route, alerts, priority } = result;
  const missing = useMemo(
    () => unreported(route.path, alerts),
    [route.path, alerts],
  );
  const status = priority.length
    ? "Barreira prioritária"
    : !settled
      ? "Analisando trajeto"
      : gap || !route.terrain
        ? "Dados incompletos"
        : alerts.length
          ? "Há obstáculos registrados"
          : "Sem relatos no percurso";
  return (
    <section
      className="assessment"
      aria-label="Acessibilidade da rota selecionada"
    >
      <h3>
        <Icon name="shield" />
        Acessibilidade do trajeto
      </h3>
      <div id="access-report" role="status">
        <strong>{status}</strong>
        <p>
          {alerts.length} {alerts.length === 1 ? "registro" : "registros"} ·{" "}
          {priority.length}{" "}
          {priority.length === 1 ? "prioritário" : "prioritários"}
        </p>
        <p>
          {route.terrain
            ? "Inclinação máxima estimada de " +
              route.terrain.peak.toLocaleString("pt-BR", {
                maximumFractionDigits: 2,
              }) +
              "%"
            : settled
              ? "Sem estimativa de inclinação para o trajeto completo."
              : "Verificando inclinação…"}
        </p>
        {priority.length > 0 && (
          <p>
            Confira antes de sair:{" "}
            {[...new Set(priority.map((o) => o.type))].join(", ")}.
          </p>
        )}
      </div>
      {missing.length > 0 && (
        <details>
          <summary>Trechos sem relatos próximos ({missing.length})</summary>
          <p>
            Distâncias desde a origem, sem registro de obstáculo a até 25 m do
            percurso estimado.
          </p>
          <ul>
            {missing.map(([a, b]) => (
              <li key={a}>
                De {Math.round(a)} m a {Math.round(b)} m
              </li>
            ))}
          </ul>
        </details>
      )}
      <small>
        A ausência de relatos não garante passagem livre. Confira as condições
        no local.
      </small>
    </section>
  );
}
