import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/getCurrentProfile";
import BackToMemberListLink from "@/components/BackToMemberListLink";
import MeasurementTrends from "./MeasurementTrends";

const TRENDS_LAYOUT_CSS = `
.trends-page { min-height: 100vh; padding: 16px 12px; background: #f2efe9; }
.trends-card { max-width: 1200px; margin: 0 auto; background: white; color: #111827; padding: 16px; border-radius: 12px; }
.trends-title { margin-top: 12px; font-size: 20px; font-weight: 700; line-height: 1.3; color: #111827; }
.trends-description { margin-top: 2px; color: #4b5563; font-size: 13px; }
.trends-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; margin-top: 12px; }
.trends-item { display: flex; flex-direction: column; min-width: 0; border: 1px solid #e5e7eb; border-radius: 10px; padding: 8px 8px 4px; }
.trends-item-title { margin: 0 0 4px 4px; font-size: 15px; font-weight: 700; color: #111827; }
.trends-item-unit { color: #4b5563; font-size: 12px; font-weight: 400; }
.trends-item-empty { margin: 4px; color: #4b5563; font-size: 13px; }
.trends-item-summary { display: flex; flex-wrap: wrap; column-gap: 12px; row-gap: 2px; margin: 0 4px 6px; color: #374151; font-size: 13px; line-height: 1.4; }
.trends-item-summary b { color: #111827; }
.trends-item-summary-date { color: #4b5563; font-size: 12px; }
.trends-mode { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 10px; }
.trends-mode-button { height: 40px; padding: 0 16px; border: 1px solid; border-radius: 10px; font-size: 14px; font-weight: 700; touch-action: manipulation; }
.trends-mode-note { margin: 2px 0 0; color: #4b5563; font-size: 12px; line-height: 1.4; }
.trends-chart { position: relative; height: 220px; }
.trends-chart-inner { position: absolute; inset: 0; }
@media (min-width: 768px) {
  .trends-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .trends-item-summary { font-size: 14px; }
  .trends-mode-note { font-size: 13px; }
}
@media (min-width: 768px) and (orientation: landscape) {
  .trends-page { display: flex; flex-direction: column; height: 100vh; height: 100dvh; min-height: 0; padding: 10px 16px; }
  .trends-card { display: flex; flex-direction: column; flex: 1; min-height: 0; width: 100%; padding: 12px 16px; }
  .trends-title { margin-top: 8px; }
  .trends-grid { flex: 1; min-height: 0; grid-template-rows: repeat(3, minmax(190px, 1fr)); gap: 10px; margin-top: 8px; overflow-y: auto; }
  .trends-chart { flex: 1; min-height: 0; height: auto; }
}
`;

export default async function MeasurementTrendsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createSupabaseServerClient();
  // 他の会員ページと同じトレーナー判定（会員一覧へ戻るリンクの表示にのみ使用）
  const profile = await getCurrentProfile();
  const canManage = profile?.role === "trainer";

  const { data: records, error } = await supabase
    .from("body_measurements")
    .select(
      "measurement_date, weight, height, waist_circumference, body_fat_percentage, skeletal_muscle_mass, visceral_fat_index, basal_metabolic_rate"
    )
    .eq("member_id", id)
    .order("measurement_date", { ascending: true });

  // 画面には日本語の固定文だけを出し、Supabaseの英語のエラー内容はサーバーログにだけ残す
  if (error) {
    console.error("推移グラフ用の身体測定記録の取得に失敗しました：", error.message);
  }

  const { data: member } = await supabase
    .from("members")
    .select("name")
    .eq("id", id)
    .single();

  return (
    <main className="trends-page">
      {/* 配置の指定はこの画面に直接書く（CSSファイルの読み込み状態に左右されないため・20章と同じ考え方）
          - iPad横向き（幅768px以上かつ横長）：6項目を横2列×縦3段にし、画面の高さに収める
          - 幅768px以上の縦向き：横2列（縦はスクロール）
          - スマホ：縦1列 */}
      <style>{TRENDS_LAYOUT_CSS}</style>
      <div className="trends-card">
        {/* 押しやすいよう、身体測定記録画面の「推移グラフを見る」と同じボタン表示にする */}
        <div className="flex flex-wrap items-center">
          <a
            href={`/members/${id}/measurements`}
            className="inline-flex h-11 items-center justify-center rounded-xl border border-gray-200 px-5 text-sm font-bold text-gray-600 no-underline transition-colors hover:bg-gray-50"
          >
            ← 身体測定記録へ戻る
          </a>
          {canManage && <BackToMemberListLink />}
        </div>

        <h1 className="trends-title">推移グラフ</h1>
        <p className="trends-description">
          {member?.name ?? "この会員"}
          の身体測定記録の推移を、測定日の古い順に表示します。
        </p>

        {error && (
          <p style={{ color: "red" }}>
            記録を読み込めませんでした。時間をおいて再度お試しください。
          </p>
        )}

        {!error && (!records || records.length === 0) && (
          <p>まだ測定記録がありません。</p>
        )}

        {!error && records && records.length > 0 && (
          <MeasurementTrends records={records} />
        )}
      </div>
    </main>
  );
}
