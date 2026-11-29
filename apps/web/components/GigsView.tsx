"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { naira, POSTER_TRANSITIONS, WITHDRAWABLE, type City, type Opportunity, type Role } from "@mixmatch/contracts";
import { api, errMsg } from "@/lib/client";
import { Avatar, Chip, DemoTag, cityName } from "./ui";
import { Modal } from "./Modal";
import { useGate } from "./Interactive";
import { useToast } from "./Toast";

const KINDS = ["DJ set", "Feature", "Session", "Performance"];
const ROLE_OPTS: Role[] = ["dj", "producer", "vocalist", "songwriter", "engineer"];
const tomorrow = () => new Date(Date.now() + 86400_000).toLocaleDateString("en-CA", { timeZone: "Africa/Lagos" });
const Status = ({ s }: { s: string }) => <span className={`status-chip ${s}`}>{s}</span>;

export function GigsView({ gigs, cities, applications, viewer }: { gigs: Opportunity[]; cities: City[]; applications: any[]; viewer: { handle: string; roles: string[] } | null }) {
  const [tab, setTab] = useState<"open" | "applied" | "mine">("open");
  const [apply, setApply] = useState<Opportunity | null>(null);
  const [post, setPost] = useState(false);
  const router = useRouter(); const gate = useGate(!!viewer); const toast = useToast();
  const open = gigs.filter((g) => !g.mine && g.status === "open");
  const mine = gigs.filter((g) => g.mine);
  const refresh = () => router.refresh();
  const withdraw = async (id: string) => { const r = await api("POST", `/v1/applications/${id}/withdraw`); if (r.ok) { toast("Application withdrawn"); refresh(); } else toast(errMsg(r), "err"); };

  return (
    <>
      <div className="phead"><span className="eyebrow">Opportunities</span><h1>Gigs with the details up front.</h1><p>Fee range, date and city are always shown. Apply with a short note; the poster shortlists and decides. MixMatch doesn't handle payment, so agree terms directly.</p></div>
      <div className="row between wrapx" style={{ marginBottom: 16 }}>
        <div className="tabs wide" role="tablist" aria-label="Gigs">
          <button role="tab" aria-selected={tab === "open"} onClick={() => setTab("open")}>Open<span className="n">{open.length}</span></button>
          {viewer && <button role="tab" aria-selected={tab === "applied"} onClick={() => setTab("applied")}>Applied<span className="n">{applications.length}</span></button>}
          {viewer && <button role="tab" aria-selected={tab === "mine"} onClick={() => setTab("mine")}>My gigs<span className="n">{mine.length}</span></button>}
        </div>
        <button className="btn btn-primary btn-sm" onClick={() => gate() && setPost(true)}>Post a gig</button>
      </div>

      {tab === "open" && <div className="opps">
        {open.length === 0 && <div className="empty"><b>No open gigs right now.</b><p>Be the first: post a gig and let people apply.</p></div>}
        {open.map((o) => {
          const fits = !viewer || o.wants.some((w) => viewer.roles.includes(w));
          return (
            <article className="opp" key={o.id}>
              <div className="l"><span className="eyebrow" style={{ color: "var(--gold)" }}>{o.kind} · {cityName(o.city)} · {o.date}</span> <DemoTag show={o.demo} /><h3>{o.title}</h3>{o.blurb && <p style={{ color: "var(--dim)" }}>{o.blurb}</p>}
                <div className="chips">{o.wants.map((w) => <Chip key={w}>Wants: {w}</Chip>)}<Chip>{o.applicants} applied</Chip></div></div>
              <div className="r"><div><span className="eyebrow">Fee</span><div className="fee num">{naira(o.feeMin)} – {naira(o.feeMax)}</div></div>
                <Link href={`/u/${o.by}`} className="mini" style={{ border: 0, padding: 0 }}><div className="grow"><small>Posted by</small><b>@{o.by}</b></div></Link>
                {o.myApplication ? <div className="row"><Status s={o.myApplication.status} /></div>
                  : fits ? <button className="btn btn-primary btn-sm" onClick={() => gate() && setApply(o)}>Apply</button>
                  : <small style={{ color: "var(--mute)" }}>Looking for {o.wants.join(", ")}. Add that role in Settings to apply.</small>}
              </div>
            </article>);
        })}
      </div>}

      {tab === "applied" && <div className="stack">
        {applications.length === 0 && <div className="empty"><b>You haven't applied yet.</b><p>Browse open gigs and send a short note.</p></div>}
        {applications.map((a) => (
          <div className="card" key={a.id}>
            <div className="row between wrapx"><div><span className="eyebrow">{a.gig.kind} · {cityName(a.gig.city)} · {a.gig.date}</span><h3 style={{ font: "800 22px var(--display)", margin: "6px 0" }}>{a.gig.title}</h3><small style={{ color: "var(--mute)" }}>Posted by <Link href={`/u/${a.gig.by}`} style={{ textDecoration: "underline" }}>@{a.gig.by}</Link> · gig is {a.gig.status}</small></div><Status s={a.status} /></div>
            <p style={{ color: "var(--dim)", marginTop: 10 }}>“{a.note}”{a.ask != null && <> · Your ask: <b className="num">{naira(a.ask)}</b></>}</p>
            {WITHDRAWABLE.includes(a.status) && <div style={{ marginTop: 10 }}><button className="btn btn-ghost btn-sm" onClick={() => withdraw(a.id)}>Withdraw application</button></div>}
          </div>))}
      </div>}

      {tab === "mine" && <div className="stack">
        {mine.length === 0 && <div className="empty"><b>You haven't posted a gig.</b><p>Post one and review applicants here.</p></div>}
        {mine.map((g) => <MyGig key={g.id} g={g} onChange={refresh} />)}
      </div>}

      <ApplyDialog gig={apply} onClose={() => setApply(null)} onDone={() => { setApply(null); toast("Application sent"); refresh(); }} />
      <PostDialog open={post} cities={cities} defaultCity={cities[0]?.slug ?? "lagos"} onClose={() => setPost(false)} onDone={() => { setPost(false); toast("Gig posted"); setTab("mine"); refresh(); }} />
    </>
  );
}

function ApplyDialog({ gig, onClose, onDone }: { gig: Opportunity | null; onClose: () => void; onDone: () => void }) {
  const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); if (!gig) return; setBusy(true); setErr("");
    const f = new FormData(e.currentTarget); const ask = String(f.get("ask") ?? "");
    const r = await api("POST", `/v1/opportunities/${gig.id}/applications`, { note: String(f.get("note")), ...(ask ? { ask: Number(ask) } : {}) });
    setBusy(false); if (r.ok) onDone(); else setErr(errMsg(r));
  }
  return (
    <Modal open={!!gig} onClose={onClose} title={gig ? `Apply: ${gig.title}` : "Apply"}>
      <form onSubmit={submit}>
        <label htmlFor="note">Why you?</label><textarea id="note" name="note" className="field" required maxLength={600} placeholder="Recent sets, relevant work, availability" />
        <label htmlFor="ask">Your fee (₦, optional)</label><input id="ask" name="ask" type="number" min={0} max={100000000} step={1} inputMode="numeric" className="field" />
        {err && <p role="alert" className="err">{err}</p>}
        <div className="row" style={{ marginTop: 8 }}><button className="btn btn-primary" disabled={busy}>{busy ? "Sending…" : "Send application"}</button><button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button></div>
      </form>
    </Modal>
  );
}

