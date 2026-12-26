import { report } from "./diagnostics";
import { GpsSettings, useGpsCheck } from "./gps-check";
import { useLayoutEffect, useRef, useState } from "react";
import type { Point } from "../../src/routing";

import { rankAddresses } from "../../src/address-rank";
import {
  gpsProblem,
  nearbyPoint,
  refreshNearby,
  position,
  type Area,
} from "./location";
import Icon from "./planner-icon";
import { formatPlace, type Place } from "./place";
import { addressAt } from "./reverse";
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

// Only deliberate selections enter history, never positions from automatic rerouting.
const selections = new WeakMap<Point, number>();
import { quality } from "./trips";
export type GpsFix = { accuracy: number; adjusted: boolean };
const gpsSelections = new WeakMap<Point, GpsFix>();
export function selectedGps(point: Point, fix: GpsFix) {
  gpsSelections.set(point, fix);
  return selectedPoint(point);
}
export function selectedPoint(point: Point) {
  selections.set(point, Date.now());
  return point;
}
type Recent = Place & { selectedAt?: number; approximate?: boolean };
function readHistory(key: string): Recent[] {
  try {
    const data = JSON.parse(localStorage.getItem(key) || "[]");
    if (!Array.isArray(data)) return [];
    return data
      .filter(
        (p) =>
          typeof p?.label === "string" &&
          typeof p.title === "string" &&
          typeof p.detail === "string" &&
          ["pin", "street", "landmark"].includes(p.icon) &&
          Array.isArray(p.point) &&
          p.point.length === 2 &&
          p.point.every(Number.isFinite) &&
          Math.abs(p.point[0]) <= 90 &&
          Math.abs(p.point[1]) <= 180,
      )
      .slice(0, 5);
  } catch {
    return [];
  }
}
function saveHistory(key: string, places: Recent[]) {
  try {
    if (places.length) localStorage.setItem(key, JSON.stringify(places));
    else localStorage.removeItem(key);
  } catch {}
}
function sameAddress(a: Place, b: Place) {
  return (
    (a.point[0] === b.point[0] && a.point[1] === b.point[1]) ||
    (a.label === b.label &&
      Math.hypot(a.point[0] - b.point[0], a.point[1] - b.point[1]) < 0.0001)
  );
}
function remember(key: string, place: Recent, selectedAt = Date.now()) {
  const list = readHistory(key);
  if (
    list.some((p) => sameAddress(p, place) && (p.selectedAt ?? 0) > selectedAt)
  )
    return;
  const next = [
    { ...place, selectedAt },
    ...list.filter((p) => !sameAddress(p, place)),
  ]
    .sort((a, b) => (b.selectedAt ?? 0) - (a.selectedAt ?? 0))
    .slice(0, 5);
  saveHistory(key, next);
}
export default function Address({
  eco,
  account,
  region,
  index,
  point,
  disabled,
  choose,
}: {
  eco: boolean;
  account: string;
  region: Area;
  index: number;
  point: Point | null;
  disabled: boolean;
  choose: (point: Point | null) => void;
}) {
  const historyKey = "rota-addresses-v1:" + (account || "local");
  const [recent, setRecent] = useState<Recent[]>([]);
  const recentPanel = useRef<HTMLElement>(null);
  function showHistory() {
    if (!disabled && !loading && !results.length && (point || !text.trim()))
      setRecent(readHistory(historyKey));
  }
  function remove(place: Place) {
    const rest = readHistory(historyKey).filter((p) => !sameAddress(p, place));
    saveHistory(historyKey, rest);
    input.current?.focus({ preventScroll: true });
    setRecent(rest);
  }
  const [text, setText] = useState("");
  const namedPoint = useRef<Point | null>(null);
  const approximate = useRef(false);
  const gps = useGpsCheck();
  const fix = point && gpsSelections.get(point);
  const [lookup, setLookup] = useState<"idle" | "found" | "missing">("idle");
  useLayoutEffect(() => {
    setLookup(
      point && point === namedPoint.current && approximate.current
        ? "found"
        : "idle",
    );
    if (!point || point === namedPoint.current) return;
    if (gpsSelections.has(point)) setText("Minha localização");
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 10000);
    let current = true;
    const start = window.setTimeout(() => {
      addressAt(point, controller.signal)
        .catch(() => null)
        .then((place) => {
          window.clearTimeout(timeout);
          if (!current) return;
          setText(
            place?.label ||
              (gpsSelections.has(point)
                ? "Minha localização"
                : "Ponto marcado no mapa"),
          );
          setLookup(place ? "found" : "missing");
          const selectedAt = selections.get(point);
          if (
            place &&
            selectedAt !== undefined &&
            currentKey.current === historyKey
          ) {
            remember(historyKey, { ...place, approximate: true }, selectedAt);
            selections.delete(point);
            window.dispatchEvent(new Event("rota-address-saved"));
          }
        });
    }, 150);
    return () => {
      window.clearTimeout(start);
      current = false;
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [point]);
  const [results, setResults] = useState<Place[]>([]);
  const [message, setMessage] = useState("");
  const [settings, setSettings] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    function refresh() {
      if (
        recentPanel.current ||
        (document.activeElement === input.current && !input.current?.value)
      )
        setRecent(readHistory(historyKey));
    }
    window.addEventListener("rota-address-saved", refresh);
    return () => window.removeEventListener("rota-address-saved", refresh);
  }, [historyKey]);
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
  const currentKey = useRef(historyKey);
  useLayoutEffect(() => {
    latestChoose.current = choose;
    currentKey.current = historyKey;
  }, [choose, historyKey]);
  useLayoutEffect(() => {
    setLoading(false);
    setMessage("");
    setRecent([]);
    setResults([]);
    return () => {
      cancelSearch();
      seq.current++;
      searching.current = false;
    };
  }, [disabled, index, region, historyKey]);
  const title = index ? "Destino" : "Origem";
  const id = "address-" + index;
  function locate() {
    setSettings(undefined);
    cancelSearch();
    searching.current = false;
    const n = ++seq.current;
    setRecent([]);
    setResults([]);
    if (!window.isSecureContext) {
      setMessage(
        "Localização indisponível. Use HTTPS ou localhost, ou digite a origem.",
      );
      return;
    }
    setLoading(true);
    setMessage("Obtendo sua localização…");
    function fail(error: unknown) {
      if (n !== seq.current) return;
      setLoading(false);
      const problem = gpsProblem(error);
      setMessage(problem.text);
      setSettings(problem.action);
    }
    position().then((coords) => {
      if (n !== seq.current) return;
      setLoading(false);
      setMessage("");
      gps.check(coords, (p, adjusted) => {
        if (n !== seq.current) return;
        setText("");
        setLoading(false);
        latestChoose.current(
          selectedGps(p, { accuracy: coords.accuracy, adjusted }),
        );
      });
    }, fail);
  }
  function edit(value: string) {
    setSettings(undefined);
    cancelSearch();
    searching.current = false;
    seq.current++;
    setText(value);
    setRecent([]);
    setResults([]);
    setMessage("");
    setLoading(false);
    if (point) choose(null);
  }
  function suggest(value: string) {
    if (disabled || value.trim().length < 3) return;
    cancelSearch();
    searching.current = true;
    timer.current = window.setTimeout(
      () => void search(value, true),
      eco ? 750 : 450,
    );
  }
  function dismiss() {
    setRecent([]);
    cancelSearch();
    if (!searching.current) return;
    searching.current = false;
    seq.current++;
    setLoading(false);
    setResults([]);
    setMessage("");
  }
  function selectPlace(place: Recent) {
    // Return keyboard focus before edit closes the history panel.
    if (recentPanel.current?.contains(document.activeElement))
      input.current?.focus({ preventScroll: true });
    remember(historyKey, place);
    approximate.current = !!place.approximate;
    searching.current = false;
    edit(place.label);
    namedPoint.current = place.point;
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
    setRecent([]);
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
      report("address");
      setMessage("Busca indisponível. Tente novamente ou marque no mapa.");
    } finally {
      window.clearTimeout(timeout);
      if (request.current === controller) request.current = null;
      if (n === seq.current) setLoading(false);
    }
  }
  return (
    <>
      {gps.dialog}
      <form
        onClick={(e) => {
          if (!(e.target as Element).closest("button, input, label"))
            input.current?.focus();
        }}
        onBlur={(e) => {
          if (
            !e.currentTarget.contains(e.relatedTarget) &&
            !recentPanel.current?.contains(e.relatedTarget)
          )
            dismiss();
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
          {lookup === "found" && <span className="approx"> · Aproximado</span>}
        </label>
        <div className={point && text ? "filled-address" : "flex gap-2"}>
          {point && text && (
            <span aria-hidden="true">
              {text.replace(/(\d{5})-(\d{3})$/, "$1‑$2")}
            </span>
          )}
          <input
            id={id}
            ref={input}
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={!!results.length || !!recent.length}
            aria-haspopup={recent.length ? "grid" : "listbox"}
            aria-controls={
              recent.length
                ? id + "-history"
                : results.length
                  ? id + "-list"
                  : undefined
            }
            aria-activedescendant={
              results.length ? id + "-opt-" + active : undefined
            }
            onKeyDown={(e) => {
              if (recent.length && ["ArrowDown", "ArrowUp"].includes(e.key)) {
                e.preventDefault();
                const rows =
                  recentPanel.current?.querySelectorAll<HTMLButtonElement>(
                    ".reuse",
                  );
                rows?.[e.key === "ArrowUp" ? rows.length - 1 : 0]?.focus();
                return;
              }
              if (e.key === "Escape" && (searching.current || recent.length)) {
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
            placeholder={
              point
                ? "Buscando endereço…"
                : index
                  ? "Para onde você vai?"
                  : "De onde você sai?"
            }
            value={text}
            onChange={(e) => {
              edit(e.target.value);
              suggest(e.target.value);
            }}
            onClick={showHistory}
            onFocus={(e) => {
              showHistory();
              if (point) e.currentTarget.select();
              if (!eco) void refreshNearby();
              if (!point && !loading && !results.length) suggest(text);
            }}
            className="min-w-0 cursor-text"
          />
          {(text || point) && (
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
        <span role="status" className="sr-only">
          {results.length > 0 && (
            <span>
              {results.length} sugestões. Use as setas para navegar e Enter para
              escolher.
            </span>
          )}
        </span>
      </form>
      <small className="address-status" role="status">
        {[
          message,
          !message &&
            fix &&
            (fix.adjusted
              ? "Ponto ajustado manualmente."
              : `GPS · ${quality(fix.accuracy)} · Precisão estimada de ${Math.ceil(fix.accuracy)} m. Confira o ponto ${index ? "B" : "A"} no mapa.`),
          lookup === "missing"
            ? title + ": endereço indisponível. O ponto foi mantido."
            : "",
        ]
          .filter(Boolean)
          .join(" ")}
        {message && <GpsSettings action={settings} />}
      </small>

      {!!recent.length && (
        <section
          ref={recentPanel}
          className="suggestions history"
          onMouseDown={(e) => e.preventDefault()}
          onBlur={(e) => {
            if (
              !e.currentTarget.contains(e.relatedTarget) &&
              e.relatedTarget !== input.current
            )
              dismiss();
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.preventDefault();
              input.current?.focus();
              dismiss();
              return;
            }
            const buttons = Array.from(
              e.currentTarget.querySelectorAll<HTMLButtonElement>("button"),
            );
            const i = buttons.indexOf(e.target as HTMLButtonElement);
            if (i < 0) return;
            const step = {
              ArrowUp: -2,
              ArrowDown: 2,
              ArrowLeft: -1,
              ArrowRight: 1,
            }[e.key];
            if (step) {
              e.preventDefault();
              buttons[i + step]?.focus();
            }
          }}
        >
          <div className="suggest-heading">Endereços recentes</div>
          <div role="grid" aria-label="Endereços recentes" id={id + "-history"}>
            {recent.map((place) => (
              <div role="row" key={place.point.join(",")}>
                <div role="gridcell">
                  <button
                    type="button"
                    className="reuse"
                    title={place.label}
                    onClick={() => selectPlace(place)}
                  >
                    <i>
                      <Icon name={place.icon} />
                    </i>
                    <span>
                      <strong>{place.title}</strong>
                      <small>{place.detail}</small>
                    </span>
                  </button>
                </div>
                <div role="gridcell">
                  <button
                    type="button"
                    className="remove-recent"
                    aria-label={"Remover " + place.label + " dos recentes"}
                    title="Remover dos recentes"
                    onClick={() => remove(place)}
                  >
                    <Icon name="close" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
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
