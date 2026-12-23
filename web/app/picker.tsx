import { useRef, useState, type KeyboardEvent } from "react";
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
const names = Object.keys(mobility.profiles) as (keyof typeof symbols)[];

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
export default function ProfilePicker({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (v: string) => void;
  disabled: boolean;
}) {
  const trigger = useRef<HTMLButtonElement>(null),
    modal = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  function show() {
    const d = modal.current!,
      r = trigger.current!.getBoundingClientRect();
    d.style.setProperty("--anchor", r.left + "px");
    d.style.setProperty("--width", r.width + "px");
    d.showModal();
    const height = d.offsetHeight;
    const top =
      r.bottom + 8 + height <= innerHeight
        ? r.bottom + 8
        : r.top > height + 8
          ? r.top - height - 8
          : Math.max(8, innerHeight - height - 8);
    d.style.setProperty("--position", top + "px");
    setOpen(true);
    d.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus({
      preventScroll: true,
    });
  }
  return (
    <div className="profile-control">
      <label htmlFor="profile">Como você se desloca?</label>
      <button
        type="button"
        id="profile"
        disabled={disabled}
        ref={trigger}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={"Como você se desloca? " + value}
        onClick={show}
      >
        <Icon name={symbols[value as keyof typeof symbols]} />
        {value}
        <Icon name="down" />
      </button>
      <dialog
        className="profile-list"
        aria-label="Como você se desloca?"
        ref={modal}
        onKeyDown={moveChoice}
        onClick={outside}
        onClose={() => setOpen(false)}
      >
        <div className="between">
          <h2>Como você se desloca?</h2>
          <button
            aria-label="Fechar"
            className="dismiss"
            onClick={() => modal.current?.close()}
          >
            <Icon name="close" />
          </button>
        </div>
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
            <Icon name={symbols[name]} />
            {name}
            <Tick active={value === name} />
          </button>
        ))}
      </dialog>
    </div>
  );
}
