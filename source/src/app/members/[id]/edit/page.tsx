import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/getCurrentProfile";
import EditMemberForm from "./EditMemberForm";
export default async function EditMemberPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const profile = await getCurrentProfile();

  if (profile?.role !== "trainer") {
    redirect(`/members/${id}`);
  }

  const supabase = await createSupabaseServerClient();

  // 編集画面で使う項目だけを取得する（削除予定の個人情報はブラウザへ送らない・PROJECT_STATUS 19章）
  const { data: member, error } = await supabase
    .from("members")
    .select(
      "id, member_number, name, status, age_at_join, joined_date, birth_month, birth_day, goal"
    )
    .eq("id", id)
    .single();

  // スタッフ専用の「現在の方針・スタッフ共有」は、トレーナーの場合だけ取得する
  const canEditStaffNotes = profile?.role === "trainer";
  let initialStaffNotes: string | null = null;
  if (canEditStaffNotes) {
    const { data: staffNoteRow } = await supabase
      .from("member_staff_notes")
      .select("notes")
      .eq("member_id", id)
      .maybeSingle();
    initialStaffNotes = staffNoteRow?.notes ?? null;
  }
  if (error || !member) {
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
          <a href={`/members/${id}`}>← 会員詳細へ戻る</a>
          <h1 style={{ marginTop: "24px" }}>会員情報が見つかりません</h1>
        </div>
      </main>
    );
  }

  return (
    <EditMemberForm
      member={member}
      initialStaffNotes={initialStaffNotes}
      canEditStaffNotes={canEditStaffNotes}
    />
  );
}
