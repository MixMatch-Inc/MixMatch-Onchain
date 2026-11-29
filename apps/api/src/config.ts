/** Central, validated configuration. In production every security-relevant value must be set explicitly: no silent dev defaults. */
const DEV_DB = "postgres://mixmatch:mixmatch_dev@localhost:5439/mixmatch";
const DEV_SECRET = "dev-only-secret-do-not-use-in-production-0123456789";

function required(env: NodeJS.ProcessEnv, isProd: boolean, name: string, devDefault?: string): string {
  const v = env[name];
  if (v) return v;
  if (!isProd && devDefault !== undefined) return devDefault;
  throw new Error(`Missing required environment variable ${name}${isProd ? " (production)" : ""}`);
}

export function loadConfig() {
  const env = process.env; const isProd = env.NODE_ENV === "production";
  const required_ = (name: string, d?: string) => required(env, isProd, name, d);
  const authSecret = required_("AUTH_SECRET", DEV_SECRET);
  if (isProd && authSecret.length < 32) throw new Error("AUTH_SECRET must be at least 32 characters in production");
  const webOrigins = required_("WEB_ORIGIN", "http://localhost:3000,http://127.0.0.1:3000").split(",").map((s) => s.trim()).filter(Boolean);
  if (isProd && webOrigins.some((o) => !o.startsWith("https://"))) throw new Error("WEB_ORIGIN must be https in production");
  const databaseSsl = required_("DATABASE_SSL", "disable");
  if (!["disable", "require", "verify-full"].includes(databaseSsl)) throw new Error("DATABASE_SSL must be disable, require or verify-full");
  if (isProd && env.STAFF_MFA_REQUIRED === "false") throw new Error("STAFF_MFA_REQUIRED cannot be disabled in production");
  const internalKey = required_("INTERNAL_PROXY_KEY", "");
  if (isProd && internalKey.length < 24) throw new Error("INTERNAL_PROXY_KEY must be at least 24 characters in production");
  return {
    isProd,
    port: Number(env.API_PORT ?? 4000),
    databaseUrl: required_("DATABASE_URL", DEV_DB),
    authSecret,
    databaseSsl: databaseSsl as "disable" | "require" | "verify-full", databaseCa: env.DATABASE_CA,
    webOrigins, webPublicUrl: webOrigins[0],
    emailNotifications: env.EMAIL_NOTIFICATIONS === "true",
    /** Staff endpoints require a TOTP-verified session. Always on in production. */
    staffMfaRequired: isProd ? true : env.STAFF_MFA_REQUIRED === "true",
    staffMfaWindowMs: 12 * 3600_000,
    internalKey,
    /** Fictional seed people/gigs are only ever served when explicitly enabled; never by default in production. */
    demoData: env.DEMO_DATA ? env.DEMO_DATA === "true" : !isProd,
    cookieName: isProd ? "__Host-mm_session" : "mm_session",
    mail: { transport: (env.MAIL_TRANSPORT ?? (isProd ? "smtp" : "smtp")) as "smtp" | "memory", host: env.SMTP_HOST ?? "localhost", port: Number(env.SMTP_PORT ?? 1026), user: env.SMTP_USER, pass: env.SMTP_PASS, from: env.MAIL_FROM ?? "MixMatch <no-reply@mixmatch.local>" },
    codeTtlMs: 10 * 60_000,
    sessionAbsoluteMs: 30 * 24 * 3600_000,
    sessionIdleMs: 7 * 24 * 3600_000,
  };
}
export type Config = ReturnType<typeof loadConfig>;
export const CONFIG = Symbol("CONFIG");
