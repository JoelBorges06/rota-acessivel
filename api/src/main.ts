import "reflect-metadata";
import "dotenv/config";
import {
  Module,
  Controller,
  Get,
  Post,
  Put,
  Body,
  Headers,
  UnauthorizedException,
  BadRequestException,
  ServiceUnavailableException,
  Delete,
  Param,
} from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { Pool } from "pg";
import { AuthClient, createClient } from "@supabase/supabase-js";
const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, DATABASE_URL } = process.env;
const auth = process.env.LOCAL_AUTH_URL
  ? new AuthClient({
      url: process.env.LOCAL_AUTH_URL,
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    })
  : SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY
    ? createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
        auth: { persistSession: false },
      }).auth
    : null;
const pool = new Pool({
  connectionString: DATABASE_URL,
  connectionTimeoutMillis: 3000,
});
async function owner(header: string) {
  if (!auth || !DATABASE_URL)
    throw new ServiceUnavailableException("Configure Supabase e PostgreSQL");
  if (!header?.startsWith("Bearer ")) throw new UnauthorizedException();
  const { data, error } = await auth.getUser(header.slice(7));
  if (error || !data.user) throw new UnauthorizedException();
  return data.user.id;
}
const { profiles, types } = require("../../src/mobility.json");
@Controller()
class Api {
  @Get("mobility")
  async mobility(@Headers("authorization") token: string) {
    const user = await owner(token);
    const { rows } = await pool.query(
      'SELECT profile, avoid, max_grade AS "maxGrade" FROM mobility_profiles WHERE owner_id=$1',
      [user],
    );
    return rows[0] ?? { profile: null, avoid: [] };
  }

