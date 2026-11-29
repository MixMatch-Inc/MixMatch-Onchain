"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { api, errMsg } from "@/lib/client";
import { Avatar } from "./ui";
import { ReportModal } from "./Report";
import { useToast } from "./Toast";

const time = (d: string) => new Date(d).toLocaleTimeString("en-NG", { hour: "numeric", minute: "2-digit" });
const day = (d: string) => new Date(d).toLocaleDateString("en-NG", { weekday: "short", day: "numeric", month: "short" });

export function ConversationList({ initial }: { initial: any[] }) {
  const [items, setItems] = useState(initial);
  useEffect(() => { const t = setInterval(async () => { if (document.hidden) return; const r = await api("GET", "/v1/conversations"); if (r.ok) setItems(r.data); }, 15_000); return () => clearInterval(t); }, []);
  return (
    <>
      <div className="phead"><span className="eyebrow">Messages</span><h1>Conversations.</h1><p>Private, text-only messages between members. They aren't end-to-end encrypted: moderators can review a message only if someone reports it. Start one from anyone's profile.</p></div>
      {items.length === 0 && <div className="empty"><b>No conversations yet.</b><p>Open a profile on <Link href="/discover" style={{ color: "var(--lagoon)", fontWeight: 700 }}>Discover</Link> and choose Message.</p></div>}
      <ul className="notes">{items.map((c) => (
        <li key={c.id}><Link href={`/messages/${c.id}`} className={`note-row${c.unread ? " unread" : ""}`} style={{ alignItems: "center" }}>
          <Avatar p={c.other} size={48} /><span className="grow"><b>{c.other.name}</b><span className="nb" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.lastMine ? "You: " : ""}{c.preview || "No messages yet"}</span></span>
          <span style={{ textAlign: "right" }}>{c.lastAt && <small style={{ color: "var(--mute)" }}>{day(c.lastAt)}</small>}{c.unread > 0 && <span className="chip" style={{ color: "var(--ember)", marginLeft: 8 }} aria-label={`${c.unread} unread`}>{c.unread}</span>}</span>
        </Link></li>))}</ul>
    </>
  );
}

