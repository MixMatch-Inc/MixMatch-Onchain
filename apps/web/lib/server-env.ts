import "server-only";
const isProd = process.env.NODE_ENV === "production";
function need(name: string, dev: string) { const v = process.env[name]; if (v) return v; if (isProd) throw new Error(`Missing required environment variable ${name}`); return dev; }
export const API_URL = need("API_URL", "http://localhost:4000");
export const INTERNAL_KEY = need("INTERNAL_PROXY_KEY", "");
export const IS_PROD = isProd;
