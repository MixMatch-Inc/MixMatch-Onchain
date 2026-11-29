"use client";
import { useState } from "react";
import Link from "next/link";
import { compat, type Artist, type Compat, type Person } from "@mixmatch/contracts";
import { useDraft } from "@/lib/me";
import { Avatar, Chip, CompatRing, DemoTag, cityName } from "./ui";
import { SoundprintViz } from "./SoundprintViz";
import { MusicLink } from "./MusicLink";
import { GenArt } from "./GenArt";
import { pick3 } from "@/lib/art";

const MOOD_LABEL: Record<string, string> = { "late-night": "Late night drive", "pre-game": "Pre-game", heartbreak: "Heartbreak", worship: "Worship", gym: "Gym", "road-trip": "Road trip", focus: "Deep focus", owambe: "Owambe" };

export function SoundprintView({ artists, people, owner, serverMatches }: { artists: Artist[]; people: Person[]; owner: Person | null; serverMatches: { person: Person; compat: Compat }[] | null }) {
  const draft = useDraft(artists);
  const me = owner ?? draft;
  const [msg, setMsg] = useState("");
  if (!me || me.artists.length === 0) return (
    <div className="phead"><span className="eyebrow">Soundprint</span><h1>You haven't built one yet.</h1><p>Pick five artists, a few moods and what you're here for. It takes two minutes and gives you a shareable identity.</p>
      <div><Link className="btn btn-primary" href="/onboarding">Build your Soundprint</Link></div></div>
  );
  const [c1, c2, c3] = pick3(me.seed);
  const pop = new Map(artists.map((a) => [a.name, a.popularity]));
  const niche = Math.round((me.artists.filter((a) => (pop.get(a) ?? 1) < 0.5).length / Math.max(1, me.artists.length)) * 100);
  const matches = serverMatches ?? people.map((p) => ({ person: p, compat: compat(me, p, artists) })).sort((a, b) => b.compat.score - a.compat.score).slice(0, 3);
  const share = async () => {
    try { await navigator.clipboard.writeText(owner ? `${location.origin}/u/${owner.handle}` : `My Soundprint on MixMatch: ${me.artists.slice(0, 4).join(", ")}${me.scenes[0] ? ` · ${me.scenes[0]}` : ""}. Build yours: ${location.origin}/onboarding`); setMsg("Link copied"); } catch { setMsg("Copy failed. Select the address bar instead."); }
    setTimeout(() => setMsg(""), 2200);
  };
  const moodW = me.moods.map((m, i) => ({ m, w: Math.max(30, 92 - i * 17) }));
  return (
    <div className="spage">
      <div className="stick"><SoundprintViz seed={me.seed} artists={me.artists} /></div>
      <div>
        <span className="eyebrow">{owner ? "Your Soundprint" : "Draft Soundprint"} · {cityName(me.city)}</span>
        <h1 style={{ margin: "12px 0 16px" }}>{owner ? owner.name : "This is you, in sound."}</h1>
        {owner?.bio ? <p className="sentence" style={{ color: "var(--dim)" }}>{owner.bio}</p> : owner ? <p style={{ color: "var(--dim)" }}>Add a short bio in <Link href="/settings" style={{ color: "var(--lagoon)", fontWeight: 700 }}>Settings</Link>.</p> : null}
        {!owner && <div className="notice" style={{ marginTop: 14 }}><b>Saved on this device only.</b> <Link href="/auth?next=/onboarding" style={{ color: "var(--lagoon)", fontWeight: 700 }}>Create an account</Link> to keep it.</div>}
        <div className="row wrapx" style={{ marginTop: 20 }}>
          <button className="btn btn-primary btn-sm" onClick={share}>{owner ? "Copy profile link" : "Copy to share"}</button>
          <Link className="btn btn-ghost btn-sm" href="/onboarding">Rebuild</Link>
          {owner && <Link className="btn btn-ghost btn-sm" href="/settings">Edit profile</Link>}
          {msg && <span role="status" style={{ color: "var(--lagoon)", fontWeight: 700 }}>{msg}</span>}
        </div>
        {me.anthem.title && <div className="anthem"><div className="cover"><GenArt seed={me.anthem.title.length * 13} /></div><div><span className="eyebrow">Anthem</span><div style={{ font: "800 24px var(--display)", letterSpacing: "-.02em" }}>{me.anthem.title}</div><small style={{ color: "var(--mute)" }}>{me.anthem.artist}</small><div><MusicLink url={me.anthemUrl} /></div></div></div>}
        <section className="block"><h2>Core rotation</h2>
          <div className="bars">{me.artists.slice(0, 6).map((a, i) => <div className="bar" key={a}><span>{a}</span><span className="track"><i style={{ width: `${100 - i * 13}%`, background: [c1, c2, c3][i % 3] }} /></span><span className="num" style={{ color: "var(--mute)" }}>{100 - i * 13}</span></div>)}</div>
        </section>
        <section className="block"><h2>Moods</h2>
          <div className="bars">{moodW.map(({ m, w }) => <div className="bar" key={m}><span>{MOOD_LABEL[m]}</span><span className="track"><i style={{ width: `${w}%`, background: "var(--orchid)" }} /></span><span className="num" style={{ color: "var(--mute)" }}>{w}</span></div>)}</div>
        </section>
        <section className="block"><h2>Scenes</h2><div className="chips" style={{ marginTop: 12 }}>{me.scenes.map((s) => <Chip key={s}>{s}</Chip>)}<Chip>{niche}% deep cuts</Chip></div></section>
        <section className="block"><h2>Closest matches</h2>
          {matches.length === 0 ? <p className="empty">No one to compare with yet. As people join, your closest matches appear here.</p> :
          <div className="compare">{matches.map(({ person: p, compat: c }) => <Link href={`/u/${p.handle}`} className="mini" key={p.handle}><Avatar p={p} size={48} /><div className="grow"><b>{p.name}</b> <DemoTag show={p.demo} /><small>{c.reasons.join(" · ")}</small></div><CompatRing score={c.score} /></Link>)}</div>}
        </section>
      </div>
    </div>
  );
}
