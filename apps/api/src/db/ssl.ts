import type { PoolConfig } from "pg";
/** disable: no TLS (private network only). require: TLS, certificate not verified. verify-full: TLS with certificate + hostname verification (optionally a custom CA). */
export function poolSsl(mode: string, ca?: string): PoolConfig["ssl"] {
  if (mode === "verify-full") return { rejectUnauthorized: true, ...(ca ? { ca } : {}) };
  if (mode === "require") return { rejectUnauthorized: false };
  return undefined;
}
