import Link from "next/link";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/getCurrentProfile";
import MemberSearchList from "./MemberSearchList";
import { calculateCurrentAge } from "@/lib/memberAge";
import { getTodayInJapan } from "@/lib/todayInJapan";
import type { MeasurementScheduleStatus } from "@/lib/measurementSchedule";
import { getMemberMeasurementSchedule } from "@/lib/memberMeasurementSchedule";

// 会員ごとの体組成測定の時期の状況。会員詳細のお知らせと同じ処理（getMemberMeasurementSchedule）を
// 会員ごとに使い、両画面の判定を必ず一致させる。読み込めなかった会員は null（マークを出さない）
async function getMeasurementStatusByMember(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  memberIds: string[],
  today: string
): Promise<Map<string, MeasurementScheduleStatus | null>> {
  const schedules = await Promise.all(
    memberIds.map((memberId) => getMemberMeasurementSchedule(supabase, memberId, today))
  );
  return new Map(memberIds.map((memberId, i) => [memberId, schedules[i]?.status ?? null]));
}

export default async function Home() {
  const supabase = await createSupabaseServerClient();
  const profile = await getCurrentProfile();

  const { data: memberRows, error } = await supabase
    .from("members")
    .select(
      "id, member_number, name, name_kana, status, joined_date, age_at_join, birth_month, birth_day"
    )
    .order("member_number", { ascending: true });

  // 現在年齢はサーバー側で計算し、一覧には計算結果の年齢（計算できなければ null）だけを渡す（71章）。
  // 画面を開くたびに日本時間の今日で計算するので、誕生日を迎えると年齢・年代の並びも変わる（116章）
  const today = getTodayInJapan();

  // 体組成測定の時期のマーク（トレーナーの場合だけ）。会員詳細のお知らせと同じ判定（getMeasurementSchedule）。
  // 読み込みに失敗した場合は、誤ったマークを出さないようマーク自体を出さない
  const measurementStatusByMember =
    profile?.role === "trainer"
      ? await getMeasurementStatusByMember(
          supabase,
          (memberRows ?? []).map((member) => member.id),
          today
        )
      : null;

  const members = memberRows?.map((member) => ({
    id: member.id,
    member_number: member.member_number,
    name: member.name,
    name_kana: member.name_kana,
    status: member.status,
    age: calculateCurrentAge(member, today),
    measurementStatus: measurementStatusByMember?.get(member.id) ?? null,
  }));

  return (
    <main className="min-h-screen bg-[#f2efe9] px-4 py-6 font-sans sm:px-5 sm:py-10">
      <div className="mx-auto max-w-3xl rounded-2xl bg-white p-5 shadow-[0_4px_20px_rgba(0,0,0,0.08)] sm:p-6">
        <h1 className="text-xl font-extrabold text-[#7a2330] sm:text-2xl">
          Tom&apos;s Smile Gym
        </h1>

        <h2 className="mt-1 text-sm font-bold text-gray-500 sm:text-base">
          会員一覧
        </h2>

        <p className="mt-2 text-xs text-gray-500 sm:text-sm">
          会員をクリックすると個人ページを開きます。
        </p>

        {profile?.role === "trainer" && (
          <Link
            href="/members/new"
            className="mt-4 inline-flex h-11 items-center justify-center rounded-xl border border-[#2563eb] px-5 text-sm font-bold text-[#2563eb] no-underline transition-colors hover:bg-[#eaf1ff]"
          >
            ＋ 新規会員登録
          </Link>
        )}

        {/* 測定状況を読めなかった会員がいるときは、マークが無い理由が分かるよう一言だけ出す */}
        {measurementStatusByMember &&
          [...measurementStatusByMember.values()].some((status) => status === null) && (
            <p className="mt-3 text-xs text-gray-500 sm:text-sm">
              体組成測定の状況を読み込めなかった会員がいます（その会員にはマークを出していません）。画面を再読み込みしてください。
            </p>
          )}

        <div className="mt-3">
          {error ? (
            <div className="rounded-xl bg-red-50 p-5 text-sm text-red-700">
              会員データを読み込めませんでした。
            </div>
          ) : members && members.length > 0 ? (
            <MemberSearchList members={members} />
          ) : (
            <div className="rounded-xl bg-gray-50 p-5 text-sm text-gray-500">
              登録されている会員はいません。
            </div>
          )}
        </div>
      </div>
    </main>
  );
}