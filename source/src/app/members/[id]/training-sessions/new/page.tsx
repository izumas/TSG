import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth/getCurrentProfile";
import NewTrainingSessionForm from "../NewTrainingSessionForm";

export default async function NewTrainingSessionPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const profile = await getCurrentProfile();
  if (profile?.role !== "trainer") {
    redirect(`/members/${id}/training-sessions`);
  }

  return <NewTrainingSessionForm />;
}
