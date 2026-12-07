import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth/getCurrentProfile";
import NewTrainingForm from "../NewTrainingForm";

export default async function NewTrainingPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const profile = await getCurrentProfile();
  if (profile?.role !== "trainer") {
    redirect(`/members/${id}/training`);
  }

  return <NewTrainingForm />;
}
