import { OnboardingFlow } from "@/components/OnboardingFlow";
import { getArtists, getCities, getMe, getPeople } from "@/lib/api";
import { safeNext } from "@/lib/safe-next";
export const metadata = { title: "Build your Soundprint" };

export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const [artists, cities, me, people] = await Promise.all([getArtists(), getCities(), getMe(), getPeople()]);
  return <OnboardingFlow artists={artists} cities={cities} signedIn={!!me} existing={me?.profile ?? null} people={people} next={safeNext((await searchParams).next)} />;
}