function PostDialog({ open, cities, defaultCity, onClose, onDone }: { open: boolean; cities: City[]; defaultCity: string; onClose: () => void; onDone: () => void }) {
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(""); const [wants, setWants] = useState<Role[]>(["dj"]);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setErr("");
    const f = new FormData(e.currentTarget);
    const r = await api("POST", "/v1/opportunities", { kind: f.get("kind"), title: String(f.get("title")), city: f.get("city"), eventDate: f.get("eventDate"), feeMin: Number(f.get("feeMin")), feeMax: Number(f.get("feeMax")), wants, blurb: String(f.get("blurb")) });
    setBusy(false); if (r.ok) onDone(); else setErr(errMsg(r));
  }
  return (
    <Modal open={open} onClose={onClose} title="Post a gig">
      <form onSubmit={submit}>
        <div className="two"><div><label htmlFor="kind">Type</label><select id="kind" name="kind" className="field">{KINDS.map((k) => <option key={k}>{k}</option>)}</select></div><div><label htmlFor="gcity">City</label><select id="gcity" name="city" className="field" defaultValue={defaultCity}>{cities.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}</select></div></div>
        <label htmlFor="gtitle">Title</label><input id="gtitle" name="title" className="field" required minLength={3} maxLength={100} />
        <label htmlFor="eventDate">Date</label><input id="eventDate" name="eventDate" type="date" min={tomorrow()} className="field" required />
        <div className="two"><div><label htmlFor="feeMin">Fee from (₦)</label><input id="feeMin" name="feeMin" type="number" min={0} step={1} className="field" required /></div><div><label htmlFor="feeMax">Fee to (₦)</label><input id="feeMax" name="feeMax" type="number" min={0} step={1} className="field" required /></div></div>
        <fieldset className="fieldset"><legend>Who are you looking for?</legend><div className="chips">{ROLE_OPTS.map((r) => <button type="button" key={r} className="toggle" aria-pressed={wants.includes(r)} onClick={() => setWants(wants.includes(r) ? wants.filter((x) => x !== r) : wants.length < 4 ? [...wants, r] : wants)}>{r}</button>)}</div></fieldset>
        <label htmlFor="gblurb">Details</label><textarea id="gblurb" name="blurb" className="field" maxLength={600} />
        {err && <p role="alert" className="err">{err}</p>}
        <div className="row" style={{ marginTop: 8 }}><button className="btn btn-primary" disabled={busy || wants.length === 0}>{busy ? "Posting…" : "Post gig"}</button><button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button></div>
      </form>
    </Modal>
  );
}

