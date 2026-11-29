import { redirect } from "next/navigation";
import { getArtists, getDiscover, getMe, getPeople } from "@/lib/api";
import { SoundprintView } from "@/components/SoundprintView";
export const metadata = { title: "Your Soundprint" };

export default async function Page() {
  const me = await getMe();
  if (me && !me.profile) redirect("/onboarding?next=/soundprint");
  const [artists, people] = await Promise.all([getArtists(), getPeople()]);
  const matches = me?.profile ? (await getDiscover()).slice(0, 3) : null;
  return <SoundprintView artists={artists} people={people} owner={me?.profile ?? null} serverMatches={matches} />;
}
