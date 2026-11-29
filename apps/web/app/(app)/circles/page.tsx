import Link from "next/link";
import { getCircles } from "@/lib/api";
import { GenArt } from "@/components/GenArt";
import { cityName } from "@/components/ui";
export const metadata = { title: "Circles" };

export default async function Page() {
  const circles = await getCircles();
  if (circles.length === 0) return <div className="phead"><span className="eyebrow">Circles</span><h1>Circles are opening soon.</h1><p>We're setting up the first communities. Check back shortly.</p></div>;
  const [feat, ...rest] = circles;
  return (
    <>
      <div className="phead"><span className="eyebrow">Circles</span><h1>Communities by city and sound.</h1><p>Small enough to know people, big enough to matter. Every Circle has norms you agree to when you join.</p></div>
      <Link href={`/circles/${feat.slug}`} className="cover-band" style={{ minHeight: 300 }}>
        <GenArt seed={feat.seed} />
        <div className="in"><span className="eyebrow">Featured · {cityName(feat.city)}{feat.joined ? " · You're in" : ""}</span><h2 style={{ fontSize: "clamp(34px,6vw,64px)" }}>{feat.name}</h2><p style={{ maxWidth: "52ch" }}>{feat.blurb}</p>
          <b className="num">{feat.members.toLocaleString("en-NG")} {feat.members === 1 ? "member" : "members"}</b></div>
      </Link>
      <div className="plist" style={{ marginTop: 16 }}>
        {rest.map((c) => (
          <Link href={`/circles/${c.slug}`} className="prow" key={c.slug} style={{ color: "inherit" }}>
            <span className="avatar" style={{ width: 64, height: 64, borderRadius: 14 }}><GenArt seed={c.seed} /></span>
            <div className="meta"><div className="name">{c.name}{c.joined && <span className="chip" style={{ marginLeft: 8 }}>Joined</span>}</div><div className="sub">{cityName(c.city)} · {c.sound}</div><p style={{ color: "var(--dim)", marginTop: 6, maxWidth: "60ch" }}>{c.blurb}</p></div>
            <div className="num" style={{ textAlign: "right" }}><b>{c.members.toLocaleString("en-NG")}</b><div className="sub">{c.members === 1 ? "member" : "members"}</div></div>
          </Link>))}
      </div>
    </>
  );
}
