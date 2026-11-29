import { HttpException, Inject, Injectable } from "@nestjs/common";
import { Pool } from "pg";
import { PG } from "./db/db.module";

/** Fixed-window counters in Postgres: correct across multiple API instances and survives restarts. */
@Injectable()
export class RateLimit {
  constructor(@Inject(PG) private pg: Pool) {}
  async hit(key: string, limit: number, windowSec: number): Promise<boolean> {
    const r = await this.pg.query(
      `INSERT INTO auth.rate_limits(key, window_start, count) VALUES ($1, to_timestamp(floor(extract(epoch from now()) / $2) * $2), 1)
       ON CONFLICT (key, window_start) DO UPDATE SET count = auth.rate_limits.count + 1 RETURNING count`, [key, windowSec]);
    if (Math.random() < 0.02) this.pg.query("DELETE FROM auth.rate_limits WHERE window_start < now() - interval '1 day'").catch(() => {});
    return r.rows[0].count <= limit;
  }
  async enforce(key: string, limit: number, windowSec: number) { if (!(await this.hit(key, limit, windowSec))) throw new HttpException("rate_limited", 429); }
}
