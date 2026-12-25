// Standalone integration test. Always use an isolated, in-memory PostgreSQL.
const { PGlite } = require("@electric-sql/pglite");
const { readFileSync } = require("node:fs");
const assert = require("node:assert/strict");
async function test() {
  const db = new PGlite();
  try {
    await db.exec(`create role anon;create role authenticated;
 create schema auth;
 create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,deleted_at timestamptz);
 create function auth.uid() returns uuid language sql as $$ select current_setting('request.jwt.claim.sub')::uuid $$;
 insert into auth.users values(gen_random_uuid(),'admin@example.test',now(),null),(gen_random_uuid(),'other@example.test',now(),null),(gen_random_uuid(),'waiting@example.test',null,null);`);
    const migration = readFileSync("db/production/supabase.sql", "utf8");
    await db.exec(migration);
    await db.exec(migration);
    await db.exec(
      "insert into rota_private.admins values('admin@example.test')",
    );
    const login = async (name) => {
      await db.exec("reset role");
      await db.query(
        "select set_config('request.jwt.claim.sub',id::text,false) from auth.users where email=$1",
        [name + "@example.test"],
      );
      await db.exec("set role authenticated");
    };
    const call = async (resource, verb = "GET", body = {}) =>
      (
        await db.query(
          "select public.rota_community($1,$2,$3::jsonb) as result",
          [resource, verb, JSON.stringify(body)],
        )
      ).rows[0].result;
    await db.exec("set role anon");
    await assert.rejects(call("obstacles"), { code: "42501" });
    await login("waiting");
    await assert.rejects(call("dashboard"), { code: "42501" });
    await login("admin");
    await assert.rejects(db.query("select * from rota_private.admins"), {
      code: "42501",
    });
    const payload = {
      type: "Escada",
      p: [-13, -38.5],
      photo: "data:image/jpeg;base64,/9j/2Q==",
    };
    const personal = await call("obstacles", "POST", payload);
    const shared = await call("obstacles", "POST", {
      ...payload,
      shared: true,
    });
    assert.equal((await call("dashboard")).shared, 1);
    await assert.rejects(
      call("obstacles/" + shared.id + "/check", "PUT", { present: true }),
      { code: "42501" },
    );
    const prefs = {
      profile: "Cadeira de rodas",
      avoid: ["Ladeira"],
      maxGrade: 5,
    };
    assert.deepEqual((await call("mobility", "PUT", prefs)).avoid, [
      "Ladeira",
      "Subida íngreme",
    ]);
    await assert.rejects(call("mobility", "PUT", { ...prefs, maxGrade: 120 }));
    await login("other");
    assert.equal(await call("dashboard"), null);
    assert.equal((await call("mobility")).profile, null);
    assert.equal((await call("obstacles")).length, 1);
    assert.equal(
      (await call("obstacles/" + personal.id + "/photo")).photo,
      null,
    );
    assert.equal(
      (await call("obstacles/" + shared.id + "/photo")).photo,
      payload.photo,
    );
    await assert.rejects(
      call("obstacles/" + personal.id + "/check", "PUT", { present: true }),
      { code: "42501" },
    );
    for (const present of [false, true, true])
      await call("obstacles/" + shared.id + "/check", "PUT", { present });
    assert.equal(
      (await call("obstacles/" + shared.id, "DELETE")).removed,
      false,
    );
    await login("admin");
    const row = (await call("obstacles")).find((r) => r.id === shared.id);
    assert.equal(row.confirmations, 1);
    assert.equal(row.disputes, 0);
    assert.equal(
      (await call("obstacles/" + shared.id, "DELETE")).removed,
      true,
    );
    await db.exec("reset role");
    assert.equal(
      (await db.query("select * from rota_private.votes")).rows.length,
      0,
    );
    console.log(
      "OK: migração repetível, acesso, painel, preferências, fotos, votos e exclusão",
    );
  } finally {
    await db.close();
  }
}
test().catch((e) => {
  console.error(e.message, e.where, e.code);
  process.exitCode = 1;
});
