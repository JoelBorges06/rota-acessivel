import { GpsSettings, useGpsCheck } from "./gps-check";
import type { GpsFix } from "./address";
import { useEffect, useRef, useState, useMemo } from "react";
import { brazil, gpsProblem, position, type Area } from "./location";
import states from "./estados.json";
import { Tick, moveChoice, outside } from "./picker";
import Icon from "./planner-icon";
type City = [number, string, keyof typeof states, number, number];
const label = (c: City) => c[1] + ", " + c[2];
const normalize = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
const key = "rota-region-v1";
const currentKey = "rota-active-region";
function remembered(): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(list)
      ? list.filter((id) => typeof id === "string").slice(0, 5)
      : [];
  } catch {
    return [];
  }
}
function area(id: string, list: City[]): Area | undefined {
  if (id === "BR") return { ...brazil };
  if (Object.hasOwn(states, id)) {
    const cities = list.filter((c) => c[2] === id);
    if (!cities.length) return;
    const lat = cities.map((c) => c[3]),
      lon = cities.map((c) => c[4]);
    return {
      name: states[id as keyof typeof states],
      uf: id,
      zoom: 7,
      center: [
        (Math.min(...lat) + Math.max(...lat)) / 2,
        (Math.min(...lon) + Math.max(...lon)) / 2,
      ],
      bounds: [
        [Math.min(...lat) - 0.18, Math.min(...lon) - 0.18],
        [Math.max(...lat) + 0.18, Math.max(...lon) + 0.18],
      ],
    };
  }
  const c = list.find((c) => String(c[0]) === id);
  if (c)
    return {
      name: label(c),
      city: c[1],
      uf: c[2],
      center: [c[3], c[4]],
      zoom: 13,
    };
}
function VersionInfo() {
  const [app, setApp] = useState("");
  const site = process.env.NEXT_PUBLIC_BUILD_ID?.slice(0, 8);
  useEffect(() => {
    function readVersion() {
      setApp((window as Window & { rotaVersion?: string }).rotaVersion || "");
    }
    readVersion();
    window.addEventListener("rota-version", readVersion);
    return () => window.removeEventListener("rota-version", readVersion);
  }, []);
  if (!app && !site) return null;
  return (
    <details>
      <summary>
        <Icon name="info" />
        Sobre esta versão
        <Icon name="down" />
      </summary>
      {site && <p>Site · {site}</p>}
      {app && <p>{app}</p>}
    </details>
  );
}

