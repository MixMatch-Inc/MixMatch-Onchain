import { notFound, redirect } from "next/navigation";
import { NotFound, get, getMe } from "@/lib/api";
import { DropView } from "@/components/DropView";
export const metadata = { title: "Mix Drop" };

export default async function Page({ params }: { params: Promise<{ week: string }> }) {
  const { week } = await params;
  const me = await getMe();
  if (!me?.profile) redirect("/drop");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(week)) notFound();
  try {
    const [edition, history] = await Promise.all([get<any>(`/v1/me/mixdrops/${week}`), get<any[]>("/v1/me/mixdrops")]);
    return <DropView edition={edition} history={history} />;
  } catch (e) { if (e instanceof NotFound) notFound(); throw e; }
}
