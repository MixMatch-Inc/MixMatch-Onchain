import { API_URL, INTERNAL_KEY } from "@/lib/server-env";

// Same-origin gateway to the API. Only allow-listed routes pass; the browser never learns the API address or the internal key.
const ALLOWED = /^v1\/(auth|me|people|circles|drops|posts|conversations|decisions|staff|booking-requests|opportunities|applications|reports|admin|discover|cities|artists)(\/|$)/;
const MAX_BODY = 40_000;

async function proxy(req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  const p = path.join("/");
  if (!ALLOWED.test(p)) return Response.json({ statusCode: 404, message: "not_found" }, { status: 404 });
  const h = new Headers();
  for (const k of ["content-type", "cookie", "origin", "user-agent"]) { const v = req.headers.get(k); if (v) h.set(k, v); }
  if (INTERNAL_KEY) h.set("x-internal-key", INTERNAL_KEY);
  // The rightmost X-Forwarded-For entry is the one appended by our own trusted edge; client-supplied values to its left are ignored.
  const xff = req.headers.get("x-forwarded-for")?.split(",").map((s) => s.trim()).filter(Boolean).pop();
  if (xff) h.set("x-client-ip", xff);
  let body: string | undefined;
  if (!["GET", "HEAD"].includes(req.method)) { body = await req.text(); if (body.length > MAX_BODY) return Response.json({ statusCode: 413, message: "payload_too_large" }, { status: 413 }); }
  let r: Response;
  try { r = await fetch(`${API_URL}/${p}${new URL(req.url).search}`, { method: req.method, headers: h, body: body || undefined, redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(10_000) }); }
  catch { return Response.json({ statusCode: 502, message: "api_unreachable" }, { status: 502 }); }
  const out = new Headers({ "cache-control": "no-store" });
  const ct = r.headers.get("content-type"); if (ct) out.set("content-type", ct);
  for (const c of r.headers.getSetCookie()) out.append("set-cookie", c);
  return new Response([204, 205, 304].includes(r.status) ? null : await r.text(), { status: r.status, headers: out });
}
export { proxy as GET, proxy as POST, proxy as PUT, proxy as PATCH, proxy as DELETE };
