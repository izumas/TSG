import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/getCurrentProfile";
import { getVisitCard } from "@/lib/visitCard";
import EditVisitCardForm from "./EditVisitCardForm";
import { referrerCandidates } from "@/lib/memberReferral";

// ご来店カードの編集はトレーナー専用。会員が直接URLへアクセスした場合は
// 会員詳細画面へリダイレクトする（既存の会員情報編集画面等と同じガードの作り方）。
export default async function EditVisitCardPage({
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
  const visitCard = await getVisitCard(supabase, id);

  // 紹介者名（members.referred_by）の入力欄は93章で廃止したため、ここでは取得しない

  // 紹介元会員（94章）：トレーナー専用の member_staff_notes.referrer_member_id と、選べる会員（本人を除く）。
  // 列を追加するSQLの実行前は取得に失敗するので、欄を出さない
  const { data: referrerRow, error: referrerError } = await supabase
    .from("member_staff_notes")
    .select("referrer_member_id")
    .eq("member_id", id)
    .maybeSingle();
  const { data: memberRows } = await supabase
    .from("members")
    .select("id, name, member_number");

  return (
    <EditVisitCardForm
      memberId={id}
      visitCard={visitCard}
      referrerMember={{
        available: !referrerError,
        initialId: referrerRow?.referrer_member_id ?? "",
        candidates: referrerCandidates(memberRows ?? [], id),
      }}
    />
  );
}
