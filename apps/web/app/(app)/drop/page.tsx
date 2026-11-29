import Link from "next/link";
import { get, getMe } from "@/lib/api";
import { DropView } from "@/components/DropView";
export const metadata = { title: "Mix Drop" };

export default async function Page() {
  const me = await getMe();
  const head = <div className="phead"><span className="eyebrow">Mix Drop · Fridays 6pm WAT</span><h1>Your weekend starts here.</h1></div>;
  if (!me?.profile) return <>{head}<div className="notice"><p>Your Mix Drop is built from your Soundprint and the Circles you join: picks to listen to, someone worth meeting, and a Circle or gig that fits.</p><div style={{ marginTop: 12 }}><Link className="btn btn-primary" href={me ? "/onboarding?next=/drop" : "/auth?next=/drop"}>{me ? "Build your Soundprint" : "Sign in to get yours"}</Link></div></div></>;
  const history = await get<any[]>("/v1/me/mixdrops");
  if (history.length === 0) return <>{head}<div className="notice"><p>Your first Mix Drop is on its way. Finish your Soundprint, or wait for Friday 6pm WAT.</p></div></>;
  const edition = await get<any>("/v1/me/mixdrops/latest");
  return <DropView edition={edition} history={history} />;
}
