import { Global, Inject, Injectable, Module, OnApplicationShutdown } from "@nestjs/common";
import { Pool } from "pg";
import { CONFIG, Config } from "../config";
import { poolSsl } from "./ssl";

export const PG = Symbol("PG");

@Injectable()
class PoolCloser implements OnApplicationShutdown {
  constructor(@Inject(PG) private pool: Pool) {}
  async onApplicationShutdown() { await this.pool.end().catch(() => {}); }
}

@Global()
@Module({
  providers: [
    { provide: PG, inject: [CONFIG], useFactory: (c: Config) => new Pool({ connectionString: c.databaseUrl, max: 10, ssl: poolSsl(c.databaseSsl, c.databaseCa), connectionTimeoutMillis: 5000 }) },
    PoolCloser,
  ],
  exports: [PG],
})
export class DbModule {}
