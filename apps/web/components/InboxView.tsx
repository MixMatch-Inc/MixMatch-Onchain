"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { naira } from "@mixmatch/contracts";
import { api, errMsg } from "@/lib/client";
import { Avatar } from "./ui";
import { useToast } from "./Toast";

const fmt = (d: string) => new Date(d + "T00:00:00").toLocaleDateString("en-NG", { weekday: "short", day: "numeric", month: "short", year: "numeric" });

export function InboxView({ received, sent }: { received: any[]; sent: any[] }) {
  const [tab, setTab] = useState<"received" | "sent">("received");
  const router = useRouter(); const toast = useToast(); const [note, setNote] = useState<Record<string, string>>({});
  const list = tab === "received" ? received : sent;
  const pending = received.filter((r) => r.status === "pending").length;
  const act = async (id: string, action: "accept" | "decline" | "cancel") => {
    const r = action === "cancel" ? await api("POST", `/v1/booking-requests/${id}/cancel`) : await api("POST", `/v1/booking-requests/${id}/respond`, { action, note: note[id]?.trim() || undefined });
    if (r.ok) { toast(action === "accept" ? "Request accepted" : action === "decline" ? "Request declined" : "Request cancelled"); router.refresh(); } else toast(errMsg(r), "err");
  };
  return (
    <>
      <div className="phead"><span className="eyebrow">Inbox</span><h1>Booking requests.</h1><p>Accept or decline requests you receive, and track the ones you've sent. Once accepted, agree terms directly: MixMatch doesn't handle payment.</p></div>
      <div className="tabs" role="tablist" aria-label="Booking inbox">
        <button role="tab" aria-selected={tab === "received"} onClick={() => setTab("received")}>Received<span className="n">{pending ? `${pending} new` : received.length}</span></button>
        <button role="tab" aria-selected={tab === "sent"} onClick={() => setTab("sent")}>Sent<span className="n">{sent.length}</span></button>
      </div>
      <div className="stack" style={{ marginTop: 18 }}>
        {list.length === 0 && <div className="empty"><b>{tab === "received" ? "No requests yet." : "You haven't sent any requests."}</b><p>{tab === "received" ? "When someone asks to book you, it lands here." : <>Find someone on <Link href="/discover" style={{ color: "var(--lagoon)", fontWeight: 700 }}>Discover</Link> and tap Request booking.</>}</p></div>}
        {list.map((r) => {
          const other = tab === "received" ? r.requester : r.recipient;
          return (
            <article className="card" key={r.id}>
              <div className="row between wrapx">
                <div className="row"><Avatar p={other} size={44} /><div><Link href={`/u/${other.handle}`} style={{ fontWeight: 800 }}>{other.name}</Link><br /><small style={{ color: "var(--mute)" }}>{tab === "received" ? "wants to book you" : "you asked"} · {fmt(r.date)}</small></div></div>
                <span className={`status-chip ${r.status}`}>{r.status}</span>
              </div>
              <p style={{ margin: "12px 0 6px" }}>“{r.message}”</p>
              <b className="num" style={{ color: "var(--gold)" }}>Budget {naira(r.budget)}</b>
              {r.responseNote && <p style={{ color: "var(--dim)", marginTop: 8 }}>Reply: {r.responseNote}</p>}
              {r.status === "pending" && tab === "received" && <div style={{ marginTop: 12 }}>
                <label htmlFor={`n${r.id}`} className="help">Optional note to {other.name}</label>
                <input id={`n${r.id}`} className="field" maxLength={300} value={note[r.id] ?? ""} onChange={(e) => setNote({ ...note, [r.id]: e.target.value })} />
                <div className="row"><button className="btn btn-primary btn-sm" onClick={() => act(r.id, "accept")}>Accept</button><button className="btn btn-ghost btn-sm" onClick={() => act(r.id, "decline")}>Decline</button></div></div>}
              {r.status === "pending" && tab === "sent" && <div style={{ marginTop: 12 }}><button className="btn btn-ghost btn-sm" onClick={() => act(r.id, "cancel")}>Cancel request</button></div>}
            </article>);
        })}
      </div>
    </>
  );
}
