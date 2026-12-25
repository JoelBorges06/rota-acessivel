const { readFileSync, writeFileSync, existsSync } = require("node:fs");
const { randomBytes } = require("node:crypto");
const { spawnSync } = require("node:child_process");
const { createRequire } = require("node:module");
const path = require("node:path");
process.chdir(path.resolve(__dirname, ".."));
const apiRequire = createRequire(path.resolve("api/package.json"));
const { Client } = apiRequire("pg");
const { parse } = apiRequire("dotenv");
function create(file, body) {
  if (!existsSync(file)) writeFileSync(file, body, { mode: 0o600, flag: "wx" });
}
const password = () => randomBytes(32).toString("hex");
create(".env", "POSTGRES_PASSWORD=" + password() + "\n");
create(
  "api/.env",
  readFileSync("api/.env.example", "utf8").replace("TROCAR", password()),
);
const secret = parse(readFileSync(".env")).POSTGRES_PASSWORD;
const connection = parse(readFileSync("api/.env")).DATABASE_URL;
function docker(...args) {
  const result = spawnSync("docker", ["compose", ...args], {
    stdio: "inherit",
    env: { ...process.env, POSTGRES_PASSWORD: secret },
  });
  if (result.error?.code === "ENOENT")
    throw Error(
      "Docker Desktop não encontrado. Instale e abra o Docker Desktop, depois execute npm run db:setup.",
    );
  if (result.status !== 0)
    throw Error(
      "Docker Compose falhou. Verifique se o Docker Desktop está ativo em modo Linux e a porta 5432 está livre.",
    );
}
async function main() {
  if (!secret || secret === "TROCAR")
    throw Error("Configure POSTGRES_PASSWORD no .env");
  const url = new URL(connection);
  if (
    url.hostname !== "127.0.0.1" ||
    url.port !== "5432" ||
    url.pathname !== "/rota" ||
    url.username !== "rota_api" ||
    !/^[a-f0-9]{64}$/.test(url.password)
  )
    throw Error(
      "A configuração existente difere do padrão local. Confira api/.env antes de continuar.",
    );
  if (process.argv.includes("--prepare")) {
    console.log("Configuração local preparada. Nenhum contêiner iniciado.");
    return;
  }
  docker("up", "-d", "--wait", "--wait-timeout", "180", "db");
  const admin = new Client({
    host: "127.0.0.1",
    port: 5432,
    database: "rota",
    user: "rota",
    password: secret,
    connectionTimeoutMillis: 8000,
  });
  await admin.connect();
  try {
    await admin.query("BEGIN");
    for (const f of [
      "01-schema.sql",
      "02-salvador.sql",
      "03-mobility.sql",
      "04-community.sql",
    ])
      await admin.query(readFileSync("db/" + f, "utf8"));
    const role = await admin.query(
      "SELECT rolsuper,rolcreatedb,rolcreaterole FROM pg_roles WHERE rolname='rota_api'",
    );
    if (!role.rowCount)
      await admin.query(
        "CREATE ROLE rota_api LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD '" +
          url.password +
          "'",
      );
    else if (Object.values(role.rows[0]).some(Boolean))
      throw Error(
        "O usuário rota_api tem privilégios administrativos inesperados.",
      );
    await admin.query(
      "GRANT SELECT,INSERT,UPDATE ON mobility_profiles TO rota_api; GRANT USAGE ON SCHEMA public TO rota_api; GRANT SELECT ON edges TO rota_api; GRANT SELECT,INSERT,DELETE ON obstacles TO rota_api; GRANT SELECT,INSERT,UPDATE ON obstacle_checks TO rota_api; GRANT USAGE ON SEQUENCE obstacles_id_seq TO rota_api; GRANT EXECUTE ON FUNCTION best_path(uuid,text[]) TO rota_api",
    );
    await admin.query("COMMIT");
  } finally {
    await admin.end();
  }
  const app = new Client({
    connectionString: connection,
    connectionTimeoutMillis: 8000,
  });
  await app.connect();
  try {
    console.table(
      (
        await app.query(
          "SELECT current_database() AS banco,current_user AS usuario,current_setting('server_version') AS postgres,postgis_lib_version() AS postgis,pgr_version() AS pgrouting",
        )
      ).rows,
    );
    await app.query(readFileSync("test/pilot.sql", "utf8"));
    console.log(
      "Teste de Salvador aprovado. O obstáculo de teste foi revertido.",
    );
  } finally {
    await app.end();
  }
}
main().catch((e) => {
  console.error(
    e.message
      .replaceAll(secret || "***", "***")
      .replaceAll(connection || "***", "***"),
  );
  process.exitCode = 1;
});
