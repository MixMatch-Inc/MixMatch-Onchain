import Link from "next/link";
import { naira } from "@mixmatch/contracts";
import { getCircles, getMe, getOpportunities, getPeople } from "@/lib/api";
import { Avatar, Chip, CompatRing, DemoTag, Wordmark, cityName } from "@/components/ui";
import { GenArt } from "@/components/GenArt";
import { SoundprintViz } from "@/components/SoundprintViz";

const Example = () => <span className="demo-tag" style={{ marginLeft: 8 }}>Example</span>;
const SAMPLE_ARTISTS = ["Tems", "Santi", "Amaarae", "Lojay", "Burna Boy", "Cruel Santino"];

export default async function Landing() {
  const [circles, opportunities, people, me] = await Promise.all([getCircles(), getOpportunities(), getPeople(), getMe()]);
  const opp = opportunities[0];
  const live = people.filter((p) => p.handle !== me?.profile?.handle).slice(0, 3);
  const ticker = [
    ...circles.map((c) => <span key={c.slug}><b>{c.name}</b> · {cityName(c.city)}{c.members > 0 ? ` · ${c.members.toLocaleString("en-NG")} ${c.members === 1 ? "head" : "heads"}` : ""}</span>),
    <span key="f"><i>●</i> Mix Drop lands Friday 6pm WAT</span>,
    <span key="g"><i>●</i> Lagos · Abuja · Port Harcourt · Ibadan</span>,
  ];
  const cta = me?.profile ? { href: "/discover", label: "Open Discover" } : { href: "/onboarding", label: "Build your Soundprint · 2 min" };
  return (
    <>
      <header className="top"><div className="wrap">
        <Wordmark />
        <nav aria-label="Main"><Link href="/discover">Discover</Link><Link href="/circles">Circles</Link><Link href="/drop">Mix Drop</Link><Link href="/opportunities">Gigs</Link></nav>
        {me ? <Link className="btn btn-primary btn-sm" href="/discover">Open app</Link> : <Link className="btn btn-primary btn-sm" href="/auth">Sign in</Link>}
      </div></header>
      <main>
        <section className="wrap hero">
          <div>
            <p className="eyebrow">Nigeria's music network</p>
            <h1 style={{ marginTop: 18 }}>Your <em>sound.</em><br /><span className="l2">Your people.</span><br /><span className="l3">Your gig.</span></h1>
            <p className="lede">Your taste is your identity. MixMatch turns it into a Soundprint, then connects you to the heads, scenes and bookings that fit it, from Yaba to Wuse to Diobu.</p>
            <div className="cta"><Link className="btn btn-primary" href={cta.href}>{cta.label}</Link><Link className="btn btn-ghost" href="/discover">Browse Discover</Link></div>
          </div>
          <div className="hero-art">
            <SoundprintViz seed={11} artists={SAMPLE_ARTISTS} />
            <div className="float a"><CompatRing score={74} /><div><strong>Example match<Example /></strong><small>Santi + Lojay + 1 more</small></div></div>
            <div className="float b"><small>This Friday, 6pm WAT</small><strong>Your Mix Drop: 7 tracks, 1 person worth meeting.</strong></div>
          </div>
        </section>

        <div className="ticker" aria-label="Live in the scene"><div className="ticker-track">{ticker}{ticker.map((t, i) => <span key={"d" + i} aria-hidden>{t.props.children}</span>)}</div></div>

        <section className="wrap sec">
          <span className="eyebrow">What's inside</span>
          <h2>One profile. A whole scene around it.</h2>
          <div className="bento">
            <div className="tile b-sp">
              <div><span className="eyebrow">Soundprint</span><h3>Taste, drawn like a record groove.</h3><p>Pick the artists you actually play. We turn them into a visual identity you can share, with no streaming login and no data handed over.</p>
                <div className="chips" style={{ marginTop: 16 }}><Chip>Alté</Chip><Chip>Afro-R&amp;B</Chip><Example /></div></div>
              <SoundprintViz seed={16} artists={["Tems", "Santi", "Amaarae", "Lojay", "Burna Boy"]} size={240} />
            </div>
            <div className="tile b-dis">
              <span className="eyebrow">Discover</span><h3>Meet through the music.</h3><p>Every match shows why.</p>
              <div className="mini-people">{live.length >= 3 ? live.map((p) => (
                <Link href={`/u/${p.handle}`} className="mini" key={p.handle}><Avatar p={p} size={44} /><div className="grow"><b>{p.name}</b> <DemoTag show={p.demo} /><small>{cityName(p.city)} · {p.roles.join(", ")}</small></div></Link>))
                : ["Both play Santi + Lojay", "Same scene: Alté", "Both in Lagos"].map((r, i) => (
                <div className="mini" key={r}><span className="avatar" style={{ width: 44, height: 44 }}><GenArt seed={20 + i} /></span><div className="grow"><b>A listener near you<Example /></b><small>{r}</small></div><CompatRing score={[74, 62, 48][i]} size={44} /></div>))}</div>
            </div>
            <div className="tile b-cir">
              <span className="eyebrow">Circles</span><h3>Your city. Your sound.</h3>
              <div className="circle-stack">{circles.slice(0, 4).map((c) => (
                <Link href={`/circles/${c.slug}`} className="circle-line" key={c.slug}><GenArt seed={c.seed} /><div className="grow"><b>{c.name}</b><small>{cityName(c.city)} · {c.sound}</small></div>{c.members > 0 && <span className="num">{c.members.toLocaleString("en-NG")}</span>}</Link>))}</div>
            </div>
            <div className="tile b-opp">
              <span className="eyebrow">Opportunities</span><h3>Gigs with the details up front.</h3><p>Fee range, date, city, what they want. No more "DM for price".</p>
              <div className="stub"><div><span className="eyebrow">{opp ? `${opp.kind} · ${cityName(opp.city)}` : "DJ set · Lagos"}{opp?.by && people.find((p) => p.handle === opp.by)?.demo ? <DemoTag show /> : !opp && <Example />}</span><h3 style={{ fontSize: 22, margin: "6px 0" }}>{opp?.title ?? "Friday warm-up slot"}</h3><p style={{ color: "var(--dim)" }}>{opp?.blurb ?? "90 minutes, 400 cap. Open decks after midnight."}</p></div>
                <div><span className="eyebrow">Fee</span><div className="fee num">{naira(opp?.feeMin ?? 150000)}<span style={{ fontSize: 18 }}> – </span>{naira(opp?.feeMax ?? 250000)}</div><small style={{ color: "var(--mute)" }}>{opp ? `${opp.date} · ${opp.applicants} applied` : "Example listing"}</small></div></div>
            </div>
            <div className="tile b-drop">
              <div><span className="eyebrow">Mix Drop</span><h3 style={{ fontSize: "clamp(32px,5vw,52px)" }}>Friday, 6pm. Seven tracks. One person.</h3><p>A weekly drop made from your Circles and your Soundprint. Something to play on the way to the weekend.</p><Link className="btn btn-primary" style={{ marginTop: 18 }} href="/drop">See your drop</Link></div>
              <ol className="tracklist" aria-label="Example drop">{["Free Mind|Tems", "Sungba|Asake", "Water No Get Enemy|Fela Kuti", "Sad Girlz Luv Money|Amaarae", "Last Last|Burna Boy"].map((t) => { const [a, b] = t.split("|"); return <li key={a}><b>{a}</b><small>{b}</small></li>; })}</ol>
            </div>
          </div>
        </section>

        <section className="wrap sec">
          <span className="eyebrow">Built for here</span><h2>Made to work on a 360px Android.</h2>
          <div className="pace">
            <div><h3>Light on data</h3><p>Pages render on the server, art is drawn in code, and audio loads only when you tap play. Data is expensive; we don't spend yours.</p></div>
            <div><h3>Naira first</h3><p>Fees, rates and bookings are in ₦. Payments aren't part of MixMatch yet; when they arrive they'll use local rails first.</p></div>
            <div><h3>Your taste, not a streaming login</h3><p>Soundprint is built from what you tell us. No Spotify required, nothing scraped, and 18+ only.</p></div>
          </div>
        </section>

        <section className="wrap final">
          <h2>Your people are already playing it.</h2>
          <div className="cta" style={{ display: "flex", gap: 12, marginTop: 28, flexWrap: "wrap" }}><Link className="btn btn-primary" href={cta.href}>{me?.profile ? "Open Discover" : "Build your Soundprint"}</Link><Link className="btn btn-ghost" href="/circles">Find your Circle</Link></div>
        </section>
        <footer className="wrap foot"><span>© 2026 MixMatch · 18+ · Lagos · Abuja · Port Harcourt · Ibadan</span><span><Link href="/legal/terms">Terms</Link> · <Link href="/legal/privacy">Privacy</Link></span></footer>
      </main>
    </>
  );
}
