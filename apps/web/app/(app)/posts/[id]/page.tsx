import Link from "next/link";
import { notFound } from "next/navigation";
import { NotFound, getPost, getSession } from "@/lib/api";
import { PostCard } from "@/components/PostCard";
export const metadata = { title: "Drop" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let post; try { post = await getPost(id); } catch (e) { if (e instanceof NotFound) notFound(); throw e; }
  const s = await getSession();
  return (
    <>
      <div className="phead"><Link href={`/circles/${post.circle}`} className="btn btn-quiet btn-sm" style={{ width: "fit-content" }}>← {post.circleName}</Link><span className="eyebrow">Drop</span></div>
      <div style={{ maxWidth: 720 }}><PostCard post={post} signedIn={s.authenticated && !!s.handle} showCircle /></div>
    </>
  );
}
