"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { api, errMsg } from "@/lib/client";
import { useToast } from "./Toast";

const ago = (d: string) => { const s = (Date.now() - new Date(d).getTime()) / 1000; return s < 60 ? "just now" : s < 3600 ? `${Math.floor(s / 60)} min ago` : s < 86400 ? `${Math.floor(s / 3600)} h ago` : new Date(d).toLocaleDateString("en-NG", { day: "numeric", month: "short" }); };

export function NotificationsView({ initial, nextCursor }: { initial: any[]; nextCursor: string | null }) {
  const [items, setItems] = useState(initial); const [cursor, setCursor] = useState(nextCursor); const [busy, setBusy] = useState(false);
  const router = useRouter(); const toast = useToast();
  const unread = items.filter((n) => !n.read).length;
  async function more() { if (!cursor) return; setBusy(true); const r = await api("GET", `/v1/me/notifications?limit=20&cursor=${encodeURIComponent(cursor)}`); setBusy(false); if (!r.ok) return toast(errMsg(r), "err"); setItems((p) => [...p, ...r.data.items]); setCursor(r.data.nextCursor); }
  async function readAll() { const r = await api("POST", "/v1/me/notifications/read-all"); if (r.ok) { setItems((p) => p.map((n) => ({ ...n, read: true }))); window.dispatchEvent(new Event("mm:counts")); router.refresh(); } else toast(errMsg(r), "err"); }
  async function open(n: any) { if (!n.read) { await api("POST", `/v1/me/notifications/${n.id}/read`); setItems((p) => p.map((x) => x.id === n.id ? { ...x, read: true } : x)); window.dispatchEvent(new Event("mm:counts")); } router.push(n.link); }
  return (
    <>
      <div className="phead"><span className="eyebrow">Notifications</span><h1>What's new.</h1><p>{unread ? `${unread} unread.` : "You're all caught up."} Choose what you get in <Link href="/settings#notifications" style={{ color: "var(--lagoon)", fontWeight: 700 }}>Settings</Link>.</p></div>
      <div className="row" style={{ marginBottom: 12 }}><button className="btn btn-ghost btn-sm" disabled={!unread} onClick={readAll}>Mark all as read</button></div>
      {items.length === 0 && <div className="empty"><b>Nothing yet.</b><p>Follows, booking inquiries, gig updates, messages and your Mix Drop show up here.</p></div>}
      <ul className="notes">
        {items.map((n) => (
          <li key={n.id}><button className={`note-row${n.read ? "" : " unread"}`} onClick={() => open(n)}>
            <span className="note-dot" aria-hidden />
            <span className="grow"><b>{n.title}</b>{n.body && <span className="nb">{n.body}</span>}<small>{ago(n.createdAt)} · {n.category}{!n.read && <span className="sr-only"> · unread</span>}</small></span>
          </button></li>))}
      </ul>
      {cursor && <div style={{ marginTop: 14 }}><button className="btn btn-ghost" disabled={busy} onClick={more}>{busy ? "Loading…" : "Older notifications"}</button></div>}
    </>
  );
}
