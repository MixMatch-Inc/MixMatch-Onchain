import { notFound, redirect } from "next/navigation";
import { NotFound, get, getMe } from "@/lib/api";
import { Thread } from "@/components/Messaging";
export const metadata = { title: "Conversation" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const me = await getMe();
  if (!me) redirect(`/auth?next=/messages/${id}`);
  if (!me.profile) redirect("/onboarding");
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  try { return <Thread id={id} initial={await get<any>(`/v1/conversations/${id}`)} />; } catch (e) { if (e instanceof NotFound) notFound(); throw e; }
}
