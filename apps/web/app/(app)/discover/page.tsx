import { redirect } from "next/navigation";
import { get, getArtists, getCities, getDiscover, getDrops, getMe, getPeople } from "@/lib/api";
import { DiscoverView } from "@/components/DiscoverView";
export const metadata = { title: "Discover" };

export default async function Page() {
  const me = await getMe();
  if (me && !me.profile) redirect("/onboarding?next=/discover");
  const [cities, drops, artists] = await Promise.all([getCities(), getDrops(), getArtists()]);
  if (me?.profile) {
    const [ranked, following] = await Promise.all([getDiscover(), get<string[]>("/v1/me/following")]);
    return <DiscoverView mode="ranked" rows={ranked.map((r) => ({ person: r.person, compat: r.compat }))} drops={drops} artists={artists} cities={cities} viewer={me.profile.handle} following={following} />;
  }
  const people = await getPeople();
  return <DiscoverView mode="public" rows={people.map((p) => ({ person: p, compat: null }))} drops={drops} artists={artists} cities={cities} viewer={null} following={[]} />;
}
