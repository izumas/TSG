import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/getCurrentProfile";
import NewMeasurementForm from "../NewMeasurementForm";

export default async function NewMeasurementPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const profile = await getCurrentProfile();
  if (profile?.role !== "trainer") {
    redirect(`/members/${id}/measurements`);
  }

  const supabase = await createSupabaseServerClient();

  const { data: member } = await supabase
    .from("members")
    .select("age_at_join")
    .eq("id", id)
    .single();

  return (
    <NewMeasurementForm
      memberId={id}
      ageAtJoin={member?.age_at_join ?? null}
    />
  );
}