export default function Regions({
  region,
  onChange,
  disabled,
  hasTrip,
}: {
  region: Area;
  onChange: (a: Area, origin?: GpsFix) => void;
  disabled: boolean;
  hasTrip: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    help = useRef<HTMLDialogElement>(null),
    request = useRef(0);
  const [cities, setCities] = useState<City[]>([]),
    [uf, setUf] = useState(""),
    [query, setQuery] = useState(""),
    [city, setCity] = useState(""),
    [notice, setNotice] = useState(""),
    [pending, setPending] = useState(false),
    [recent, setRecent] = useState<string[]>([]),
    [retry, setRetry] = useState(0);
  const update = useRef(onChange);
  update.current = onChange;
  const restored = useRef(false);
  const trip = useRef(hasTrip);
  trip.current = hasTrip;
  function removeRecent(id: string) {
    const next = recent.filter((item) => item !== id);
    setRecent(next);
    try {
      // Older installations stored the active region as the first history item.
      if (!localStorage.getItem(currentKey) && recent[0])
        localStorage.setItem(currentKey, recent[0]);
      localStorage.setItem(key, JSON.stringify(next));
    } catch {}
    search.current?.focus({ preventScroll: true });
  }
  function apply(id: string, next: Area, restoring = false, origin?: GpsFix) {
    if (restoring && trip.current) return;
    if (
      trip.current &&
      !confirm(
        origin
          ? "Usar sua localização como origem e encerrar o trajeto atual?"
          : "Trocar a região encerra o trajeto e limpa os pontos. Continuar?",
      )
    )
      return;
    const history = [id, ...remembered().filter((i) => i !== id)].slice(0, 5);
    setRecent(history);
    try {
      localStorage.setItem(currentKey, id);
      localStorage.setItem(key, JSON.stringify(history));
    } catch {}
    restored.current = true;
    setQuery("");
    setCity("");
    setUf("");
    dialog.current?.close();
    update.current(next, origin);
  }
  function choose(id: string) {
    const next = area(id, cities);
    if (next) apply(id, next);
  }
  const gpsCheck = useGpsCheck();
  const [settings, setSettings] = useState<string>();
  async function gps(list: City[], mode: "restore" | "center" | "origin") {
    const n = ++request.current;
    setNotice("Localizando…");
    setSettings(undefined);
    setPending(true);
    try {
      const coords = await position(mode !== "restore");
      if (n !== request.current) return;
      setNotice("");
      gpsCheck.check(coords, ([latitude, longitude], adjusted) => {
        if (n !== request.current) return;
        let nearest: City | undefined,
          min = Infinity;
        for (const c of list) {
          const d = Math.hypot(
            c[3] - latitude,
            (c[4] - longitude) * Math.cos((latitude * Math.PI) / 180),
          );
          if (d < min) {
            min = d;
            nearest = c;
          }
        }
        setNotice("");
        apply(
          "gps",
          {
            name:
              nearest && min < 0.45
                ? "Perto de " + label(nearest)
                : "Minha localização",
            center: [latitude, longitude],
            zoom: 15,
            gps: true,
          },
          mode === "restore",
          mode === "origin"
            ? { accuracy: coords.accuracy, adjusted }
            : undefined,
        );
      });
    } catch (error) {
      if (n === request.current) {
        const problem = gpsProblem(error);
        setNotice(problem.text);
        setSettings(problem.action);
        dialog.current?.showModal();
      }
    } finally {
      if (n === request.current) setPending(false);
    }
  }
  useEffect(() => {
    let live = true;
    const initial = request.current;
    const saved = remembered();
    setRecent(saved);
    // On the website, history is for suggestions only. Only the installed
    // app restores a region or GPS automatically.
    const native = window as Window & {
      rotaNative?: boolean;
      ReactNativeWebView?: unknown;
    };
    let active: string | undefined;
    if (native.rotaNative || native.ReactNativeWebView) {
      active = saved[0];
      try {
        active = localStorage.getItem(currentKey) || active;
      } catch {}
    }
    const show = () => {
      if (live && !restored.current && !active) dialog.current?.showModal();
    };
    const observer = new MutationObserver(() => {
      if (!document.querySelector(".opening")) {
        observer.disconnect();
        show();
      }
    });
    if (document.querySelector(".opening"))
      observer.observe(document.body, { childList: true });
    else show();
    fetch((process.env.NEXT_PUBLIC_PAGES_PATH || "") + "/cidades.json", {
      signal: AbortSignal.timeout(12000),
    })
      .then((r) => r.json())
      .then((list: City[]) => {
        if (!live) return;
        setCities(list);
        if (restored.current || !active || initial !== request.current) return;
        restored.current = true;
        if (active === "gps") {
          void gps(list, "restore");
          return;
        }
        const next = area(active, list);
        if (next && !trip.current) update.current(next);
      })
      .catch(() => {
        if (live) {
          setNotice("Não foi possível carregar o catálogo de cidades.");
          if (active && !restored.current) dialog.current?.showModal();
        }
      });
    return () => {
      live = false;
      observer.disconnect();
      request.current++;
    };
  }, [retry]);

  const search = useRef<HTMLInputElement>(null),
    list = useRef<HTMLDivElement>(null);
  const term = normalize(query);
  function filterPlaces(value: string) {
    setQuery(value);
    setCity("");
    if (list.current) list.current.scrollTop = 0;
  }
  const previous = cities.find((c) => String(c[0]) === recent[0]);
  const matches = uf
    ? []
    : Object.entries(states).filter(
        ([id, name]) =>
          normalize(name).includes(term) || id.toLowerCase().startsWith(term),
      );
  const selectedUf =
    matches.length === 1
      ? matches[0][0]
      : matches.find(([id]) => id.toLowerCase() === term)?.[0] ||
        (!term
          ? previous?.[2] || (recent[0] in states && recent[0]) || ""
          : "");
  function switchStage(id: string) {
    setUf(id);
    setQuery("");
    setCity(previous?.[2] === id ? String(previous[0]) : "");
    requestAnimationFrame(() => {
      if (list.current) list.current.scrollTop = 0;
      search.current?.focus({ preventScroll: true });
    });
  }
  const filtered = useMemo(() => {
    if (!uf && term.length < 2) return [];
    const options = cities.filter(
      (c) => (!uf || c[2] === uf) && normalize(c[1]).includes(term),
    );
    if (!uf)
      return options
        .sort(
          (a, b) =>
            Number(normalize(b[1]).startsWith(term)) -
            Number(normalize(a[1]).startsWith(term)),
        )
        .slice(0, 40);
    const first = options.find((c) => String(c[0]) === recent[0]);
    return first && !term
      ? [first, ...options.filter((c) => c !== first)]
      : options;
  }, [uf, term, cities, recent]);
  return (
    <>
      {gpsCheck.dialog}
      <button
        className="region"
        disabled={disabled}
        onClick={() => dialog.current?.showModal()}
        aria-label={"Trocar localização. " + region.name}
      >
        <Icon name="pin" />
        <span>{pending ? "Localizando…" : region.name}</span>
        <Icon name="down" />
      </button>
      <button
        className="help"
        aria-label="Como usar"
        onClick={() => {
          help.current?.showModal();
          help.current?.querySelector(".guide-content")?.scrollTo(0, 0);
        }}
      >
        <Icon name="help" />
        <span>Como usar</span>
      </button>
      {!hasTrip && (
        <button
          className="locate"
          disabled={pending || disabled}
          aria-label="Centralizar mapa pelo GPS"
          onClick={() => gps(cities, "center")}
        >
          <Icon name="gps" />
        </button>
      )}
      <dialog
        ref={dialog}
        className="regions"
        aria-labelledby="regionTitle"
        onClick={outside}
        onClose={() => {
          request.current++;
          setPending(false);
          setSettings(undefined);
          setNotice("");
          restored.current = true;
          if (list.current) list.current.scrollTop = 0;
          setQuery("");
          setUf("");
          setCity("");
        }}
      >
        <div className="between">
          <h2 id="regionTitle">Escolha sua localização</h2>
          <button
            className="dismiss"
            aria-label="Fechar"
            onClick={() => dialog.current?.close()}
          >
            <Icon name="close" />
          </button>
        </div>
        {uf ? (
          <button
            className="return-state"
            onClick={() => switchStage("")}
            aria-label="Voltar aos estados"
          >
            <Icon name="back" />
            {states[uf as keyof typeof states]} · {uf}
          </button>
        ) : (
          <button
            className="location-button"
            disabled={pending}
            onClick={() => gps(cities, "origin")}
          >
            <Icon name="gps" />
            Usar minha localização
          </button>
        )}
        <small role="status">{notice}</small>
        <GpsSettings action={settings} />
        {!cities.length && !pending && notice && (
          <button
            onClick={() => {
              setNotice("");
              setRetry((r) => r + 1);
            }}
          >
            Recarregar cidades
          </button>
        )}
        <div className="region-search" onKeyDown={moveChoice}>
          <label htmlFor={uf ? "town" : "state"}>
            {uf ? "Cidade" : "Estado ou Distrito Federal"}
          </label>
          <div className="find">
            <Icon name="search" />
            <input
              ref={search}
              id={uf ? "town" : "state"}
              type="search"
              autoComplete="off"
              value={query}
              placeholder={
                uf ? "Pesquisar cidade" : "Pesquisar estado, sigla ou cidade"
              }
              onChange={(e) => filterPlaces(e.target.value)}
            />
            {query && (
              <button
                type="button"
                className="clear-search"
                aria-label="Limpar busca de localização"
                onClick={() => {
                  filterPlaces("");
                  search.current?.focus();
                }}
              >
                <Icon name="close" />
              </button>
            )}
          </div>
          <div className="choices" ref={list}>
            {!uf &&
              !query &&
              recent.some((i) => Number(i)) &&
              cities.length > 0 && (
                <>
                  <div className="matches">
                    <h3>Recentes</h3>
                    {recent
                      .filter((i) => Number(i))
                      .map((id) => (
                        <span className="recent-city" key={id}>
                          <button type="button" onClick={() => choose(id)}>
                            {area(id, cities)?.name}
                          </button>
                          <button
                            type="button"
                            className="remove-recent"
                            aria-label={`Remover ${area(id, cities)?.name} dos recentes`}
                            title="Remover dos recentes"
                            onClick={() => removeRecent(id)}
                          >
                            <Icon name="close" />
                          </button>
                        </span>
                      ))}
                  </div>
                </>
              )}
            {matches.map(([id, name]) => (
              <button
                className="pick"
                key={id}
                aria-pressed={id === selectedUf}
                onClick={() => switchStage(id)}
              >
                <span className="abbr">{id}</span>
                {name}
                <Tick active={id === selectedUf} />
              </button>
            ))}
            {!uf && filtered.length > 0 && <h3>Cidades</h3>}
            {filtered.map((c) => (
              <button
                className="pick"
                aria-pressed={city === String(c[0])}
                key={c[0]}
                onClick={() => {
                  setCity(String(c[0]));
                  if (!uf) {
                    setUf(c[2]);
                    setQuery("");
                    if (list.current) list.current.scrollTop = 0;
                  }
                }}
              >
                <Icon name="pin" />
                {uf ? c[1] : label(c)}
                <Tick active={city === String(c[0])} />
              </button>
            ))}
            {!matches.length && !filtered.length && (
              <p role="status">
                {cities.length
                  ? "Nenhum resultado encontrado."
                  : "Carregando cidades…"}
              </p>
            )}
          </div>
        </div>
        {uf ? (
          <>
            <button
              className="go"
              disabled={!city}
              onClick={() => choose(city)}
            >
              Confirmar cidade
              <Icon name="arrow" />
            </button>
            <button
              className="all-area"
              disabled={!cities.length}
              onClick={() => choose(uf)}
            >
              Ver todo o estado
            </button>
          </>
        ) : (
          <>
            <button
              className="go"
              disabled={!selectedUf}
              onClick={() => switchStage(selectedUf)}
            >
              Escolher cidade
              <Icon name="arrow" />
            </button>
            <button className="all-area" onClick={() => choose("BR")}>
              Ver Brasil
            </button>
          </>
        )}
        <small>
          O GPS usa a sede municipal mais próxima. Sua escolha fica neste
          dispositivo.{" "}
          <a href="https://github.com/kelvins/municipios-brasileiros">
            Fonte das localidades
          </a>
        </small>
      </dialog>{" "}
      <dialog
        ref={help}
        className="guide"
        aria-label="Como usar"
        onClick={outside}
        onClose={(e) => {
          const d = e.currentTarget;
          d.querySelectorAll("details").forEach((item) => (item.open = false));
        }}
      >
        <div className="between">
          <h2>Como usar</h2>
          <button
            type="button"
            className="dismiss"
            onClick={() => help.current?.close()}
            aria-label="Fechar ajuda"
          >
            <Icon name="close" />
          </button>
        </div>
        <div
          className="guide-content"
          tabIndex={0}
          role="region"
          aria-label="Guia do trajeto"
        >
          <ol className="guide-steps">
            <li>
              <Icon name="pin" />
              <div>
                <h3>1. Escolha a região</h3>
                <p>
                  Toque na cidade no topo da tela ou use sua localização atual.
                </p>
              </div>
            </li>
            <li>
              <Icon name="route" />
              <div>
                <h3>2. Defina o trajeto</h3>
                <p>
                  Busque a origem e o destino ou marque os dois pontos no mapa.
                </p>
              </div>
            </li>
            <li>
              <Icon name="settings" />
              <div>
                <h3>3. Ajuste suas preferências</h3>
                <p>
                  Escolha seu perfil, as barreiras a evitar e o limite de
                  inclinação. Toque em <strong>Calcular rota</strong>.
                </p>
              </div>
            </li>
          </ol>
          <section className="guide-grade">
            <h3>
              <Icon name="slope" />
              Inclinação da rota
            </h3>
            <ul>
              {[
                ["#00864d", "Plano"],
                ["#ffcd16", "Moderado"],
                ["#d51e35", "Íngreme"],
                ["#52657b", "Sem dados"],
              ].map(([color, label]) => (
                <li key={label}>
                  <i aria-hidden="true" style={{ backgroundColor: color }} />
                  {label}
                </li>
              ))}
            </ul>
            <p>
              Toque em um trecho para ver a inclinação estimada e a distância.
              Confira as condições no local.
            </p>
          </section>
          <details>
            <summary>
              <Icon name="shield" />
              Dados e privacidade
              <Icon name="down" />
            </summary>
            <p>
              <strong>Endereços.</strong> A partir de 3 caracteres, a busca
              envia o texto ao Photon com uma localização aproximada da região
              ou do GPS, quando disponível.
              {!process.env.NEXT_PUBLIC_STATIC_SITE &&
                " A busca manual usa o Nominatim."}{" "}
              Ao usar o GPS como origem ou marcar um ponto, o aplicativo envia
              as coordenadas ao Photon para consultar o endereço aproximado. A
              ordenação por distância é feita no dispositivo. O histórico local
              guarda os últimos cinco endereços e seus pontos, inclusive os
              escolhidos no mapa ou pelo GPS. Use o X para remover um item.
            </p>
            <p>
              <strong>Rotas a pé.</strong> O OSRM recebe as coordenadas da rota.
              Ao confirmar um desvio, o aplicativo envia a posição atual e o
              destino para recalcular o trajeto.
            </p>
            <p>
              <strong>Relevo e obstáculos.</strong> A inclinação é estimada com
              dados da AWS da região do trajeto. Só são considerados os
              obstáculos registrados a até 25 m da rota. Pode haver barreiras em
              trechos sem relatos.
            </p>
            <p>
              Mapa ©{" "}
              <a href="https://www.openstreetmap.org/copyright">
                OpenStreetMap
              </a>
            </p>
          </details>
          <VersionInfo />
        </div>
        <button className="go" onClick={() => help.current?.close()}>
          <Icon name="check" /> Entendi
        </button>
      </dialog>
    </>
  );
}
