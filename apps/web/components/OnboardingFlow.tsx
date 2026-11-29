"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { compat, type Artist, type City, type Mood, type Person } from "@mixmatch/contracts";
import { Wordmark, CompatRing, Avatar, cityName, DemoTag } from "./ui";
import { SoundprintViz } from "./SoundprintViz";
import { clearDraft, draftToPerson, readDraft, saveDraft } from "@/lib/me";
import { api, errMsg } from "@/lib/client";

const MOODS: { id: Mood; label: string }[] = [
  { id: "late-night", label: "Late night drive" }, { id: "pre-game", label: "Pre-game" }, { id: "owambe", label: "Owambe" }, { id: "heartbreak", label: "Heartbreak" },
  { id: "worship", label: "Worship" }, { id: "gym", label: "Gym" }, { id: "road-trip", label: "Road trip" }, { id: "focus", label: "Deep focus" },
];
const INTENTS = [
  { id: "discover", t: "Discover music", d: "New sounds from people I trust" }, { id: "scene", t: "Find my scene", d: "Circles in my city" },
  { id: "collab", t: "Make music with people", d: "Producers, vocalists, writers" }, { id: "gigs", t: "Get booked / book talent", d: "DJs, sets, features" },
];
const ROLES = [{ id: "fan", l: "Fan" }, { id: "dj", l: "DJ" }, { id: "producer", l: "Producer" }, { id: "vocalist", l: "Vocalist" }, { id: "songwriter", l: "Songwriter" }, { id: "engineer", l: "Engineer" }, { id: "promoter", l: "Promoter" }];
const HANDLE_RE = /^[a-z0-9._]{3,30}$/;