function MyGig({ g, onChange }: { g: Opportunity; onChange: () => void }) {
  const [open, setOpen] = useState(false); const [apps, setApps] = useState<any[] | null>(null); const toast = useToast();
  const load = useCallback(async () => { const r = await api("GET", `/v1/opportunities/${g.id}/applications`); if (r.ok) setApps(r.data); else toast(errMsg(r), "err"); }, [g.id, toast]);
  useEffect(() => { if (open) load(); }, [open, load]);
  const move = async (id: string, status: string) => { const r = await api("POST", `/v1/applications/${id}/status`, { status }); if (r.ok) { toast(`Marked ${status}`); load(); onChange(); } else toast(errMsg(r), "err"); };
  const setGig = async (status: string) => { const r = await api("POST", `/v1/opportunities/${g.id}/status`, { status }); if (r.ok) { toast(`Gig ${status}`); onChange(); } else toast(errMsg(r), "err"); };
  return (
    <div className="card">
      <div className="row between wrapx"><div><span className="eyebrow">{g.kind} · {cityName(g.city)} · {g.date}</span><h3 style={{ font: "800 22px var(--display)", margin: "6px 0" }}>{g.title}</h3><span className="num" style={{ color: "var(--gold)", fontWeight: 800 }}>{naira(g.feeMin)} – {naira(g.feeMax)}</span></div><Status s={g.status ?? "open"} /></div>
      <div className="row wrapx" style={{ marginTop: 12 }}>
        <button className="btn btn-ghost btn-sm" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Hide applicants" : `Applicants (${g.applicants})`}</button>
        {g.status === "open" ? <><button className="btn btn-quiet btn-sm" onClick={() => setGig("filled")}>Mark filled</button><button className="btn btn-quiet btn-sm" onClick={() => setGig("closed")}>Close</button></> : <button className="btn btn-quiet btn-sm" onClick={() => setGig("open")}>Reopen</button>}
      </div>
      {open && <div style={{ marginTop: 12 }}>
        {apps === null ? <div className="skeleton" /> : apps.length === 0 ? <p className="empty" style={{ padding: "12px 0" }}>No applications yet.</p> : apps.map((a) => (
          <div className="list-row" key={a.id}>
            <div><div className="row wrapx"><Avatar p={a.applicant} size={36} /><Link href={`/u/${a.applicant.handle}`} style={{ fontWeight: 700 }}>{a.applicant.name}</Link><Status s={a.status} /></div>
              <p style={{ color: "var(--dim)", margin: "8px 0 0" }}>“{a.note}”{a.ask != null && <> · asks <b className="num">{naira(a.ask)}</b></>}</p></div>
            <div className="row wrapx">{(POSTER_TRANSITIONS[a.status] ?? []).map((s) => <button key={s} className={`btn btn-sm ${s === "declined" ? "btn-ghost" : "btn-primary"}`} onClick={() => move(a.id, s)}>{s === "shortlisted" ? "Shortlist" : s === "accepted" ? "Accept" : "Decline"}</button>)}</div>
          </div>))}
      </div>}
    </div>
  );
}
