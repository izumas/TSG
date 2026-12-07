import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/getCurrentProfile";
import BackToMemberListLink from "@/components/BackToMemberListLink";
import BodyMeasurementItem from "./BodyMeasurementItem";

export default async function MeasurementsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createSupabaseServerClient();
  const profile = await getCurrentProfile();
  const canManage = profile?.role === "trainer";

  const { data: records, error } = await supabase
    .from("body_measurements")
    .select("*")
    .eq("member_id", id)
    .order("measurement_date", { ascending: false });

  // 画面には日本語の固定文だけを出し、Supabaseの英語のエラー内容はサーバーログにだけ残す
  if (error) {
    console.error("身体測定記録の取得に失敗しました：", error.message);
  }

  const { data: member } = await supabase
    .from("members")
    .select("age_at_join")
    .eq("id", id)
    .single();

  return (
    <main className="min-h-screen bg-[#f2efe9] px-4 py-6 font-sans sm:px-5 sm:py-10">
      <div className="mx-auto max-w-3xl rounded-2xl bg-white p-5 shadow-[0_4px_20px_rgba(0,0,0,0.08)] sm:p-6">
        <a
          href={`/members/${id}`}
          className="inline-block text-sm text-[#2563eb] no-underline hover:underline"
        >
          ← 会員詳細へ戻る
        </a>
        {canManage && <BackToMemberListLink />}

        <h1 className="mt-3 text-xl font-extrabold text-gray-900 sm:text-2xl">
          身体測定記録
        </h1>
        <p className="mt-2 text-xs text-gray-500 sm:text-sm">
          {canManage
            ? "この会員の体組成データを管理します。"
            : "体重・体脂肪率・骨格筋量・腹囲・内臓脂肪指数・基礎代謝量の変化を確認できます。測定結果の登録・編集はトレーナーが行います。"}
        </p>
        {/* 入会時年齢は記録ごとに同じ値のため、一覧の各記録ではなくここに1回だけ表示する（114章） */}
        <p className="mt-1 text-sm text-gray-600">
          入会時年齢：{member?.age_at_join != null ? `${member.age_at_join}歳` : "-"}
        </p>

        <div className="mt-4 flex flex-wrap gap-3">
          {canManage && (
            <a
              href={`/members/${id}/measurements/new`}
              className="inline-flex h-11 items-center justify-center rounded-xl border border-[#2563eb] px-5 text-sm font-bold text-[#2563eb] no-underline transition-colors hover:bg-[#eaf1ff]"
            >
              ＋ 新しい測定記録
            </a>
          )}

          <a
            href={`/members/${id}/measurements/trends`}
            className="inline-flex h-11 items-center justify-center rounded-xl border border-gray-200 px-5 text-sm font-bold text-gray-600 no-underline transition-colors hover:bg-gray-50"
          >
            推移グラフを見る
          </a>
        </div>

        <div className="mt-5">
          {error && (
            <p className="rounded-xl bg-red-50 p-5 text-sm text-red-700">
              記録を読み込めませんでした。時間をおいて再度お試しください。
            </p>
          )}

          {!error && records && records.length === 0 && (
            <p className="rounded-xl bg-gray-50 p-5 text-sm text-gray-500">
              まだ測定記録はありません。
            </p>
          )}

          {!error &&
            records?.map((record) => (
              <BodyMeasurementItem
                key={record.id}
                record={record}
                memberId={id}
                canManage={canManage}
              />
            ))}
        </div>
      </div>
    </main>
  );
}
