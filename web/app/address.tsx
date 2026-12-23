import { useLayoutEffect, useRef, useState } from "react";
import type { Point } from "../../src/routing";

import { position, type Area } from "./location";
import Icon from "./planner-icon";
type Place = { label: string; point: Point };
async function findPlaces(query: string, region: Area) {
  if (!process.env.NEXT_PUBLIC_PAGES_PATH)
    return fetch("/enderecos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        q: query,
        center:
          region.zoom > 4
            ? region.center.map((v) => Number(v.toFixed(2)))
            : null,
      }),
    });
  const params = new URLSearchParams({
    q: query.trim(),
    bbox: "-74,-34,-28,6",
    ...(region.zoom > 4
      ? { lat: region.center[0].toFixed(2), lon: region.center[1].toFixed(2) }
      : {}),
    limit: "6",
  });
  const res = await fetch("https://photon.komoot.io/api/?" + params, {
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) return res;
  const { features } = await res.json();
  const places: Place[] = [];
  for (const { properties: p, geometry } of features) {
    if (p.countrycode?.toUpperCase() !== "BR") continue;
    const [lon, lat] = geometry.coordinates;
    const label = [
      ...new Set(
        [p.name, p.street, p.housenumber, p.district, p.city, p.state].filter(
          Boolean,
        ),
      ),
    ].join(", ");
    if (label && Number.isFinite(lat) && Number.isFinite(lon))
      places.push({ label, point: [lat, lon] });
  }
  return Response.json(places);
}
export default function Address({
  region,
  index,
  point,
  disabled,
  choose,
}: {
  region: Area;
  index: number;
  point: Point | null;
  disabled: boolean;
  choose: (point: Point | null) => void;
}) {
  const [text, setText] = useState(
    () => point?.map((v) => v.toFixed(5)).join(", ") || "",
  );
  const [results, setResults] = useState<Place[]>([]);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const seq = useRef(0);
  const latestChoose = useRef(choose);
  useLayoutEffect(() => {
    latestChoose.current = choose;
  }, [choose]);
  useLayoutEffect(() => {
    setLoading(false);
    setMessage("");
    setResults([]);
    return () => {
      seq.current++;
    };
  }, [disabled, index]);
  const title = index ? "Destino" : "Origem";
  const id = "address-" + index;
  function locate() {
    const n = ++seq.current;
    setResults([]);
    if (!window.isSecureContext) {
      setMessage(
        "Localização indisponível. Use HTTPS ou localhost, ou digite a origem.",
      );
      return;
    }
    setLoading(true);
    setMessage("Obtendo sua localização…");
    function fail(code: number) {
      if (n !== seq.current) return;
      setLoading(false);
      setMessage(
        code === 1
          ? "Acesso negado. Permita a localização no navegador ou digite a origem."
          : code === 3
            ? "A localização demorou demais. Tente novamente ou digite a origem."
            : "Não foi possível localizar você. Confira o GPS ou digite a origem.",
      );
    }
    position().then(
      (coords) => {
        if (n !== seq.current) return;
        const { latitude, longitude, accuracy } = coords;
        setText("Minha localização");
        setLoading(false);
        setMessage(
          "Precisão estimada de " +
            Math.ceil(accuracy) +
            " m. Confira o ponto A no mapa.",
        );
        latestChoose.current([latitude, longitude]);
      },
      (error) => fail(error?.code),
    );
  }
  function edit(value: string) {
    seq.current++;
    setText(value);
    setResults([]);
    setMessage("");
    setLoading(false);
    if (point) choose(null);
  }
  async function search() {
    const n = ++seq.current;
    setLoading(true);
    setResults([]);
    setMessage("Buscando…");
    try {
      const res = await findPlaces(text, region);
      if (res.status === 429) {
        if (n === seq.current)
          setMessage("Aguarde alguns segundos e tente novamente.");
        return;
      }
      if (!res.ok) throw Error();
      const list: Place[] = await res.json();
      if (n !== seq.current) return;
      setResults(list);
      setMessage(
        list.length
          ? "Selecione um endereço."
          : "Nenhum resultado no Brasil. Inclua o bairro e a cidade.",
      );
    } catch {
      if (n === seq.current)
        setMessage("Busca indisponível. Tente novamente ou marque no mapa.");
    } finally {
      if (n === seq.current) setLoading(false);
    }
  }
  return (
    <form
      className={"place place-" + index}
      onSubmit={(e) => {
        e.preventDefault();
        if (!loading && !disabled && !point && text.trim().length >= 3)
          void search();
      }}
    >
      <Icon name={index ? "pin" : "origin"} />
      <label htmlFor={id}>
        {title}
        {point ? " ✓" : ""}
      </label>
      <div className="flex gap-2">
        <input
          id={id}
          type="search"
          autoComplete="off"
          disabled={disabled}
          maxLength={160}
          placeholder={index ? "Para onde você vai?" : "De onde você sai?"}
          value={text}
          onChange={(e) => edit(e.target.value)}
          className="min-w-0 cursor-text"
        />
        {point ? (
          <button
            type="button"
            disabled={disabled}
            aria-label={"Limpar " + title}
            onClick={() => edit("")}
          >
            ×
          </button>
        ) : (
          <button
            type="submit"
            className="primary"
            disabled={disabled || loading || text.trim().length < 3}
            aria-label={"Buscar " + title}
          >
            Buscar
          </button>
        )}
      </div>
      {index === 0 && (
        <button
          type="button"
          className="location-button"
          disabled={disabled || loading}
          onClick={locate}
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            width="20"
            height="20"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          >
            <circle cx="12" cy="12" r="8" />
            <circle cx="12" cy="12" r="3" fill="currentColor" />
            <path d="M12 1v3m0 16v3M1 12h3m16 0h3" />
          </svg>
          Usar minha localização
        </button>
      )}
      <small role="status">{message}</small>
      {results.map(({ label, point: p }, i) => (
        <button
          key={i}
          type="button"
          disabled={disabled}
          className="w-full text-left mt-1"
          onClick={() => {
            edit(label);
            choose(p);
          }}
        >
          {label}
        </button>
      ))}
    </form>
  );
}
