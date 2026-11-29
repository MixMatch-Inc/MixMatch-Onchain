"use client";
import { useState } from "react";
import Link from "next/link";
import type { Drop } from "@mixmatch/contracts";
import { api, errMsg } from "@/lib/client";
import { PostCard, PostForm } from "./PostCard";
import { useToast } from "./Toast";

export function CircleFeed({ slug, circleName, initial, nextCursor, canPost, signedIn }: { slug: string; circleName: string; initial: Drop[]; nextCursor: string | null; canPost: boolean; signedIn: boolean }) {
  const [items, setItems] = useState(initial); const [cursor, setCursor] = useState(nextCursor); const [loading, setLoading] = useState(false); const [loadErr, setLoadErr] = useState("");
  const toast = useToast();
  async function more() {
    if (!cursor || loading) return; setLoading(true); setLoadErr("");
    const r = await api("GET", `/v1/circles/${slug}/posts?limit=20&cursor=${encodeURIComponent(cursor)}`);
    setLoading(false);
    if (!r.ok) return setLoadErr(errMsg(r));
    setItems((prev) => [...prev, ...r.data.items.filter((n: Drop) => !prev.some((p) => p.id === n.id))]); setCursor(r.data.nextCursor);
  }
  const create = async (b: any) => { const r = await api("POST", `/v1/circles/${slug}/posts`, b); if (!r.ok) return errMsg(r); setItems((p) => [r.data, ...p]); toast("Shared with the Circle"); return null; };
  return (
    <section aria-labelledby="drops">
      <div className="row between"><h2 id="drops" style={{ fontSize: 28 }}>Drops</h2><span className="eyebrow">Newest first</span></div>
      {canPost ? <details className="composer" open={items.length === 0}><summary className="btn btn-primary btn-sm">Share a drop</summary><div style={{ marginTop: 14 }}><PostForm submitLabel="Share with the Circle" onSubmit={create} /></div></details>
        : <p className="notice" style={{ margin: "12px 0" }}>{signedIn ? `Join ${circleName} to share drops.` : <><Link href={`/auth?next=/circles/${slug}`} style={{ color: "var(--lagoon)", fontWeight: 700 }}>Sign in</Link> and join to share drops.</>}</p>}
      {items.length === 0 && <div className="empty"><b>No drops yet.</b><p>{canPost ? "Be the first: share a track and one line on why it matters." : "Be the first once you join."}</p></div>}
      {items.map((p) => <PostCard key={p.id} post={p} signedIn={signedIn} onChanged={(n) => setItems((prev) => n ? prev.map((x) => x.id === p.id ? n : x) : prev.filter((x) => x.id !== p.id))} />)}
      {cursor && <div style={{ textAlign: "center", marginTop: 16 }}><button className="btn btn-ghost" disabled={loading} onClick={more}>{loading ? "Loading…" : "Load older drops"}</button>{loadErr && <p role="alert" className="err">{loadErr}</p>}</div>}
    </section>
  );
}
