export const dynamic = "force-dynamic";
/** Liveness for the web tier (does not depend on the API). */
export function GET() { return Response.json({ ok: true }); }
