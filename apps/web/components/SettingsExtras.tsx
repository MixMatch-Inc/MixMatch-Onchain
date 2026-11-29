"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { api, errMsg } from "@/lib/client";
import { Modal } from "./Modal";
import { useToast } from "./Toast";

const LABEL: Record<string, string> = { social: "New followers", bookings: "Booking inquiries and replies", gigs: "Gig applications and decisions", circles: "Activity in your Circles (at most one a day per Circle)", messages: "New messages", moderation: "Moderation decisions and appeals", mixdrop: "Your weekly Mix Drop" };

export function NotificationPrefs({ prefs }: { prefs: { category: string; enabled: boolean; email: boolean; locked: boolean }[] }) {
  const [rows, setRows] = useState(prefs); const toast = useToast();
  async function set(category: string, enabled: boolean, email: boolean) {
    const prev = rows; setRows((r) => r.map((x) => x.category === category ? { ...x, enabled, email: enabled && email } : x));
    const r = await api("PUT", `/v1/me/notification-preferences/${category}`, { enabled, email: enabled && email });
    if (!r.ok) { setRows(prev); toast(errMsg(r), "err"); }
  }
  return (
    <section id="notifications"><h2 className="section-title">Notifications</h2>
      <p style={{ color: "var(--dim)", maxWidth: "60ch" }}>Choose what appears in your notifications and what is also emailed to you. Email is only sent when this service has email notifications switched on.</p>
      <table className="prefs"><thead><tr><th scope="col">Category</th><th scope="col">In the app</th><th scope="col">By email</th></tr></thead><tbody>
        {rows.map((r) => (<tr key={r.category}><th scope="row">{LABEL[r.category] ?? r.category}{r.locked && <small style={{ display: "block", color: "var(--mute)", fontWeight: 400 }}>Always on: these concern your account.</small>}</th>
          <td><label className="check" style={{ margin: 0 }}><input type="checkbox" checked={r.enabled} disabled={r.locked} onChange={(e) => set(r.category, e.target.checked, r.email)} /><span className="sr-only">{LABEL[r.category]} in the app</span></label></td>
          <td><label className="check" style={{ margin: 0 }}><input type="checkbox" checked={r.email} disabled={r.locked || !r.enabled} onChange={(e) => set(r.category, r.enabled, e.target.checked)} /><span className="sr-only">{LABEL[r.category]} by email</span></label></td></tr>))}
      </tbody></table>
    </section>
  );
}

export function EmailChange({ email, recentAuth }: { email: string; recentAuth: boolean }) {
  const [step, setStep] = useState<"idle" | "code">("idle"); const [next, setNext] = useState(""); const [code, setCode] = useState(""); const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const toast = useToast(); const router = useRouter();
  async function request(e: React.FormEvent) { e.preventDefault(); setBusy(true); setErr(""); const r = await api("POST", "/v1/me/email/request", { newEmail: next.trim() }); setBusy(false); if (r.ok) setStep("code"); else setErr(errMsg(r)); }
  async function confirm(e: React.FormEvent) { e.preventDefault(); setBusy(true); setErr(""); const r = await api("POST", "/v1/me/email/confirm", { code: code.trim() }); setBusy(false); if (r.ok) { toast("Email updated"); setStep("idle"); setNext(""); setCode(""); router.refresh(); } else setErr(errMsg(r)); }
  return (
    <section id="email"><h2 className="section-title">Email address</h2>
      <p style={{ color: "var(--dim)" }}>Signed in as <b>{email}</b>. To change it, confirm the new address with a code we email there. Your email changes only after you confirm.</p>
      {!recentAuth && <p className="notice" role="note">For safety you need to have signed in within the last 15 minutes. Sign out and back in, then try again.</p>}
      {step === "idle" ? (
        <form onSubmit={request} className="formgrid" style={{ maxWidth: 460 }}>
          <label htmlFor="newemail">New email address</label><input id="newemail" className="field" type="email" required autoComplete="email" value={next} onChange={(e) => setNext(e.target.value)} />
          {err && <p role="alert" className="err">{err}</p>}
          <div><button className="btn btn-ghost" disabled={busy || !next}>{busy ? "Sending…" : "Send confirmation code"}</button></div>
        </form>
      ) : (
        <form onSubmit={confirm} className="formgrid" style={{ maxWidth: 460 }}>
          <p className="help" style={{ marginTop: 0 }}>If that address can be used, a 6-digit code is on its way. It expires in 15 minutes.</p>
          <label htmlFor="ecode">6-digit code</label><input id="ecode" className="field code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} />
          {err && <p role="alert" className="err">{err}</p>}
          <div className="row"><button className="btn btn-primary" disabled={busy || code.length !== 6}>{busy ? "Checking…" : "Confirm new email"}</button><button type="button" className="btn btn-quiet" onClick={() => { setStep("idle"); setErr(""); }}>Start over</button></div>
        </form>)}
    </section>
  );
}

const ACTION: Record<string, string> = { suspend_user: "Profile suspended", close_gig: "Gig closed", remove_post: "Post removed", remove_message: "Message removed" };
export function Decisions({ decisions }: { decisions: any[] }) {
  const [target, setTarget] = useState<any>(null); const [text, setText] = useState(""); const [busy, setBusy] = useState(false); const [err, setErr] = useState(""); const toast = useToast(); const router = useRouter();
  async function submit(e: React.FormEvent) { e.preventDefault(); setBusy(true); setErr(""); const r = await api("POST", `/v1/decisions/${target.id}/appeal`, { statement: text }); setBusy(false); if (r.ok) { setTarget(null); setText(""); toast("Appeal submitted"); router.refresh(); } else setErr(errMsg(r)); }
  return (
    <section id="appeals"><h2 className="section-title">Moderation decisions</h2>
      {decisions.length === 0 ? <p className="empty" style={{ padding: "8px 0" }}>No moderation actions have been taken on your account or content.</p> : decisions.map((d) => (
        <div className="card" key={d.id} style={{ marginBottom: 12 }}>
          <div className="row between wrapx"><b>{ACTION[d.action] ?? d.action}</b><span className={`status-chip ${d.status === "in_effect" ? "pending" : d.status === "overturned" ? "accepted" : "declined"}`}>{d.status === "in_effect" ? "In effect" : d.status === "overturned" ? "Overturned" : "Upheld"}</span></div>
          <p style={{ color: "var(--dim)", margin: "8px 0" }}>Reason: {d.reason}</p>
          {d.appeal ? <p><b>Appeal:</b> {d.appeal.status === "open" ? "under review" : d.appeal.status}{d.appeal.note && <> — {d.appeal.note}</>}</p> : d.canAppeal ? <button className="btn btn-ghost btn-sm" onClick={() => { setTarget(d); setErr(""); }}>Appeal this decision</button> : <small style={{ color: "var(--mute)" }}>This decision can no longer be appealed.</small>}
        </div>))}
      <Modal open={!!target} onClose={() => setTarget(null)} title="Appeal this decision">
        <form onSubmit={submit}><p style={{ color: "var(--dim)", margin: "10px 0" }}>Tell moderators why this decision should change. A different staff member reviews it.</p>
          <label htmlFor="appeal">Your explanation</label><textarea id="appeal" className="field" required minLength={10} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} />
          {err && <p role="alert" className="err">{err}</p>}
          <div className="row" style={{ marginTop: 8 }}><button className="btn btn-primary" disabled={busy || text.trim().length < 10}>{busy ? "Sending…" : "Submit appeal"}</button><button type="button" className="btn btn-ghost" onClick={() => setTarget(null)}>Cancel</button></div></form>
      </Modal>
    </section>
  );
}
