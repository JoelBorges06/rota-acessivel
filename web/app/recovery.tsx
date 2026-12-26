"use client";
import { useEffect, useRef, useState } from "react";
import { AuthClient, createClient } from "@supabase/supabase-js";
import { showDialog } from "./dialog";
import Icon from "./planner-icon";

export default function Recovery({
  initial,
  withCode,
  close,
}: {
  initial: string;
  withCode: boolean;
  close: (login?: string, id?: string) => void;
}) {
  const [email, setEmail] = useState(initial);
  const [stage, step] = useState<"request" | "code" | "password" | "done">(
    withCode ? "code" : "request",
  );
  const [busy, wait] = useState(false),
    [message, note] = useState("");
  const ref = useRef<HTMLDialogElement>(null);
  const client = useRef<InstanceType<typeof AuthClient> | null>(null);
  const userId = useRef("");
  const active = useRef(false);
  useEffect(() => {
    active.current = true;
    const open = () => {
      if (!document.querySelector(".opening")) {
        observer.disconnect();
        showDialog(ref.current);
      }
    };
    const observer = new MutationObserver(open);
    observer.observe(document.body, { childList: true });
    open();
    return () => {
      active.current = false;
      observer.disconnect();
      if (client.current)
        void client.current.signOut({ scope: "local" }).catch(() => {});
    };
  }, []);
  useEffect(() => {
    ref.current?.querySelector("h2")?.focus();
  }, [stage]);
  function recovery() {
    // The recovery session must never replace the signed-in account or be stored on disk.
    if (!client.current) {
      const settings = {
        storageKey: "rota-recovery-" + crypto.randomUUID(),
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      };
      const local = process.env.NEXT_PUBLIC_LOCAL_AUTH_URL;
      client.current = local
        ? new AuthClient({ ...settings, url: local })
        : createClient(
            process.env.NEXT_PUBLIC_SUPABASE_URL!,
            (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
              process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)!,
            { auth: settings },
          ).auth;
    }
    return client.current;
  }
  function finish() {
    close(stage === "done" ? email.trim() : undefined, userId.current);
  }
  const title = {
    request: "Esqueci minha senha",
    code: "Código de recuperação",
    password: "Crie uma nova senha",
    done: "Senha atualizada",
  }[stage];
  return (
    <dialog
      ref={ref}
      aria-labelledby="recovery-heading"
      className="recovery"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) finish();
      }}
    >
      <div className="between">
        <h2 id="recovery-heading" tabIndex={-1}>
          {title}
        </h2>
        <button
          type="button"
          aria-label="Fechar"
          className="dismiss"
          disabled={busy}
          onClick={finish}
        >
          <Icon name="close" />
        </button>
      </div>
      {stage === "done" ? (
        <>
          <p>Use a nova senha para entrar no site ou no aplicativo.</p>
          <button className="go" onClick={finish}>
            Voltar para entrar
          </button>
        </>
      ) : (
        <form
          key={stage}
          onSubmit={async (e) => {
            e.preventDefault();
            if (busy) return;
            const data = new FormData(e.currentTarget),
              address = email.trim();
            wait(true);
            note("");
            try {
              const auth = recovery();
              if (stage === "request") {
                const { error } = await auth.resetPasswordForEmail(address, {
                  redirectTo: location.origin + "/",
                });
                if (error?.status === 429) {
                  note("Aguarde antes de solicitar outro código.");
                  return;
                }
                if (error && (!error.status || error.status >= 500)) throw error;
                step("code");
                return;
              }
              if (stage === "code") {
                const code = String(data.get("code")).trim();
                const { data: verified, error } = await auth.verifyOtp({
                  email: address,
                  token: code,
                  type: "recovery",
                });
                if (error || !verified.session) {
                  note(
                    error?.status === 429
                      ? "Muitas tentativas. Aguarde um pouco."
                      : "Código inválido ou expirado. Confira o e-mail ou peça um novo código.",
                  );
                  return;
                }
                if (!active.current) {
                  await auth.signOut({ scope: "local" });
                  return;
                }
                userId.current = verified.session.user.id;
                step("password");
                return;
              }
              if (stage !== "password") return;
              const password = String(data.get("password"));
              if (password !== data.get("repeat")) {
                note("As senhas não coincidem. Confira os dois campos.");
                return;
              }
              const { error } = await auth.updateUser({ password });
              if (error) {
                if (
                  error.status === 401 ||
                  error.code === "session_not_found" ||
                  error.name === "AuthSessionMissingError"
                ) {
                  step("request");
                  note("A sessão expirou. Peça outro código.");
                  return;
                }
                note(
                  error.code === "same_password"
                    ? "Escolha uma senha diferente da anterior."
                    : "Não foi possível salvar. Tente uma senha mais forte ou solicite outro código.",
                );
                return;
              }
              await auth.signOut({ scope: "global" }).catch(() => {});
              step("done");
            } catch {
              note(
                "Não foi possível conectar ao serviço. Confira sua conexão e tente novamente.",
              );
            } finally {
              wait(false);
            }
          }}
        >
          {stage !== "password" ? (
            <>
              <p>
                {stage === "request"
                  ? "Informe o e-mail da sua conta para receber um código de uso único."
                  : "Se a conta existir, você receberá um código por e-mail. Confira também a pasta de spam."}
              </p>
              <label>
                E-mail
                <input
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  disabled={busy}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
              {stage === "code" && (
                <label>
                  Código recebido por e-mail
                  <input
                    name="code"
                    autoComplete="one-time-code"
                    inputMode="numeric"
                    pattern="[0-9]{6,10}"
                    title="Digite o código numérico do e-mail"
                    required
                    disabled={busy}
                  />
                </label>
              )}
            </>
          ) : (
            <>
              <p>Escolha uma senha com pelo menos 10 caracteres.</p>
              <label>
                Nova senha
                <input
                  name="password"
                  type="password"
                  autoComplete="new-password"
                  minLength={10}
                  required
                />
              </label>
              <label>
                Confirmar nova senha
                <input
                  name="repeat"
                  type="password"
                  autoComplete="new-password"
                  minLength={10}
                  required
                />
              </label>
            </>
          )}
          <button type="submit" className="go" disabled={busy}>
            {busy
              ? "Aguarde…"
              : stage === "request"
                ? "Enviar código"
                : stage === "code"
                  ? "Verificar código"
                  : "Salvar nova senha"}
          </button>
          {stage !== "request" && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                note("");
                step("request");
              }}
            >
              Solicitar outro código
            </button>
          )}
        </form>
      )}
      <p role="alert">{message}</p>
    </dialog>
  );
}
