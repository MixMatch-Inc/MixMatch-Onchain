"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { api, errMsg } from "@/lib/client";
import { Modal } from "./Modal";
import { useToast } from "./Toast";

export function MfaGate({ enrolled }: { enrolled: boolean }) {
  const [secret, setSecret] = useState<{ secret: string; uri: string } | null>(null); const [code, setCode] = useState(""); const [recovery, setRecovery] = useState<string[] | null>(null); const [codes, setCodes] = useState(""); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false); const [useRec, setUseRec] = useState(false);
  const router = useRouter();
  async function enroll() { setBusy(true); const r = await api("POST", "/v1/staff/mfa/enroll"); setBusy(false); if (r.ok) setSecret(r.data); else setErr(errMsg(r)); }
  async function verify(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr("");
    const r = useRec ? await api("POST", "/v1/staff/mfa/recover", { code: codes }) : await api("POST", "/v1/staff/mfa/verify", { code });
    setBusy(false);
    if (!r.ok) return setErr(errMsg(r));
    if (r.data.recoveryCodes) setRecovery(r.data.recoveryCodes); else router.refresh();
  }
  if (recovery) return (<div style={{ maxWidth: 560 }}><div className="phead"><span className="eyebrow">Two-step verification</span><h1>Save your recovery codes.</h1><p>Each works once if you lose your authenticator. They won't be shown again.</p></div>
    <pre className="card" style={{ fontSize: 18, lineHeight: 1.8 }}>{recovery.join("\n")}</pre><button className="btn btn-primary" onClick={() => router.refresh()}>I've saved them, continue</button></div>);
  return (
    <div style={{ maxWidth: 560 }}>
      <div className="phead"><span className="eyebrow">Staff</span><h1>Verify it's you.</h1><p>Moderation tools need a two-step verification code from your authenticator app.</p></div>
      {!enrolled && !secret && <><p className="notice">You haven't set up two-step verification yet.</p><div style={{ marginTop: 14 }}><button className="btn btn-primary" onClick={enroll} disabled={busy}>Set up authenticator</button></div></>}
      {secret && <div className="card" style={{ marginBottom: 16 }}><p>Add this account to an authenticator app (manual entry), then enter the 6-digit code below.</p><p style={{ marginTop: 10 }}>Secret key</p><code style={{ display: "block", fontSize: 18, letterSpacing: ".1em", overflowWrap: "anywhere" }}>{secret.secret}</code><details style={{ marginTop: 10 }}><summary>otpauth link</summary><code style={{ overflowWrap: "anywhere" }}>{secret.uri}</code></details></div>}
      {(enrolled || secret) && (
        <form onSubmit={verify} className="formgrid">
          {!useRec ? <><label htmlFor="mfa">6-digit code</label><input id="mfa" className="field code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} /></>
            : <><label htmlFor="rec">Recovery code</label><input id="rec" className="field" autoComplete="off" required value={codes} onChange={(e) => setCodes(e.target.value)} placeholder="xxxx-xxxx" /></>}
          {err && <p role="alert" className="err">{err}</p>}
          <div className="row"><button className="btn btn-primary" disabled={busy}>{busy ? "Checking…" : "Verify"}</button>{enrolled && <button type="button" className="btn btn-quiet" onClick={() => { setUseRec(!useRec); setErr(""); }}>{useRec ? "Use authenticator code" : "Use a recovery code"}</button>}</div>
        </form>)}
      {err && !secret && !enrolled && <p role="alert" className="err">{err}</p>}
    </div>
  );
}

const ACTIONS: Record<string, string[]> = { user: ["dismiss", "suspend_user", "reinstate_user"], gig: ["dismiss", "close_gig", "suspend_user"], booking: ["dismiss", "suspend_user"], post: ["dismiss", "remove_post", "suspend_user"], message: ["dismiss", "remove_message", "suspend_user"] };
const ALABEL: Record<string, string> = { dismiss: "Dismiss", suspend_user: "Suspend member", reinstate_user: "Reinstate member", close_gig: "Close gig", remove_post: "Remove post", remove_message: "Remove message" };

export function AdminConsole({ initialReports, initialAppeals, ops }: { initialReports: any[]; initialAppeals: any[]; ops: any }) {
  const [tab, setTab] = useState<"reports" | "appeals" | "ops">("reports"); const [reports, setReports] = useState(initialReports); const [appeals, setAppeals] = useState(initialAppeals);
  const [f, setF] = useState({ status: "open", type: "", reason: "", priority: "" }); const [dlg, setDlg] = useState<{ kind: "report" | "appeal"; item: any; action: string } | null>(null); const [reason, setReason] = useState(""); const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const toast = useToast();
  async function load(next = f) { const q = new URLSearchParams(Object.entries(next).filter(([, v]) => v) as [string, string][]); const r = await api("GET", `/v1/admin/reports?${q}`); if (r.ok) setReports(r.data); else toast(errMsg(r), "err"); }
  async function reloadAppeals() { const r = await api("GET", "/v1/admin/appeals?status=open"); if (r.ok) setAppeals(r.data); }
  async function submit(e: React.FormEvent) {
    e.preventDefault(); if (!dlg) return; setBusy(true); setErr("");
    const r = dlg.kind === "report" ? await api("POST", `/v1/admin/reports/${dlg.item.id}/resolve`, { action: dlg.action, reason }) : await api("POST", `/v1/admin/appeals/${dlg.item.id}/resolve`, { outcome: dlg.action, note: reason });
    setBusy(false);
    if (!r.ok) return setErr(errMsg(r));
    setDlg(null); setReason(""); toast("Recorded"); if (dlg.kind === "report") load(); else reloadAppeals();
  }
  const set = (k: string, v: string) => { const n = { ...f, [k]: v }; setF(n); load(n); };
  const label = (r: any) => r.target_type === "user" ? `@${r.target?.handle ?? "deleted"} (${r.target?.status ?? "?"})` : r.target_type === "gig" ? `Gig “${r.target?.title}” by @${r.target?.by}` : r.target_type === "booking" ? `Booking ${r.target?.requester} → ${r.target?.recipient}` : r.target_type === "post" ? `Post “${r.target?.title}” by @${r.target?.by}${r.target?.deleted ? " (removed)" : ""}` : `Message from @${r.target?.sender}${r.target?.removed ? " (removed)" : ""}`;
  return (
    <>
      <div className="phead"><span className="eyebrow">Moderation</span><h1>Staff console.</h1><p>Every action needs a written reason, is recorded, and notifies the member. Message content is shown only for reported messages.</p></div>
      <div className="tabs" role="tablist" aria-label="Moderation"><button role="tab" aria-selected={tab === "reports"} onClick={() => setTab("reports")}>Reports<span className="n">{reports.length}</span></button><button role="tab" aria-selected={tab === "appeals"} onClick={() => setTab("appeals")}>Appeals<span className="n">{appeals.length}</span></button><button role="tab" aria-selected={tab === "ops"} onClick={() => setTab("ops")}>Operations</button></div>
      {tab === "reports" && <>
        <div className="row wrapx" style={{ margin: "16px 0" }}>
          {([["status", ["open", "actioned", "dismissed"]], ["type", ["", "user", "post", "message", "gig", "booking"]], ["reason", ["", "spam", "scam", "harassment", "impersonation", "inappropriate", "other"]], ["priority", ["", "high", "normal"]]] as [string, string[]][]).map(([k, opts]) => (
            <label key={k} style={{ margin: 0 }}><span className="help" style={{ display: "block", margin: 0 }}>{k}</span><select className="field" style={{ margin: 0, minHeight: 44 }} value={(f as any)[k]} onChange={(e) => set(k, e.target.value)}>{opts.map((o) => <option key={o} value={o}>{o || "any"}</option>)}</select></label>))}
        </div>
        <div className="stack">
          {reports.length === 0 && <div className="empty"><b>Nothing here.</b></div>}
          {reports.map((r) => (
            <article className="card" key={r.id}>
              <div className="row between wrapx"><span className="eyebrow">{r.target_type} · {r.reason} · {r.open_reports > 1 ? `${r.open_reports} open reports` : "1 report"}</span><span className={`status-chip ${r.priority === "high" ? "pending" : ""}`}>{r.priority} priority</span></div>
              <h3 style={{ font: "800 20px var(--display)", margin: "8px 0" }}>{label(r)}</h3>
              {r.snapshot && <blockquote style={{ margin: "6px 0", color: "var(--dim)", borderLeft: "3px solid var(--line)", paddingLeft: 12, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{r.snapshot}</blockquote>}
              {r.details && <p style={{ color: "var(--dim)" }}>Reporter says: “{r.details}”</p>}
              {r.status !== "open" ? <small style={{ color: "var(--mute)" }}>{r.status}: {r.resolution}</small> :
                <div className="row wrapx" style={{ marginTop: 10 }}>{(ACTIONS[r.target_type] ?? ["dismiss"]).map((a) => <button key={a} className={`btn btn-sm ${a === "dismiss" ? "btn-ghost" : a === "reinstate_user" ? "btn-quiet" : "btn-danger"}`} onClick={() => { setDlg({ kind: "report", item: r, action: a }); setReason(""); setErr(""); }}>{ALABEL[a]}</button>)}</div>}
            </article>))}
        </div>
      </>}
      {tab === "appeals" && <div className="stack" style={{ marginTop: 16 }}>
        {appeals.length === 0 && <div className="empty"><b>No open appeals.</b></div>}
        {appeals.map((a) => (<article className="card" key={a.id}>
          <span className="eyebrow">{ALABEL[a.action] ?? a.action} · @{a.subject}</span>
          <p style={{ margin: "8px 0", color: "var(--dim)" }}>Original reason: {a.decision_reason}</p><blockquote style={{ margin: "6px 0", borderLeft: "3px solid var(--line)", paddingLeft: 12, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{a.statement}</blockquote>
          <div className="row wrapx" style={{ marginTop: 10 }}><button className="btn btn-primary btn-sm" onClick={() => { setDlg({ kind: "appeal", item: a, action: "overturn" }); setReason(""); setErr(""); }}>Overturn</button><button className="btn btn-ghost btn-sm" onClick={() => { setDlg({ kind: "appeal", item: a, action: "uphold" }); setReason(""); setErr(""); }}>Uphold</button></div>
        </article>))}
      </div>}
      {tab === "ops" && <div className="stack" style={{ marginTop: 16, maxWidth: 560 }}><div className="card"><h3>Email</h3><p className="num">Pending {ops.email.pending} · Gave up {ops.email.gave_up} · Sent {ops.email.sent}</p></div><div className="card"><h3>Background tasks</h3><p className="num">Pending {ops.tasks.pending} · Gave up {ops.tasks.gave_up}</p></div><div className="card"><h3>Mix Drop</h3><p className="num">Undelivered editions {ops.mixdrop.undelivered}</p></div></div>}
      <Modal open={!!dlg} onClose={() => setDlg(null)} title={dlg ? `${dlg.kind === "report" ? ALABEL[dlg.action] : dlg.action === "overturn" ? "Overturn appeal" : "Uphold decision"}` : ""}>
        <form onSubmit={submit}><label htmlFor="why">Reason (recorded, and shown to the member)</label><textarea id="why" className="field" required minLength={5} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
          {err && <p role="alert" className="err">{err}</p>}<div className="row"><button className="btn btn-primary" disabled={busy || reason.trim().length < 5}>{busy ? "Saving…" : "Confirm"}</button><button type="button" className="btn btn-ghost" onClick={() => setDlg(null)}>Cancel</button></div></form>
      </Modal>
    </>
  );
}
