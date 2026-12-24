import { useRef, useState, type KeyboardEvent } from "react";
import { showDialog } from "./dialog";
import Icon from "./planner-icon";
import mobility from "../../src/mobility.json";

const symbols = {
  "Sem preferência": "walk",
  "Cadeira de rodas": "chair",
  "Bengala ou andador": "cane",
  "Mobilidade reduzida": "heart",
  "Deficiência visual": "eye",
  "Carrinho de bebê": "baby",
} as const;

const obstacles = [...mobility.types, "Calçada bloqueada", "Obra na via"];
const icons: Record<string, React.ComponentProps<typeof Icon>["name"]> = {
  ...symbols,
  Escada: "stairs",
  "Rampa danificada": "ramp",
  "Travessia sem rampa": "crossing",
  "Subida íngreme": "slope",
  "Calçada estreita": "narrow",
  Buraco: "hole",
  "Piso irregular": "floor",
  "Falta de piso tátil": "tactile",
  "Travessia sem sinal sonoro": "quiet",
  Ladeira: "hill",
  "Calçada bloqueada": "blocked",
  "Obra na via": "works",
};
const normalize = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

export function moveChoice(event: KeyboardEvent<HTMLElement>) {
  const buttons = Array.from(
    event.currentTarget.querySelectorAll<HTMLButtonElement>(".pick"),
  );
  if (!buttons.length) return;
  const i = buttons.indexOf(event.target as HTMLButtonElement);
  let index;
  switch (event.key) {
    case "ArrowDown":
      index = Math.min(i + 1, buttons.length - 1);
      break;
    case "ArrowUp":
      index = i < 0 ? buttons.length - 1 : Math.max(i - 1, 0);
      break;
    case "Home":
      if (i < 0) return;
      index = 0;
      break;
    case "End":
      if (i < 0) return;
      index = buttons.length - 1;
      break;
    default:
      return;
  }
  event.preventDefault();
  buttons[index].focus();
}
export function Tick({ active }: { active: boolean }) {
  return (
    <span aria-hidden="true" className="tick">
      {active && <Icon name="check" />}
    </span>
  );
}
export function outside(e: React.MouseEvent<HTMLDialogElement>) {
  if (e.target !== e.currentTarget) return;
  const r = e.currentTarget.getBoundingClientRect();
  if (
    e.clientX < r.left ||
    e.clientX > r.right ||
    e.clientY < r.top ||
    e.clientY > r.bottom
  )
    e.currentTarget.close();
}
export default function Picker({
  obstacle = false,
  value,
  onChange,
  disabled,
}: {
  obstacle?: boolean;
  value: string;
  onChange: (v: string) => void;
  disabled: boolean;
}) {
  const trigger = useRef<HTMLButtonElement>(null),
    modal = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const search = useRef<HTMLInputElement>(null);
  function filterOptions(value: string) {
    setQuery(value);
    const list = modal.current?.querySelector(".picker-options");
    if (list) list.scrollTop = 0;
  }
  const label = obstacle ? "Tipo de obstáculo" : "Como você se desloca?";
  const id = obstacle ? "type" : "profile";
  const names = obstacle
    ? obstacles.filter((n) => normalize(n).includes(normalize(query)))
    : Object.keys(mobility.profiles);
  function show() {
    const d = modal.current!,
      r = trigger.current!.getBoundingClientRect();
    d.style.setProperty("--anchor", r.left + "px");
    d.style.setProperty("--width", r.width + "px");
    showDialog(d);
    const height = d.offsetHeight;
    const top =
      r.bottom + 8 + height <= innerHeight
        ? r.bottom + 8
        : r.top > height + 8
          ? r.top - height - 8
          : Math.max(8, innerHeight - height - 8);
    d.style.setProperty("--position", top + "px");
    setOpen(true);
    const selected = d.querySelector<HTMLButtonElement>(
      '[aria-pressed="true"]',
    );
    selected?.focus({ preventScroll: true });
    selected?.scrollIntoView({ block: "nearest" });
  }
  return (
    <div className={obstacle ? "obstacle-control" : "profile-control"}>
      <label htmlFor={id}>{label}</label>
      <button
        type="button"
        id={id}
        disabled={disabled}
        ref={trigger}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={label + " " + value}
        onClick={show}
      >
        <Icon name={icons[value] ?? "alert"} />
        {value}
        <Icon name="down" />
      </button>
      <dialog
        className={obstacle ? "obstacle-list" : "profile-list"}
        aria-label={label}
        ref={modal}
        onKeyDown={moveChoice}
        onClick={outside}
        onClose={() => {
          setOpen(false);
          setQuery("");
        }}
      >
        <div className="between">
          <h2 tabIndex={-1}>{label}</h2>
          <button
            aria-label="Fechar"
            className="dismiss"
            onClick={() => modal.current?.close()}
          >
            <Icon name="close" />
          </button>
        </div>
        {obstacle && (
          <div className="find">
            <Icon name="search" />
            <input
              ref={search}
              type="search"
              aria-label="Pesquisar obstáculo"
              placeholder="Pesquisar obstáculo"
              value={query}
              onChange={(e) => filterOptions(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && names.length === 1) {
                  e.preventDefault();
                  onChange(names[0]);
                  modal.current?.close();
                }
              }}
            />
            {query && (
              <button
                type="button"
                className="clear-search"
                aria-label="Limpar busca de obstáculos"
                onClick={() => {
                  filterOptions("");
                  search.current?.focus();
                }}
              >
                <Icon name="close" />
              </button>
            )}
          </div>
        )}
        <div className="picker-options">
          {!names.length && <p role="status">Nenhum obstáculo encontrado.</p>}
          {names.map((name) => (
            <button
              type="button"
              key={name}
              className="pick"
              aria-pressed={name === value}
              onClick={() => {
                if (value !== name) onChange(name);
                modal.current?.close();
              }}
            >
              <Icon name={icons[name] ?? "alert"} />
              {name}
              <Tick active={value === name} />
            </button>
          ))}
        </div>
      </dialog>
    </div>
  );
}
