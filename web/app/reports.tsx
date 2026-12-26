import { useEffect, useState, useRef } from "react";
import type { Obstacle } from "../../src/routing";
type Request = (
  resource: string,
  method?: string,
  body?: unknown,
) => Promise<any>;
export function Photo({
  onChange,
  processing,
  preview,
}: {
  onChange: (photo?: string) => void;
  processing: (busy: boolean) => void;
  preview?: string;
}) {
  const [message, note] = useState("");
  const seq = useRef(0);
  useEffect(
    () => () => {
      seq.current++;
    },
    [],
  );
  async function read(file?: File) {
    const request = ++seq.current;
    onChange();
    note("");
    processing(!!file);
    if (!file) return;
    try {
      if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 16000000)
        throw Error();
      note("Preparando foto…");
      const img = await createImageBitmap(file);
      if (request !== seq.current) {
        img.close();
        return;
      }
      const canvas = document.createElement("canvas"),
        scale = Math.min(1, 520 / Math.max(img.width, img.height));
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext("2d");
      try {
        if (!ctx) throw Error();
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      } finally {
        img.close();
      }
      for (const q of [0.76, 0.55, 0.35, 0.2]) {
        const url = canvas.toDataURL("image/jpeg", q);
        if (url.length <= 80000) {
          onChange(url);
          note("");
          return;
        }
      }
      throw Error();
    } catch {
      if (request === seq.current)
        note("Use uma foto menor em JPEG, PNG ou WebP de até 16 MB.");
    } finally {
      if (request === seq.current) processing(false);
    }
  }
  return (
    <div className="tools">
      <small>Evite rostos, placas e dados pessoais. A foto é opcional.</small>
      <label>
        Fotografar
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          capture="environment"
          onChange={(e) => {
            void read(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </label>
      <label>
        Escolher imagem
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(e) => {
            void read(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </label>
      <p role="status">{message}</p>
      {preview && (
        <>
          <img alt="Prévia do obstáculo" src={preview} />
          <button onClick={() => onChange()}>Remover foto</button>
        </>
      )}
    </div>
  );
}
type Stats = {
  users: number;
  shared: number;
  reports: number;
  areas: { lat: string; lon: string; reports: number }[];
};
export function Reports({
  token,
  items,
  request,
  remove,
  refresh,
  busy,
}: {
  token: string;
  items: Obstacle[];
  request: Request;
  remove: (i: number) => void;
  refresh: (items: Obstacle[]) => void;
  busy: boolean;
}) {
  const [stats, set] = useState<Stats>(),
    [message, note] = useState(""),
    [photo, view] = useState<{ o: Obstacle; src: string }>(),
    [waiting, wait] = useState(false);
  const live = useRef(true);
  const photoSequence = useRef(0);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  useEffect(() => {
    let current = true;
    view(undefined);
    if (token)
      request("dashboard")
        .then((v) => {
          if (current)
            set(
              v &&
                [v.users, v.shared, v.reports].every(Number.isFinite) &&
                Array.isArray(v.areas) &&
                v.areas.every(
                  (a: Stats["areas"][number]) =>
                    a &&
                    Number.isFinite(a.reports) &&
                    [a.lat, a.lon].every(
                      (x) => typeof x === "string" || Number.isFinite(x),
                    ),
                )
                ? v
                : undefined,
            );
        })
        .catch(() => {
          if (current) set(undefined);
        });
    else set(undefined);
    return () => {
      current = false;
      photoSequence.current++;
    };
  }, [token, items]);
  async function check(o: Obstacle, present: boolean) {
    wait(true);
    try {
      await request("obstacles/" + o.id + "/check", "PUT", { present });
      const list = await request("obstacles");
      if (live.current) {
        refresh(list);
        note("Avaliação registrada.");
      }
    } catch {
      note("Não foi possível registrar a avaliação.");
    } finally {
      wait(false);
    }
  }
  const counts = new Map<string, number>();
  items.forEach((o) => counts.set(o.type, 1 + (counts.get(o.type) ?? 0)));
  return (
    <>
      {stats && (
        <details className="tools">
          <summary>Painel administrativo</summary>
          <p>
            {stats.users} contas · {stats.reports} registros · {stats.shared}{" "}
            compartilhados
          </p>
          <strong>Regiões com mais relatos</strong>
          <small>
            Centros aproximados por latitude e longitude · grade de 0,1°
          </small>
          {stats.areas.map((a) => (
            <p key={a.lat + "," + a.lon}>
              {a.lat}, {a.lon} · {a.reports}
            </p>
          ))}
        </details>
      )}
      {!!items.length && (
        <details className="tools">
          <summary>Relatos disponíveis · {items.length}</summary>
          {[...counts].map(([kind, total]) => (
            <small key={kind}>
              {kind} · {total}{" "}
            </small>
          ))}
          <p role="status">{message}</p>
          {items.map((o, i) => (
            <section key={o.id ?? i}>
              <strong>{o.type}</strong> ·{" "}
              {o.p.map((n) => n.toFixed(5)).join(", ")}
              {o.shared && (
                <small>
                  Comunitário · 30 dias · {o.confirmations} confirmações ·{" "}
                  {o.disputes} contestações
                </small>
              )}
              <div>
                {(o.hasPhoto || o.photo) && (
                  <button
                    onClick={async () => {
                      const revision = ++photoSequence.current;
                      if (photo?.o === o) return view(undefined);
                      view(undefined);
                      try {
                        const src =
                          o.photo ??
                          (await request("obstacles/" + o.id + "/photo")).photo;
                        if (revision !== photoSequence.current) return;
                        if (!src) throw Error();
                        view({ o, src });
                        note("");
                      } catch {
                        if (revision === photoSequence.current)
                          note("Foto indisponível.");
                      }
                    }}
                  >
                    {photo?.o === o ? "Ocultar foto" : "Ver foto"}
                  </button>
                )}
                {o.mine === false ? (
                  [true, false].map((present) => (
                    <button
                      key={String(present)}
                      aria-pressed={o.vote === present}
                      disabled={waiting || busy}
                      onClick={() => check(o, present)}
                    >
                      {present ? "Ainda existe" : "Não encontrei"}
                    </button>
                  ))
                ) : (
                  <button
                    disabled={busy || waiting}
                    onClick={() => {
                      if (confirm("Excluir este obstáculo?")) remove(i);
                    }}
                  >
                    Excluir
                  </button>
                )}
              </div>
              {photo?.o === o && (
                <img src={photo.src} alt={"Foto do relato de " + o.type} />
              )}
            </section>
          ))}
        </details>
      )}
    </>
  );
}
