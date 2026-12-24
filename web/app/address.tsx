import { useLayoutEffect, useRef, useState } from "react";
import type { Point } from "../../src/routing";

import { rankAddresses } from "../../src/address-rank";
import { nearbyPoint, refreshNearby, position, type Area } from "./location";
import Icon from "./planner-icon";
import { formatPlace, type Place } from "./place";
async function findPlaces(
  query: string,
  region: Area,
  signal: AbortSignal,
  automatic: boolean,
) {
  const near = nearbyPoint();
  const inRegion =
    near &&
    (!region.uf ||
      (region.city
        ? Math.hypot(near[0] - region.center[0], near[1] - region.center[1]) <
          0.3
        : region.bounds &&
          near.every(
            (v, i) => v >= region.bounds![0][i] && v <= region.bounds![1][i],
          )));
  const center = inRegion ? near : region.zoom > 4 ? region.center : null;
  if (!automatic && !process.env.NEXT_PUBLIC_STATIC_SITE)
    return fetch("/enderecos", {
      method: "POST",
      signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        q: query,
        center: center?.map((v) => Number(v.toFixed(2))) ?? null,
      }),
    });
  const params = new URLSearchParams({
    q: query.trim(),
    bbox: "-74,-34,-28,6",
    ...(center ? { lat: center[0].toFixed(2), lon: center[1].toFixed(2) } : {}),
    limit: "24",
  });
  const res =
    location.hostname === "rotaacessivel.vercel.app"
      ? await fetch("/api/geocode", {
          method: "POST",
          signal,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            q: query.trim(),
            lat: center && Number(center[0].toFixed(2)),
            lon: center && Number(center[1].toFixed(2)),
          }),
        })
      : await fetch("https://photon.komoot.io/api/?" + params, { signal });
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
      places.push(
        formatPlace(label, [lat, lon], {
          name: p.name,
          street: p.street,
          number: p.housenumber,
          district: p.district || p.locality,
          city: p.city,
          state: p.state,
          category: p.osm_key,
        }),
      );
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
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const request = useRef<AbortController | null>(null);
  function cancelSearch() {
    window.clearTimeout(timer.current);
    request.current?.abort();
    request.current = null;
  }
  const searching = useRef(false);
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
      cancelSearch();
      seq.current++;
      searching.current = false;
    };
  }, [disabled, index, region]);
  const title = index ? "Destino" : "Origem";
  const id = "address-" + index;
  function locate() {
    cancelSearch();
    searching.current = false;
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
    cancelSearch();
    searching.current = false;
    seq.current++;
    setText(value);
    setResults([]);
    setMessage("");
    setLoading(false);
    if (point) choose(null);
  }
  function suggest(value: string) {
    if (disabled || value.trim().length < 3) return;
    cancelSearch();
    searching.current = true;
    timer.current = window.setTimeout(() => void search(value, true), 450);
  }
  function dismiss() {
    cancelSearch();
    if (!searching.current) return;
    searching.current = false;
    seq.current++;
    setLoading(false);
    setResults([]);
    setMessage("");
  }
  function selectPlace(place: Place) {
    searching.current = false;
    edit(place.label);
    choose(place.point);
    if (
      !index &&
      !document.querySelector<HTMLInputElement>("#address-1")?.value
    )
      document.getElementById("address-1")?.focus();
    else input.current?.focus();
  }
  async function search(query: string, automatic = false) {
    cancelSearch();
    const controller = new AbortController();
    request.current = controller;
    const timeout = window.setTimeout(() => controller.abort(), 12000);
    searching.current = true;
    setActive(0);
    const n = ++seq.current;
    setLoading(true);
    setResults([]);
    setMessage("Buscando…");
    try {
      const res = await findPlaces(query, region, controller.signal, automatic);
      if (n !== seq.current) return;
      if (res.status === 429) {
        searching.current = false;
        if (n === seq.current)
          setMessage("Aguarde alguns segundos e tente novamente.");
        return;
      }
      if (!res.ok) throw Error();
      const list: Place[] = await res.json();
      if (n !== seq.current) return;
      searching.current = !!list.length;
      setResults(rankAddresses(list, region, nearbyPoint(), query));
      setMessage(
        list.length
          ? ""
          : "Nenhum resultado no Brasil. Inclua o bairro e a cidade.",
      );
    } catch {
      if (n !== seq.current) return;
      searching.current = false;
      setMessage("Busca indisponível. Tente novamente ou marque no mapa.");
    } finally {
      window.clearTimeout(timeout);
      if (request.current === controller) request.current = null;
      if (n === seq.current) setLoading(false);
    }
  }
  return (
    <>
      <form
        onClick={(e) => {
          if (!(e.target as Element).closest("button, input, label"))
            input.current?.focus();
        }}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) dismiss();
        }}
        className={"place place-" + index}
        onSubmit={(e) => {
          e.preventDefault();
          if (results.length) {
            selectPlace(results[active]);
            return;
          }
          if (!loading && !disabled && !point && text.trim().length >= 3)
            void search(text);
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
            ref={input}
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={!!results.length}
            aria-controls={results.length ? id + "-list" : undefined}
            aria-activedescendant={
              results.length ? id + "-opt-" + active : undefined
            }
            onKeyDown={(e) => {
              if (e.key === "Escape" && searching.current) {
                e.preventDefault();
                dismiss();
                return;
              }
              if (!results.length || !["ArrowUp", "ArrowDown"].includes(e.key))
                return;
              e.preventDefault();
              const next =
                (active + (e.key === "ArrowDown" ? 1 : -1) + results.length) %
                results.length;
              setActive(next);
              document
                .getElementById(id + "-opt-" + next)
                ?.scrollIntoView({ block: "nearest" });
            }}
            type="search"
            autoComplete="off"
            disabled={disabled}
            maxLength={160}
            placeholder={index ? "Para onde você vai?" : "De onde você sai?"}
            value={text}
            onChange={(e) => {
              edit(e.target.value);
              suggest(e.target.value);
            }}
            onFocus={(e) => {
              if (point) e.currentTarget.select();
              void refreshNearby();
              if (!point && !loading && !results.length) suggest(text);
            }}
            className="min-w-0 cursor-text"
          />
          {text && (
            <button
              type="button"
              disabled={disabled}
              onMouseDown={(e) => e.preventDefault()}
              aria-label={"Limpar " + title}
              onClick={() => {
                input.current?.focus();
                dismiss();
                edit("");
              }}
            >
              <Icon name="close" />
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
        <span role="status" className="sr-only">
          {results.length > 0 && (
            <span>
              {results.length} sugestões. Use as setas para navegar e Enter para
              escolher.
            </span>
          )}
        </span>
      </form>
      {!!results.length && (
        <section
          className="suggestions"
          onMouseDown={(e) => e.preventDefault()}
        >
          <div className="suggest-heading">
            <span>Sugestões de {title.toLowerCase()}</span>
            <span>{region.name}</span>
          </div>
          <div
            role="listbox"
            id={id + "-list"}
            aria-label={"Sugestões de " + title}
          >
            {results.map((place, i) => (
              <button
                key={i}
                type="button"
                role="option"
                tabIndex={-1}
                id={id + "-opt-" + i}
                aria-selected={active === i}
                title={place.label}
                onPointerMove={(e) => {
                  if (e.pointerType === "mouse") setActive(i);
                }}
                onClick={() => selectPlace(place)}
              >
                <i>
                  <Icon name={place.icon} />
                </i>
                <span>
                  <strong>{place.title}</strong>
                  <small>{place.detail}</small>
                </span>
                <Icon name="suggestion" />
              </button>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
