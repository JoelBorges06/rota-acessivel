const { AuthClient } = require("@supabase/supabase-js");
const { Client } = require("pg");
const { parse } = require("dotenv");
const { readFileSync } = require("node:fs");
const { randomUUID } = require("node:crypto");
const assert = require("node:assert/strict");

async function test() {
  const auth = new AuthClient({
    url: "http://127.0.0.1:9999",
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  });
  const db = new Client({
    host: "127.0.0.1",
    port: 5432,
    database: "rota_auth",
    user: "rota_auth_admin",
    password: parse(readFileSync(".env")).ROTA_AUTH_PASSWORD,
  });
  const email = "teste-" + randomUUID() + "@example.com";
  const password = randomUUID();
  const other = "teste-" + randomUUID() + "@example.com";
  const profile = {
    profile: "Mobilidade reduzida",
    maxGrade: 6.5,
    avoid: ["Ladeira", "Escada"],
  };
  const mobility = (token, body) =>
    fetch("http://127.0.0.1:3001/mobility", {
      method: body ? "PUT" : "GET",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
  const list = (token) =>
    fetch("http://127.0.0.1:3001/obstacles", {
      headers: token ? { Authorization: "Bearer " + token } : {},
    });
  await db.connect();
  try {
    assert.equal((await list()).status, 401);
    const signup = await auth.signUp({ email, password });
    if (signup.error) throw signup.error;
    assert.ok(signup.data.session);
    console.log("Cadastro e sessão inicial OK");
    const token = signup.data.session.access_token;
    assert.equal(
      (await mobility(token, { ...profile, avoid: ["desconhecida"] })).status,
      400,
    );
    for (const maxGrade of [-1, 101, "8"]) {
      assert.equal(
        (await mobility(token, { ...profile, maxGrade })).status,
        400,
      );
    }
    assert.equal((await mobility(token, profile)).status, 200);
    assert.ok(!(await auth.signOut()).error);
    const second = await auth.signUp({ email: other, password: randomUUID() });
    if (second.error) throw second.error;
    const otherToken = second.data.session.access_token;
    const call = (key, path, method = "GET", body) =>
      fetch("http://127.0.0.1:3001/" + path, {
        method,
        headers: {
          Authorization: "Bearer " + key,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      });
    const photo = "data:image/jpeg;base64,/9j/2Q==";
    assert.equal(
      (
        await call(otherToken, "obstacles", "POST", {
          type: "Tipo desconhecido",
          p: [-13, -38.5],
        })
      ).status,
      400,
    );
    const create = async (shared) => {
      const res = await call(otherToken, "obstacles", "POST", {
        type: "Escada",
        p: [-13, -38.5],
        shared,
        photo,
      });
      assert.equal(res.status, 201);
      return (await res.json()).id;
    };
    const personal = await create(false),
      publicId = await create(true);
    assert.equal((await call(otherToken, "dashboard")).status, 401);
    assert.equal(
      (
        await call(otherToken, "obstacles/" + publicId + "/check", "PUT", {
          present: true,
        })
      ).status,
      400,
    );
    assert.deepEqual(
      await (await mobility(second.data.session.access_token)).json(),
      { profile: null, avoid: [] },
    );
    assert.ok(!(await auth.signOut()).error);
    const wrong = await auth.signInWithPassword({
      email,
      password: randomUUID(),
    });
    assert.equal(wrong.error?.code, "invalid_credentials");
    console.log("Senha incorreta recusada");
    const login = await auth.signInWithPassword({ email, password });
    if (login.error) throw login.error;
    assert.equal(login.data.user.id, signup.data.user.id);
    const saved = await (
      await mobility(login.data.session.access_token)
    ).json();
    assert.deepEqual(saved, {
      ...profile,
      avoid: [...profile.avoid, "Subida íngreme"],
    });
    console.log("Perfil restaurado após login e isolado por conta");
    const first = login.data.session.access_token;
    assert.equal(
      (await (await call(first, "obstacles/" + personal + "/photo")).json())
        .photo,
      null,
    );
    assert.equal(
      (await (await call(first, "obstacles/" + publicId + "/photo")).json())
        .photo,
      photo,
    );
    assert.equal(
      (
        await call(first, "obstacles/" + personal + "/check", "PUT", {
          present: true,
        })
      ).status,
      400,
    );
    for (const present of [false, true, true])
      assert.equal(
        (
          await call(first, "obstacles/" + publicId + "/check", "PUT", {
            present,
          })
        ).status,
        200,
      );
    const response = await list(first);
    assert.equal(response.status, 200);
    const visible = await response.json();
    assert.ok(!visible.some((o) => o.id === personal));
    const report = visible.find((o) => o.id === publicId);
    assert.equal(report.confirmations, 1);
    assert.equal(report.disputes, 0);
    assert.equal(report.vote, true);
    console.log("Login e acesso à API OK");
    assert.ok(!(await auth.signOut({ scope: "local" })).error);
    assert.ok(!(await auth.getSession()).data.session);
    console.log("Logout OK");
  } finally {
    try {
      const accounts = [email, other];
      const data = new Client({
        host: "127.0.0.1",
        port: 5432,
        database: "rota",
        user: "rota",
        password: parse(readFileSync(".env")).POSTGRES_PASSWORD,
      });
      await data.connect();
      try {
        const ids = (
          await db.query("SELECT id FROM auth.users WHERE email=ANY($1)", [
            accounts,
          ])
        ).rows.map((r) => r.id);
        await data.query(
          "DELETE FROM obstacles WHERE owner_id=ANY($1::uuid[])",
          [ids],
        );
        await data.query(
          "DELETE FROM mobility_profiles WHERE owner_id=ANY($1::uuid[])",
          [ids],
        );
      } finally {
        await data.end();
      }
      const result = await db.query(
        "DELETE FROM auth.users WHERE email=ANY($1)",
        [accounts],
      );
      console.log("Contas temporárias removidas:", result.rowCount);
    } finally {
      await db.end();
    }
  }
}
test().catch((error) => {
  console.error(error.code, error.message);
  process.exitCode = 1;
});