export function OnboardingFlow({ artists, cities, signedIn, existing, people, next }: { artists: Artist[]; cities: City[]; signedIn: boolean; existing: Person | null; people: Person[]; next: string }) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [city, setCity] = useState(existing?.city ?? "");
  const [picked, setPicked] = useState<string[]>(existing?.artists ?? []);
  const [moods, setMoods] = useState<Mood[]>((existing?.moods as Mood[]) ?? []);
  const [intent, setIntent] = useState<string[]>(existing?.intent ?? []);
  const [name, setName] = useState(existing?.name ?? "");
  const [handle, setHandle] = useState("");
  const [roles, setRoles] = useState<string[]>(existing?.roles ?? ["fan"]);
  const [anthemTitle, setAnthemTitle] = useState(existing?.anthem.title ?? "");
  const [anthemArtist, setAnthemArtist] = useState(existing?.anthem.artist ?? ""); const [anthemUrl, setAnthemUrl] = useState(existing?.anthemUrl ?? "");
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [saved, setSaved] = useState(false);

  // Restore a signed-out draft once the visitor has signed in.
  useEffect(() => {
    if (existing) return;
    const d = readDraft(); if (!d) return;
    setCity(d.city); setPicked(d.artists); setMoods(d.moods); setIntent(d.intent);
    if (signedIn && d.artists.length >= 5 && d.city) setStep(4);
  }, [existing, signedIn]);

  const toggle = <T,>(list: T[], v: T, set: (x: T[]) => void) => set(list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const shown = artists.filter((a) => a.name.toLowerCase().includes(q.toLowerCase()));
  const you = useMemo(() => draftToPerson({ city: city || "lagos", artists: picked, moods, intent }, artists), [city, picked, moods, intent, artists]);
  const best = useMemo(() => people.filter((p) => p.handle !== existing?.handle).map((p) => ({ p, c: compat(you, p, artists) })).sort((a, b) => b.c.score - a.c.score)[0], [you, people, artists, existing]);
  const needsIdentity = signedIn && !existing;
  const handleOk = HANDLE_RE.test(handle);
  const valid = [!!city, picked.length >= 5, moods.length >= 1, intent.length >= 1, !needsIdentity || (name.trim().length > 0 && handleOk && roles.length > 0)][step];
  const lastInputStep = signedIn ? (needsIdentity ? 4 : 3) : 3;

  async function persist() {
    setBusy(true); setErr("");
    if (needsIdentity) {
      const p = await api("POST", "/v1/me/profile", { handle, name: name.trim(), city, roles, bio: "", available: roles.some((r) => r !== "fan" && r !== "promoter") ? true : undefined });
      if (!p.ok) { setBusy(false); setErr(p.data?.message === "handle_taken" ? "That handle is taken. Try another." : errMsg(p)); return; }
    } else if (existing && city !== existing.city) {
      await api("PATCH", "/v1/me/profile", { name: existing.name, city, roles: existing.roles, bio: existing.bio, available: existing.available, rate: existing.rate, discoverable: existing.discoverable });
    }
    const s = await api("PUT", "/v1/me/soundprint", { artists: picked, moods, intent, anthemTitle: anthemTitle.trim(), anthemArtist: anthemArtist.trim(), obsession: existing?.obsession ?? "", anthemUrl: anthemUrl.trim() || undefined });
    setBusy(false);
    if (!s.ok) { setErr(errMsg(s)); return; }
    clearDraft(); setSaved(true); setStep(5); router.refresh();
  }
  function advance() {
    if (step < lastInputStep) return setStep(step + 1);
    if (signedIn) return void persist();
    saveDraft({ city, artists: picked, moods, intent }); setStep(5);
  }
  const steps = ["City", "Artists", "Moods", "Goals", "You"];
  const total = signedIn ? (needsIdentity ? 5 : 4) : 4;

  return (
    <div className="ob">
      <header><Wordmark /><span className="eyebrow" aria-live="polite">{step < 5 ? `Step ${step + 1} of ${total} · ${steps[step]}` : "Your Soundprint"}</span></header>
      <div className="progress" role="progressbar" aria-label="Onboarding progress" aria-valuemin={0} aria-valuemax={total} aria-valuenow={Math.min(step, total)}><i style={{ width: `${(Math.min(step + (valid ? 1 : 0), total) / total) * 100}%` }} /></div>
      <main>
        {step === 0 && <>
          <span className="eyebrow">First, where's home?</span><h1>Which city runs your week?</h1><p className="sub">Circles, gigs and your Friday Mix Drop start local.</p>
          <div className="grid-opts cities">{cities.map((c) => <button key={c.slug} className="opt" aria-pressed={city === c.slug} onClick={() => setCity(c.slug)}><b>{c.name}</b><small>{c.blurb}</small></button>)}</div>
        </>}
        {step === 1 && <>
          <span className="eyebrow">The core of your print</span><h1>Pick at least five artists you actually play.</h1><p className="sub">Not who you think sounds good. We can tell.</p>
          <label htmlFor="q" className="eyebrow" style={{ margin: "0 0 8px" }}>Filter artists</label>
          <input id="q" className="field" placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="chips" role="group" aria-label="Artists">{shown.map((a) => <button key={a.id} className="toggle" aria-pressed={picked.includes(a.name)} onClick={() => picked.length < 12 || picked.includes(a.name) ? toggle(picked, a.name, setPicked) : undefined}>{a.name}</button>)}{!shown.length && <p className="empty">No artist matches "{q}". More are added every week.</p>}</div>
        </>}
        {step === 2 && <>
          <span className="eyebrow">When do you play it?</span><h1>What moods are you in?</h1><p className="sub">Choose as many as fit.</p>
          <div className="chips">{MOODS.map((m) => <button key={m.id} className="toggle" aria-pressed={moods.includes(m.id)} onClick={() => toggle(moods, m.id, setMoods)}>{m.label}</button>)}</div>
        </>}
        {step === 3 && <>
          <span className="eyebrow">Your goals</span><h1>What are you here for?</h1><p className="sub">This shapes Discover and your Mix Drop. Change it any time.</p>
          <div className="grid-opts">{INTENTS.map((i) => <button key={i.id} className="opt" aria-pressed={intent.includes(i.id)} onClick={() => toggle(intent, i.id, setIntent)}><b>{i.t}</b><small>{i.d}</small></button>)}</div>
        </>}
        {step === 4 && needsIdentity && <>
          <span className="eyebrow">Make it yours</span><h1>Who are you on MixMatch?</h1><p className="sub">Your name and handle appear on your public profile. Your email never does.</p>
          <div className="formgrid" style={{ maxWidth: 520 }}>
            <label htmlFor="name">Display name</label><input id="name" className="field" maxLength={60} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
            <label htmlFor="handle">Handle</label>
            <input id="handle" className="field" maxLength={30} autoCapitalize="none" autoCorrect="off" spellCheck={false} value={handle} onChange={(e) => setHandle(e.target.value.toLowerCase())} aria-invalid={handle.length > 0 && !handleOk} aria-describedby="handle-help" />
            <p id="handle-help" className="help" style={{ color: handle && !handleOk ? "var(--ember)" : undefined }}>3–30 characters: lowercase letters, numbers, dots and underscores. You can't change it later.</p>
            <fieldset className="fieldset"><legend>What do you do? (up to 3)</legend>
              <div className="chips">{ROLES.map((r) => <button key={r.id} type="button" className="toggle" aria-pressed={roles.includes(r.id)} onClick={() => roles.includes(r.id) ? setRoles(roles.filter((x) => x !== r.id)) : roles.length < 3 && setRoles([...roles, r.id])}>{r.l}</button>)}</div></fieldset>
            <div className="two" style={{ marginTop: 8 }}><div><label htmlFor="at">Anthem (optional)</label><input id="at" className="field" maxLength={80} value={anthemTitle} onChange={(e) => setAnthemTitle(e.target.value)} placeholder="Song title" /></div><div><label htmlFor="aa">Artist</label><input id="aa" className="field" maxLength={80} value={anthemArtist} onChange={(e) => setAnthemArtist(e.target.value)} /></div></div>
            <label htmlFor="au">Listening link for your anthem (optional)</label><input id="au" className="field" type="url" inputMode="url" maxLength={500} placeholder="https://open.spotify.com/…" value={anthemUrl} onChange={(e) => setAnthemUrl(e.target.value)} /><p className="help">Spotify, Apple Music, YouTube, SoundCloud, Audiomack, Boomplay, Bandcamp, TIDAL or Deezer.</p>
          </div>
        </>}
        {step === 5 && <div className="reveal">
          <SoundprintViz seed={you.seed} artists={picked} />
          <div>
            <span className="eyebrow">Your Soundprint · {cityName(city)}</span>
            <p className="sentence" style={{ marginTop: 14 }}>{sentence(you.scenes, picked, moods)}</p>
            {best && <div className="mini" style={{ marginTop: 22, borderTop: "1px solid var(--line)" }}><Avatar p={best.p} size={52} /><div className="grow"><small>Your closest match right now <DemoTag show={best.p.demo} /></small><b style={{ fontSize: 18 }}>{best.p.name}</b><small>{best.c.reasons.join(" · ")}</small></div><CompatRing score={best.c.score} /></div>}
            {saved ? (
              <div style={{ display: "flex", gap: 12, marginTop: 24, flexWrap: "wrap" }}><Link className="btn btn-primary" href={next}>See who's like you</Link><Link className="btn btn-ghost" href="/soundprint">View my Soundprint</Link></div>
            ) : (
              <div className="notice" style={{ marginTop: 22 }}><b>This is a draft on this device.</b> Create a free account to save it, follow people and join Circles.
                <div style={{ marginTop: 12 }}><Link className="btn btn-primary" href="/auth?next=/onboarding">Save my Soundprint</Link></div></div>
            )}
          </div>
        </div>}
      </main>
      {step < 5 && <div className="actionbar"><div>
        <button className="btn btn-ghost btn-sm" onClick={() => setStep(Math.max(0, step - 1))} disabled={step === 0}>Back</button>
        <span className="count num" role="status">{err ? <span className="err">{err}</span> : step === 1 ? `${picked.length} / 5 picked` : step === 2 ? `${moods.length} picked` : ""}</span>
        <button className="btn btn-primary" disabled={!valid || busy} onClick={advance}>{busy ? "Saving…" : step === lastInputStep ? (signedIn ? "Save my Soundprint" : "Reveal my Soundprint") : "Continue"}</button>
      </div></div>}
    </div>
  );
}

function sentence(scenes: string[], artistsPicked: string[], moods: Mood[]) {
  const s = scenes.length ? scenes : ["Afro-fusion"];
  const m = moods[0]?.replace("-", " ") ?? "all hours";
  return `You lean ${s[0]}${s[1] ? `, with a soft spot for ${s[1]}` : ""}. ${artistsPicked.slice(0, 2).join(" and ")} anchor the print; ${m} is where it lives.`;
}
