import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/getCurrentProfile";
import EditMeasurementForm from "./EditMeasurementForm";

export default async function EditMeasurementPage({
  params,
}: {
  params: Promise<{ id: string; recordId: string }>;
}) {
  const { id, recordId } = await params;

  const profile = await getCurrentProfile();
  if (profile?.role !== "trainer") {
    redirect(`/members/${id}/measurements`);
  }

  const supabase = await createSupabaseServerClient();

  const { data: record, error } = await supabase
    .from("body_measurements")
    .select("*")
    .eq("id", recordId)
    .single();

  const { data: member } = await supabase
    .from("members")
    .select("age_at_join")
    .eq("id", id)
    .single();

  if (error || !record) {
    return (
      <main
        style={{
          minHeight: "100vh",
          padding: "40px 20px",
          backgroundColor: "#f2efe9",
          fontFamily: "var(--font-app-sans)",
        }}
      >
        <div
          style={{
            maxWidth: "800px",
            margin: "0 auto",
            backgroundColor: "white",
            padding: "32px",
            borderRadius: "16px",
          }}
        >
          <a href={`/members/${id}/measurements`}>← 身体測定記録へ戻る</a>
          <h1 style={{ marginTop: "24px" }}>記録が見つかりません</h1>
        </div>
      </main>
    );
  }

  return (
    <EditMeasurementForm
      memberId={id}
      record={record}
      ageAtJoin={member?.age_at_join ?? null}
    />
  );
}
