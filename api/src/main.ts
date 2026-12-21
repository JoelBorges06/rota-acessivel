import "reflect-metadata";
import "dotenv/config";
import {
  Module,
  Controller,
  Get,
  Post,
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
import { createClient } from "@supabase/supabase-js";
const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, DATABASE_URL } = process.env;
const auth =
  SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY
    ? createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
        auth: { persistSession: false },
      })
    : null;
const pool = new Pool({
  connectionString: DATABASE_URL,
  connectionTimeoutMillis: 3000,
});
async function owner(header: string) {
  if (!auth || !DATABASE_URL)
    throw new ServiceUnavailableException("Configure Supabase e PostgreSQL");
  if (!header?.startsWith("Bearer ")) throw new UnauthorizedException();
  const { data, error } = await auth.auth.getUser(header.slice(7));
  if (error || !data.user) throw new UnauthorizedException();
  return data.user.id;
}
@Controller()
class Api {
  @Get("health") health() {
    return { status: "ok", configured: !!(auth && DATABASE_URL) };
  }
  @Get("obstacles") async list(@Headers("authorization") token: string) {
    const user = await owner(token);
    return (
      await pool.query(
        "SELECT id, kind AS type, ARRAY[ST_Y(geom),ST_X(geom)] AS p FROM obstacles WHERE owner_id=$1 ORDER BY id DESC",
        [user],
      )
    ).rows;
  }
  @Post("obstacles") async create(
    @Headers("authorization") token: string,
    @Body() data: { type: string; p: number[] },
  ) {
    const user = await owner(token);
    if (
      typeof data?.type !== "string" ||
      !data.type.trim() ||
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
        "INSERT INTO obstacles(owner_id,kind,geom) VALUES ($1,$2,ST_SetSRID(ST_MakePoint($3,$4),4326)) RETURNING id",
        [user, data.type, data.p[1], data.p[0]],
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
