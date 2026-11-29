import Link from "next/link";
export const metadata = { title: "Privacy" };
export default function Page() {
  return (<main className="legal"><Link href="/" className="btn btn-quiet btn-sm">← Home</Link><h1>Privacy (early access)</h1>
    <p>Plain-language draft pending review against the Nigeria Data Protection Act 2023. Not final legal text.</p>
    <ul><li><b>What we hold:</b> your email (private), your profile and Soundprint (public as you choose), your follows, Circles, saved items, booking requests and gig applications, and security logs (sign-in events, IP address, device description).</li>
    <li><b>Why:</b> to run your account and the features you use. We don't sell data and don't use ad trackers.</li>
    <li><b>Your controls:</b> hide your profile from Discover, block people, export all your data, and delete your account (Settings). Deletion removes your profile and activity.</li>
    <li><b>Age:</b> 18+ only.</li></ul></main>);
}
