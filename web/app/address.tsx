import { useRef, useState } from "react";
import type { Point } from "../../src/routing";

type Place = { label: string; point: Point };
export default function Address({
  index,
  point,
  disabled,
  choose,
}: {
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
  const title = index ? "Destino" : "Origem";
  const id = "address-" + index;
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
      const res = await fetch("/enderecos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ q: text }),
      });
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
          : "Nenhum resultado na região de Salvador. Tente incluir o bairro.",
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
      onSubmit={(e) => {
        e.preventDefault();
        if (!loading && !disabled && !point && text.trim().length >= 3)
          void search();
      }}
    >
      <label htmlFor={id}>
        {index ? "B" : "A"} · {title}
        {point ? " ✓" : ""}
      </label>
      <div className="flex gap-2">
        <input
          id={id}
          type="search"
          autoComplete="off"
          disabled={disabled}
          maxLength={160}
          placeholder={index ? "Rua, número ou lugar" : "Ex.: Farol da Barra"}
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
