import Link from "next/link";
import { notFound } from "next/navigation";
import { compat, naira } from "@mixmatch/contracts";
import { NotFound, get, getArtists, getCircles, getMe, getPerson } from "@/lib/api";
import { GenArt } from "@/components/GenArt";
import { Chip, CompatRing, DemoTag, cityName } from "@/components/ui";
import { FollowButton } from "@/components/Interactive";
import { MusicLink } from "@/components/MusicLink";
import { BookingDialog, MessageButton, SafetyMenu } from "@/components/ProfileActions";

export async function generateMetadata({ params }: { params: Promise<{ handle: string }> }) { const { handle } = await params; try { const p = await getPerson(handle); return { title: `${p.name} (@${p.handle})` }; } catch { return { title: "Profile" }; } }

export default async function Page({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  let p; try { p = await getPerson(handle); } catch (e) { if (e instanceof NotFound) notFound(); throw e; }
  const [me, artists, circles] = await Promise.all([getMe(), getArtists(), getCircles()]);
  const viewer = me?.profile ?? null;
  const own = viewer?.handle === p.handle;
  const following = viewer && !own ? (await get<string[]>("/v1/me/following")).includes(p.handle) : false;
  const c = viewer && !own ? compat(viewer, p, artists) : null;
  const myCircles = circles.filter((x) => p.circles.includes(x.slug));
  const bookable = p.roles.some((r) => ["dj", "producer", "vocalist", "songwriter", "engineer"].includes(r));
  return (
    <>
      <div className="prof">
        <div className="big"><GenArt seed={p.seed} label={`${p.name} artwork`} /></div>
        <div style={{ display: "grid", gap: 12 }}>
          <span className="eyebrow">{p.roles.join(" · ")} · {cityName(p.city)} <DemoTag show={p.demo} /></span>
          <h1>{p.name}</h1>
          <p className="handle">@{p.handle} · Joined {p.since}</p>
          {p.bio && <p style={{ color: "var(--dim)", maxWidth: "56ch", fontSize: 18 }}>{p.bio}</p>}
          {bookable && <span className={`status ${p.available ? "" : "off"}`}>{p.available ? "Taking bookings" : "Not taking bookings right now"}</span>}
          <div className="row wrapx">
            {own ? <Link className="btn btn-ghost" href="/settings">Edit profile</Link> : <>
              <FollowButton handle={p.handle} following={following} signedIn={!!viewer} />
              {!p.demo && p.allowMessages !== false && <MessageButton handle={p.handle} signedIn={!!viewer} />}
              {bookable && p.available && <BookingDialog handle={p.handle} name={p.name} signedIn={!!viewer} />}
              {viewer && <SafetyMenu handle={p.handle} name={p.name} />}
            </>}
          </div>
        </div>
      </div>
      <div className="cols">
        <div>
          {p.tracks && <section aria-labelledby="work"><h2 id="work" style={{ fontSize: 28 }}>Work</h2>
            {p.tracks.map((t, i) => <div className="trk" key={t.title}><span className="n num">{i + 1}</span><div><b>{t.title}</b><br /><small>{t.kind}</small></div><small className="num">{t.year}</small></div>)}</section>}
          {p.artists.length > 0 && <section className="block" aria-labelledby="print"><h2 id="print">Soundprint</h2>
            {p.obsession && <p className="sentence" style={{ color: "var(--dim)", margin: "10px 0 14px" }}>Obsessed with: {p.obsession}</p>}
            <div className="chips">{p.artists.map((a) => <Chip key={a}>{a}</Chip>)}</div>
            {p.anthem.title && <div className="anthem"><div className="cover"><GenArt seed={p.anthem.title.length * 13} /></div><div><span className="eyebrow">Anthem</span><div style={{ font: "800 22px var(--display)", letterSpacing: "-.02em" }}>{p.anthem.title}</div><small style={{ color: "var(--mute)" }}>{p.anthem.artist}</small><div><MusicLink url={p.anthemUrl} /></div></div></div>}
          </section>}
        </div>
        <aside className="side">
          {p.rate && <div className="rate"><span className="eyebrow">Rate card</span><div className="fee num" style={{ marginTop: 6 }}>{naira(p.rate.from)} – {naira(p.rate.to)}</div><small style={{ color: "var(--mute)" }}>{p.rate.unit}. Final fee agreed per booking.</small></div>}
          {c && <div><h2>Taste match with you</h2><div className="row"><CompatRing score={c.score} size={64} /><div className="chips">{c.reasons.map((r) => <Chip key={r}>{r}</Chip>)}</div></div></div>}
          {myCircles.length > 0 && <div><h2>Circles</h2>{myCircles.map((x) => <Link key={x.slug} href={`/circles/${x.slug}`} className="circle-line" style={{ borderTop: 0 }}><GenArt seed={x.seed} /><div className="grow"><b>{x.name}</b><small>{cityName(x.city)}</small></div></Link>)}</div>}
        </aside>
      </div>
    </>
  );
}
