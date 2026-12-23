import { useEffect, useRef, useState, useMemo } from "react";
import { brazil, position, type Area } from "./location";
import states from "./estados.json";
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
  if (c) return { name: label(c), center: [c[3], c[4]], zoom: 13 };
}
export default function Regions({
  region,
  onChange,
  disabled,
  hasTrip,
}: {
  region: Area;
  onChange: (a: Area) => void;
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
  function apply(id: string, next: Area, restoring = false) {
    if (restoring && trip.current) return;
    if (
      trip.current &&
      !confirm(
        "Trocar a região encerra o trajeto e limpa os pontos. Continuar?",
      )
    )
      return;
    const history = [id, ...remembered().filter((i) => i !== id)].slice(0, 5);
    setRecent(history);
    try {
      localStorage.setItem(key, JSON.stringify(history));
    } catch {}
    restored.current = true;
    setQuery("");
    setCity("");
    setUf("");
    dialog.current?.close();
    update.current(next);
  }
  function choose(id: string) {
    const next = area(id, cities);
    if (next) apply(id, next);
  }
  async function gps(list: City[], restoring = false) {
    const n = ++request.current;
    setNotice("Localizando…");
    setPending(true);
    try {
      const { latitude, longitude } = await position();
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
        restoring,
      );
    } catch {
      if (n === request.current) {
        setNotice(
          "GPS indisponível ou sem permissão. Escolha uma cidade ou um estado.",
        );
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
    const show = () => {
      if (live && !restored.current && !saved.length)
        dialog.current?.showModal();
    };
    if (!document.querySelector(".opening")) show();
    const observer = new MutationObserver(() => {
      if (!document.querySelector(".opening")) {
        observer.disconnect();
        show();
      }
    });
    observer.observe(document.body, { childList: true });
    fetch((process.env.NEXT_PUBLIC_PAGES_PATH || "") + "/cidades.json", {
      signal: AbortSignal.timeout(12000),
    })
      .then((r) => r.json())
      .then((list: City[]) => {
        if (!live) return;
        setCities(list);
        if (restored.current || !saved.length || initial !== request.current)
          return;
        restored.current = true;
        if (saved[0] === "gps") {
          void gps(list, true);
          return;
        }
        const next = area(saved[0], list);
        if (next && !trip.current) update.current(next);
      })
      .catch(() => {
        if (live) {
          setNotice("Não foi possível carregar o catálogo de cidades.");
          if (saved.length && !restored.current) dialog.current?.showModal();
        }
      });
    return () => {
      live = false;
      observer.disconnect();
      request.current++;
    };
  }, [retry]);
  const filtered = useMemo(
    () =>
      cities.filter(
        (c) =>
          (!uf || c[2] === uf) &&
          normalize(label(c)).includes(normalize(query)),
      ),
    [cities, uf, query],
  );
  return (
    <>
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
        onClick={() => help.current?.showModal()}
      >
        <Icon name="help" />
        <span>Como usar</span>
      </button>
      {!hasTrip && (
        <button
          className="locate"
          disabled={pending || disabled}
          aria-label="Centralizar mapa pelo GPS"
          onClick={() => gps(cities)}
        >
          <Icon name="gps" />
        </button>
      )}
      <dialog
        ref={dialog}
        aria-labelledby="regionTitle"
        onClose={() => {
          request.current++;
          setPending(false);
          setNotice("");
          restored.current = true;
        }}
      >
        <div className="between">
          <h2 id="regionTitle">Escolha sua localização</h2>
          <button aria-label="Fechar" onClick={() => dialog.current?.close()}>
            ×
          </button>
        </div>
        <p>
          Use o GPS para centralizar o mapa ou escolha uma região. Vamos lembrar
          sua escolha neste dispositivo.
        </p>
        <button
          className="location-button"
          disabled={pending}
          onClick={() => gps(cities)}
        >
          <Icon name="gps" />
          Usar minha localização
        </button>
        <small role="status">{notice}</small>
        {!cities.length && !pending && (
          <button
            onClick={() => {
              setNotice("");
              setRetry((r) => r + 1);
            }}
          >
            Recarregar cidades
          </button>
        )}
        <label htmlFor="state">Estado ou Distrito Federal</label>
        <select
          id="state"
          value={uf}
          onChange={(e) => {
            setUf(e.target.value);
            setCity("");
            setQuery("");
          }}
        >
          <option value="">Todo o Brasil</option>
          {Object.entries(states).map(([id, name]) => (
            <option key={id} value={id}>
              {name} · {id}
            </option>
          ))}
        </select>
        <label htmlFor="town">Pesquisar cidade</label>
        <input
          id="town"
          type="search"
          value={query}
          placeholder="Digite o nome da cidade"
          onChange={(e) => {
            setQuery(e.target.value);
            setCity("");
          }}
        />
        {query && (
          <div className="matches">
            {filtered.slice(0, 6).map((c) => (
              <button key={c[0]} onClick={() => choose(String(c[0]))}>
                {label(c)}
              </button>
            ))}
            {!filtered.length && "Cidade não encontrada."}
          </div>
        )}
        {uf && (
          <>
            <label htmlFor="city">Cidade</label>
            <select
              id="city"
              value={city}
              onChange={(e) => setCity(e.target.value)}
            >
              <option value="">Ver todo o estado</option>
              {filtered.map((c) => (
                <option key={c[0]} value={c[0]}>
                  {c[1]}
                </option>
              ))}
            </select>
          </>
        )}
        <button
          className="go"
          disabled={
            (!!uf && !cities.length) || (!!query && !city && !filtered.length)
          }
          onClick={() =>
            choose(
              city ||
                (query && filtered.length === 1
                  ? String(filtered[0][0])
                  : uf || "BR"),
            )
          }
        >
          {city || (query && filtered.length === 1)
            ? "Confirmar cidade"
            : uf
              ? "Ver estado"
              : "Ver Brasil"}
        </button>
        {recent.some((i) => Number(i)) && cities.length > 0 && (
          <>
            <h3>Recentes</h3>
            <div className="matches">
              {recent
                .filter((i) => Number(i))
                .map((id) => (
                  <button key={id} onClick={() => choose(id)}>
                    {area(id, cities)?.name}
                  </button>
                ))}
            </div>
          </>
        )}
        <small>
          GPS indica a sede municipal mais próxima.{" "}
          <a href="https://github.com/kelvins/municipios-brasileiros">
            Fonte das localidades
          </a>
        </small>
      </dialog>
      <dialog ref={help} aria-label="Como usar">
        <div className="between">
          <h2>Como usar</h2>
          <button
            onClick={() => help.current?.close()}
            aria-label="Fechar ajuda"
          >
            ×
          </button>
        </div>
        <p>
          Escolha a região no cabeçalho. Busque os endereços ou toque no mapa
          para marcar a origem e o destino. Selecione seu perfil e o que deseja
          evitar antes de calcular.
        </p>
        <p>
          Toque nos trechos coloridos para consultar a inclinação estimada.
          Cinza indica ausência de dados. Confira a acessibilidade no local.
        </p>
        <button className="go" onClick={() => help.current?.close()}>
          Entendi
        </button>
      </dialog>
    </>
  );
}