  @Put("mobility")
  async saveMobility(
    @Headers("authorization") token: string,
    @Body()
    data: { profile: string; avoid: string[]; maxGrade?: number | null },
  ) {
    const user = await owner(token);
    if (
      typeof data?.profile !== "string" ||
      !Object.hasOwn(profiles, data.profile) ||
      !Array.isArray(data.avoid) ||
      (data.maxGrade != null &&
        (!Number.isFinite(data.maxGrade) ||
          data.maxGrade < 0 ||
          data.maxGrade > 100)) ||
      data.avoid.length > types.length ||
      data.avoid.some((t) => !types.includes(t))
    )
      throw new BadRequestException();
    const avoid = new Set(data.avoid);
    if (avoid.has("Ladeira")) avoid.add("Subida íngreme");
    const { rows } = await pool.query(
      `INSERT INTO mobility_profiles(owner_id,profile,avoid,max_grade) VALUES ($1,$2,$3,$4)
       ON CONFLICT(owner_id) DO UPDATE SET profile=EXCLUDED.profile,avoid=EXCLUDED.avoid,
       max_grade=CASE WHEN $5 THEN EXCLUDED.max_grade ELSE mobility_profiles.max_grade END
       RETURNING profile,avoid,max_grade AS "maxGrade"`,
      [
        user,
        data.profile,
        [...avoid],
        data.maxGrade ?? null,
        data.maxGrade !== undefined,
      ],
    );
    return rows[0];
  }
  @Get("health") health() {
    return { status: "ok", configured: !!(auth && DATABASE_URL) };
  }
  @Get("dashboard") async dashboard(@Headers("authorization") token: string) {
    const user = await owner(token);
    if (
      !process.env.ROTA_ADMIN_IDS?.split(",")
        .map((id) => id.trim())
        .includes(user)
    )
      throw new UnauthorizedException();
    const totals = await pool.query(
      "SELECT count(*)::int reports, count(*) FILTER(WHERE shared)::int shared, (SELECT count(*)::int FROM (SELECT owner_id FROM obstacles UNION SELECT owner_id FROM mobility_profiles) AS accounts) users FROM obstacles",
    );
    const areas = await pool.query(
      "SELECT round(ST_Y(geom)::numeric,1) lat,round(ST_X(geom)::numeric,1) lon,count(*)::int reports FROM obstacles GROUP BY 1,2 ORDER BY 3 DESC LIMIT 10",
    );
    return { ...totals.rows[0], areas: areas.rows };
  }
  @Put("obstacles/:id/check") async confirmReport(
    @Headers("authorization") token: string,
    @Param("id") id: string,
    @Body() data: { present: boolean },
  ) {
    const user = await owner(token);
    if (!/^\d{1,18}$/.test(id) || typeof data?.present !== "boolean")
      throw new BadRequestException();
    const result = await pool.query(
      "INSERT INTO obstacle_checks(obstacle_id,voter,present) SELECT id,$2,$3 FROM obstacles WHERE id=$1 AND shared AND owner_id<>$2 ON CONFLICT(obstacle_id,voter) DO UPDATE SET present=EXCLUDED.present,checked_at=now()",
      [id, user, data.present],
    );
    if (!result.rowCount) throw new BadRequestException();
    return { ok: true };
  }
  @Get("obstacles/:id/photo") async photo(
    @Headers("authorization") token: string,
    @Param("id") id: string,
  ) {
    const user = await owner(token);
    if (!/^\d{1,18}$/.test(id)) throw new BadRequestException();
    const result = await pool.query(
      "SELECT photo FROM obstacles WHERE id=$1 AND (owner_id=$2 OR shared)",
      [id, user],
    );
    return { photo: result.rows[0]?.photo ?? null };
  }
  @Get("obstacles") async list(@Headers("authorization") token: string) {
    const user = await owner(token);
    return (
      await pool.query(
        `SELECT o.id,o.kind AS type, ARRAY[ST_Y(o.geom),ST_X(o.geom)] AS p,o.shared,o.owner_id=$1 AS mine,o.photo IS NOT NULL AS "hasPhoto",
 count(*) FILTER(WHERE c.present)::int AS confirmations,count(*) FILTER(WHERE NOT c.present)::int AS disputes,
 bool_or(c.present) FILTER(WHERE c.voter=$1) AS vote
 FROM obstacles o LEFT JOIN obstacle_checks c ON o.id=c.obstacle_id AND c.checked_at>now()-interval '30 days'
 WHERE o.owner_id=$1 OR o.shared GROUP BY o.id ORDER BY o.id DESC`,
        [user],
      )
    ).rows;
  }
  @Post("obstacles") async create(
    @Headers("authorization") token: string,
    @Body()
    data: { type: string; p: number[]; shared?: boolean; photo?: string },
  ) {
    const user = await owner(token);
    if (
      typeof data?.type !== "string" ||
      ![...types, "Calçada bloqueada", "Obra na via"].includes(data.type) ||
      (data.photo != null &&
        (typeof data.photo !== "string" ||
          data.photo.length > 80000 ||
          !/^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/]+=*$/.test(
            data.photo,
          ))) ||
      data.type.length > 80 ||
      !Array.isArray(data.p) ||
      data.p.length !== 2 ||
      !data.p.every(Number.isFinite) ||
      Math.abs(data.p[0]) > 90 ||
      Math.abs(data.p[1]) > 180
    )
      throw new BadRequestException();
    return (
      await pool.query(
        "INSERT INTO obstacles(owner_id,kind,geom,shared,photo) VALUES ($1,$2,ST_SetSRID(ST_MakePoint($3,$4),4326),$5,$6) RETURNING id",
        [
          user,
          data.type,
          data.p[1],
          data.p[0],
          data.shared === true,
          data.photo ?? null,
        ],
      )
    ).rows[0];
  }
  @Delete("obstacles/:id") async remove(
    @Headers("authorization") token: string,
    @Param("id") id: string,
  ) {
    const user = await owner(token);
    if (!/^\d{1,18}$/.test(id)) throw new BadRequestException();
    return {
      removed: (
        await pool.query("DELETE FROM obstacles WHERE owner_id=$1 AND id=$2", [
          user,
          id,
        ])
      ).rowCount,
    };
  }
  @Post("salvador") async pilot(
    @Headers("authorization") token: string,
    @Body() data: { avoid: string[] },
  ) {
    const user = await owner(token);
    if (
      !Array.isArray(data?.avoid) ||
      data.avoid.length > 25 ||
      data.avoid.some((v) => typeof v !== "string" || v.length > 80)
    )
      throw new BadRequestException();
    const avoid = [...data.avoid, "Calçada bloqueada", "Obra na via"];
    return (
      await pool.query("SELECT best_path($1::uuid,$2::text[]) AS id", [
        user,
        avoid,
      ])
    ).rows[0];
  }
}
@Module({ controllers: [Api] })
class App {}
async function main() {
  const app = await NestFactory.create(App);
  app.enableCors({ origin: process.env.WEB_ORIGIN || "http://localhost:3000" });
  await app.listen(3001, "127.0.0.1");
}
void main();
