import Link from "next/link";
export const metadata = { title: "Terms" };
export default function Page() {
  return (<main className="legal"><Link href="/" className="btn btn-quiet btn-sm">← Home</Link><h1>Terms of use (early access)</h1>
    <p>MixMatch is an early-access service. This is a plain-language draft pending legal review; it is not final legal text.</p>
    <ul><li>You must be 18 or older.</li><li>Be honest about who you are. Don't impersonate people, spam, scam or harass.</li><li>Booking requests and gig applications are introductions. MixMatch doesn't process payments or hold funds yet; agree terms directly and keep records.</li><li>We may suspend accounts that break these rules.</li><li>You can export or delete your data in Settings at any time.</li></ul></main>);
}