type Msg = { id: string; mine: boolean; body: string; removed: boolean; createdAt: string; clientId?: string; state?: "sending" | "failed" };
const uid = () => (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`).slice(0, 36);

/** Conversation thread: text-only rendering (React text nodes, never HTML), 5 s polling while visible, optimistic send with retry. */
export function Thread({ id, initial }: { id: string; initial: any }) {
  const other = initial.conversation.other; const [canSend] = useState(initial.conversation.canSend);
  const [msgs, setMsgs] = useState<Msg[]>(initial.messages); const [older, setOlder] = useState<string | null>(initial.nextBefore);
  const [text, setText] = useState(""); const [err, setErr] = useState(""); const [reportId, setReportId] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null); const toast = useToast();
  const markRead = useCallback(() => { api("POST", `/v1/conversations/${id}/read`).then(() => window.dispatchEvent(new Event("mm:counts"))); }, [id]);
  useEffect(() => { markRead(); endRef.current?.scrollIntoView({ block: "end" }); }, [markRead]);
  useEffect(() => {
    const poll = async () => {
      if (document.hidden) return;
      const r = await api("GET", `/v1/conversations/${id}?limit=30`);
      if (!r.ok) return;
      setMsgs((prev) => { const pending = prev.filter((m) => m.state); const known = new Map(prev.filter((m) => !m.state).map((m) => [m.id, m])); for (const m of r.data.messages as Msg[]) known.set(m.id, m); const merged = [...known.values()].sort((a, b) => Number(a.id) - Number(b.id)); const fresh = merged.length > prev.filter((m) => !m.state).length; if (fresh) markRead(); return [...merged, ...pending.filter((p) => !merged.some((m) => m.clientId && m.clientId === p.clientId))]; });
    };
    const t = setInterval(poll, 5000); return () => clearInterval(t);
  }, [id, markRead]);
  useEffect(() => { endRef.current?.scrollIntoView({ block: "end", behavior: "smooth" }); }, [msgs.length]);

  async function loadOlder() { if (!older) return; const r = await api("GET", `/v1/conversations/${id}?limit=30&before=${older}`); if (!r.ok) return toast(errMsg(r), "err"); setMsgs((p) => [...r.data.messages, ...p]); setOlder(r.data.nextBefore); }
  async function deliver(clientId: string, body: string) {
    const r = await api("POST", `/v1/conversations/${id}/messages`, { body, clientId });
    setMsgs((p) => p.map((m) => m.clientId === clientId && m.state ? (r.ok ? { ...r.data, state: undefined } : { ...m, state: "failed" }) : m));
    if (!r.ok) setErr(errMsg(r)); else setErr("");
  }
  function send(e?: React.FormEvent) {
    e?.preventDefault(); const body = text.trim(); if (!body || !canSend) return;
    const clientId = uid(); setText("");
    setMsgs((p) => [...p, { id: `tmp-${clientId}`, mine: true, body, removed: false, createdAt: new Date().toISOString(), clientId, state: "sending" }]);
    deliver(clientId, body);
  }
  function retry(m: Msg) { setMsgs((p) => p.map((x) => x === m ? { ...x, state: "sending" } : x)); deliver(m.clientId!, m.body); }

  return (
    <>
      <div className="row" style={{ marginBottom: 8 }}><Link href="/messages" className="btn btn-quiet btn-sm">← All messages</Link><Avatar p={other} size={40} /><Link href={`/u/${other.handle}`} style={{ fontWeight: 800, fontSize: 18 }}>{other.name}</Link></div>
      <div className="thread" role="log" aria-live="polite" aria-label={`Conversation with ${other.name}`}>
        {older && <div style={{ textAlign: "center" }}><button className="btn btn-ghost btn-sm" onClick={loadOlder}>Load earlier messages</button></div>}
        {msgs.length === 0 && <p className="empty">Say hello. Messages are private between you two.</p>}
        {msgs.map((m, i) => {
          const newDay = i === 0 || day(m.createdAt) !== day(msgs[i - 1].createdAt);
          return (<div key={m.id} style={{ display: "grid" }}>
            {newDay && <small style={{ textAlign: "center", color: "var(--mute)", margin: "8px 0" }}>{day(m.createdAt)}</small>}
            <div className={`bubble${m.mine ? " mine" : ""}${m.state === "failed" ? " failed" : ""}${m.removed ? " removed" : ""}`}>
              {m.removed ? "Message removed by moderators" : m.body}
              <small>{m.state === "sending" ? "Sending…" : m.state === "failed" ? <><span role="alert">Not sent.</span> <button className="btn btn-quiet btn-sm" style={{ minHeight: 32 }} onClick={() => retry(m)}>Retry</button></> : time(m.createdAt)}{!m.mine && !m.removed && <> · <button className="btn btn-quiet btn-sm" style={{ minHeight: 32, padding: "0 8px" }} onClick={() => setReportId(m.id)}>Report</button></>}</small>
            </div></div>);
        })}
        <div ref={endRef} />
      </div>
      {canSend ? (
        <form className="composer-bar" onSubmit={send}>
          <div style={{ flex: 1 }}><label htmlFor="msg" className="sr-only">Message to {other.name}</label>
            <textarea id="msg" className="field" rows={1} maxLength={1000} placeholder="Write a message" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} /></div>
          <button className="btn btn-primary" disabled={!text.trim()}>Send</button>
        </form>) : <p className="notice">This member isn't accepting messages right now.</p>}
      {err && <p role="alert" className="err">{err}</p>}
      <ReportModal open={!!reportId} onClose={() => setReportId(null)} targetType="message" targetId={reportId ?? "x"} title="Report this message" />
    </>
  );
}
