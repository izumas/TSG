import { getCurrentProfile } from "@/lib/auth/getCurrentProfile";
import MemberVideoManager from "./MemberVideoManager";

export default async function MemberVideosPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const profile = await getCurrentProfile();
  const canManage = profile?.role === "trainer";

  return <MemberVideoManager memberId={id} canManage={canManage} />;
}
