"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { City, Person } from "@mixmatch/contracts";
import { api, errMsg } from "@/lib/client";
import { Avatar } from "./ui";
import { Modal } from "./Modal";
import { useToast } from "./Toast";
import Link from "next/link";
import { Decisions, EmailChange, NotificationPrefs } from "./SettingsExtras";

const ROLES = ["fan", "dj", "producer", "vocalist", "songwriter", "engineer", "promoter"];
const ago = (d: string) => new Date(d).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" });

export function SettingsView({ email, profile, cities, sessions, blocks, prefs, decisions, recentAuth }: { email: string; profile: Person | null; cities: City[]; sessions: any[]; blocks: any[]; prefs: any[]; decisions: any[]; recentAuth: boolean }) {
  const router = useRouter(); const toast = useToast();
  const [name, setName] = useState(profile?.name ?? ""); const [city, setCity] = useState(profile?.city ?? "lagos");
  const [roles, setRoles] = useState<string[]>(profile?.roles ?? ["fan"]); const [bio, setBio] = useState(profile?.bio ?? "");
  const [available, setAvailable] = useState(profile?.available === true); const [discoverable, setDiscoverable] = useState(profile?.discoverable !== false); const [allowMessages, setAllowMessages] = useState(profile?.allowMessages !== false);
  const [from, setFrom] = useState(String(profile?.rate?.from ?? "")); const [to, setTo] = useState(String(profile?.rate?.to ?? "")); const [unit, setUnit] = useState(profile?.rate?.unit ?? "per booking");
  const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const [del, setDel] = useState(false); const [confirm, setConfirm] = useState("");
  const canBook = roles.some((r) => !["fan", "promoter"].includes(r));

  async function save(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr("");
    const rate = canBook && available && from && to ? { from: Number(from), to: Number(to), unit } : undefined;
    const r = await api("PATCH", "/v1/me/profile", { name: name.trim(), city, roles, bio: bio.trim(), available: canBook ? available : undefined, rate, discoverable, allowMessages });
    setBusy(false);
    if (r.ok) { toast("Profile saved"); router.refresh(); } else setErr(errMsg(r));
  }
  async function revoke(id: string) { const r = await api("DELETE", `/v1/auth/sessions/${id}`); if (r.ok) { toast("Device signed out"); router.refresh(); } else toast(errMsg(r), "err"); }
  async function others() { const r = await api("POST", "/v1/auth/sessions/revoke-others"); if (r.ok) { toast("Signed out of other devices"); router.refresh(); } else toast(errMsg(r), "err"); }
  async function unblock(h: string) { const r = await api("DELETE", `/v1/people/${h}/block`); if (r.ok) { toast(`Unblocked @${h}`); router.refresh(); } else toast(errMsg(r), "err"); }
  async function exportData() {
    const r = await api("GET", "/v1/me/export"); if (!r.ok) return toast(errMsg(r), "err");
    const url = URL.createObjectURL(new Blob([JSON.stringify(r.data, null, 2)], { type: "application/json" }));
    const a = document.createElement("a"); a.href = url; a.download = "mixmatch-data.json"; a.click(); URL.revokeObjectURL(url);
  }
  async function remove() {
    setBusy(true); setErr("");
    const r = await api("DELETE", "/v1/me", { confirm: profile?.handle ?? email });
    setBusy(false);
    if (r.ok) { toast("Your account was deleted"); router.push("/"); router.refresh(); } else setErr(errMsg(r));
  }

  return (
    <>
      <div className="phead"><span className="eyebrow">Settings</span><h1>Your account, your rules.</h1><p>Signed in as <b>{email}</b>. Your email is never shown on your profile.</p></div>

      {profile ? <form onSubmit={save} className="stack" style={{ maxWidth: 640 }}>
        <h2 className="section-title">Profile</h2>
        <div className="formgrid">
          <label htmlFor="sname">Display name</label><input id="sname" className="field" required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
          <label htmlFor="shandle">Handle</label><input id="shandle" className="field" value={`@${profile.handle}`} disabled aria-describedby="hh" /><p id="hh" className="help">Handles can't be changed.</p>
          <label htmlFor="scity">City</label><select id="scity" className="field" value={city} onChange={(e) => setCity(e.target.value)}>{cities.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}</select>
          <fieldset className="fieldset"><legend>Roles (up to 3)</legend><div className="chips">{ROLES.map((r) => <button type="button" key={r} className="toggle" aria-pressed={roles.includes(r)} onClick={() => setRoles(roles.includes(r) ? roles.filter((x) => x !== r) : roles.length < 3 ? [...roles, r] : roles)}>{r}</button>)}</div></fieldset>
          <label htmlFor="sbio">Bio</label><textarea id="sbio" className="field" maxLength={280} value={bio} onChange={(e) => setBio(e.target.value)} /><p className="help">{bio.length}/280</p>
        </div>
        {canBook && <fieldset className="fieldset"><legend>Bookings</legend>
          <label className="check"><input type="checkbox" checked={available} onChange={(e) => setAvailable(e.target.checked)} /><span>I'm taking booking requests</span></label>
          {available && <div className="two" style={{ marginTop: 8 }}><div><label htmlFor="rf">Rate from (₦)</label><input id="rf" className="field" type="number" min={0} step={1} value={from} onChange={(e) => setFrom(e.target.value)} /></div><div><label htmlFor="rt">Rate to (₦)</label><input id="rt" className="field" type="number" min={0} step={1} value={to} onChange={(e) => setTo(e.target.value)} /></div><div><label htmlFor="ru">Unit</label><input id="ru" className="field" maxLength={40} value={unit} onChange={(e) => setUnit(e.target.value)} /></div></div>}
        </fieldset>}
        <h2 className="section-title">Privacy</h2>
        <label className="check"><input type="checkbox" checked={discoverable} onChange={(e) => setDiscoverable(e.target.checked)} /><span><b>Show me in Discover and Circle member lists.</b><br /><small style={{ color: "var(--mute)" }}>If off, people can still open your profile if they have the link. Your email is never public.</small></span></label>
        <label className="check"><input type="checkbox" checked={allowMessages} onChange={(e) => setAllowMessages(e.target.checked)} /><span><b>Let members message me.</b><br /><small style={{ color: "var(--mute)" }}>Turning this off stops new messages. Blocking someone always stops theirs.</small></span></label>
        {err && <p role="alert" className="err">{err}</p>}
        <div><button className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : "Save changes"}</button> <Link className="btn btn-quiet" href="/onboarding">Edit Soundprint</Link></div>
      </form> : <div className="notice"><b>You haven't finished your profile.</b> <Link href="/onboarding" style={{ color: "var(--lagoon)", fontWeight: 700 }}>Build your Soundprint</Link> to create it.</div>}

      {profile && <NotificationPrefs prefs={prefs} />}
      <EmailChange email={email} recentAuth={recentAuth} />
      {profile && <Decisions decisions={decisions} />}

      {profile && <section><h2 className="section-title">Blocked people</h2>
        {blocks.length === 0 ? <p className="empty" style={{ padding: "8px 0" }}>You haven't blocked anyone.</p> : blocks.map((b) => <div className="list-row" key={b.handle}><div className="row"><Avatar p={b} size={40} /><div><b>{b.name}</b><br /><small style={{ color: "var(--mute)" }}>@{b.handle}</small></div></div><button className="btn btn-ghost btn-sm" onClick={() => unblock(b.handle)}>Unblock</button></div>)}</section>}

      <section><h2 className="section-title">Signed-in devices</h2>
        {sessions.map((s) => <div className="list-row" key={s.id}><div><b>{s.current ? "This device" : "Another device"}</b><br /><small style={{ color: "var(--mute)" }}>{(s.userAgent || "Unknown device").slice(0, 70)} · last active {ago(s.lastSeenAt)}</small></div>{!s.current && <button className="btn btn-ghost btn-sm" onClick={() => revoke(s.id)}>Sign out</button>}</div>)}
        {sessions.length > 1 && <button className="btn btn-ghost btn-sm" style={{ marginTop: 10 }} onClick={others}>Sign out of all other devices</button>}
        <p className="help">Lost access to your email? Account recovery is by email code only, so keep your email secure. If you think someone else signed in, sign out other devices here.</p></section>

      <section><h2 className="section-title">Your data</h2>
        <p style={{ color: "var(--dim)", maxWidth: "60ch" }}>Download everything MixMatch holds about you, or delete your account and all of it.</p>
        <div className="row wrapx" style={{ marginTop: 12 }}><button className="btn btn-ghost" onClick={exportData}>Download my data</button><button className="btn btn-danger" onClick={() => { setErr(""); setConfirm(""); setDel(true); }}>Delete my account</button></div></section>

      <Modal open={del} onClose={() => setDel(false)} title="Delete your account?">
        <p style={{ color: "var(--dim)", margin: "10px 0" }}>This permanently removes your profile, Soundprint, follows, Circle memberships, saved drops, booking requests, gig posts and applications. It can't be undone.</p>
        {!recentAuth && <p className="notice" role="alert">For safety you must have signed in within the last 15 minutes. <Link href="/auth?next=/settings" style={{ color: "var(--lagoon)", fontWeight: 700 }}>Sign in again</Link> (sign out first), then retry.</p>}
        <label htmlFor="dc">Type <b>{profile?.handle ?? email}</b> to confirm</label><input id="dc" className="field" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" />
        {err && <p role="alert" className="err">{err}</p>}
        <div className="row"><button className="btn btn-danger" disabled={busy || confirm !== (profile?.handle ?? email)} onClick={remove}>{busy ? "Deleting…" : "Delete permanently"}</button><button className="btn btn-ghost" onClick={() => setDel(false)}>Cancel</button></div>
      </Modal>
    </>
  );
}
