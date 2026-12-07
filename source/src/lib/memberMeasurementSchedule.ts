import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getMeasurementSchedule, MeasurementSchedule } from "@/lib/measurementSchedule";

type SupabaseServerClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;

// 1人の会員の体組成測定の時期（会員詳細のお知らせ・会員一覧のマークで共通）。
// その会員の身体測定記録の日付を読み、getMeasurementSchedule で判定する。
// 読み込みに失敗した場合は null（誤ったお知らせ・マークを出さない）
export async function getMemberMeasurementSchedule(
  supabase: SupabaseServerClient,
  memberId: string,
  today: string
): Promise<MeasurementSchedule | null> {
  const { data, error } = await supabase
    .from("body_measurements")
    .select("measurement_date")
    .eq("member_id", memberId);
  if (error) {
    console.error("体組成測定の時期を確認できませんでした：", error.message);
    return null;
  }
  return getMeasurementSchedule(
    (data ?? []).map((row) => row.measurement_date),
    today
  );
}
