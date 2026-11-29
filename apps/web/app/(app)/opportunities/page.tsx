import { get, getCities, getMe, getOpportunities } from "@/lib/api";
import { GigsView } from "@/components/GigsView";
export const metadata = { title: "Gigs" };

export default async function Page() {
  const [me, gigs, cities] = await Promise.all([getMe(), getOpportunities(), getCities()]);
  const profile = me?.profile ?? null;
  const applications = profile ? await get<any[]>("/v1/me/applications") : [];
  return <GigsView gigs={gigs} cities={cities} applications={applications} viewer={profile ? { handle: profile.handle, roles: profile.roles } : null} />;
}
