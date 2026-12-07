import Link from "next/link";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/auth/getCurrentProfile";
import {
  GYM_EXERCISE_CATALOG_TABLE,
  isNonSetActivity,
} from "@/lib/trainingSessionHistory";
import { isWarmupActivity } from "@/lib/warmup";
import { buildBodyPartsByExerciseName } from "@/lib/exerciseBodyParts";
import { buildBodyPartsByDate } from "@/lib/trainingDayOrder";
import { getVisitCard } from "@/lib/visitCard";
import DeleteMemberButton from "./DeleteMemberButton";
import VisitCalendar from "./VisitCalendar";
import MemberProfileTabs from "./MemberProfileTabs";
import { formatCurrentAge } from "@/lib/memberAge";
import { getTodayInJapan } from "@/lib/todayInJapan";
import type { ReferralMember } from "@/lib/memberReferral";
import { getMemberMeasurementSchedule } from "@/lib/memberMeasurementSchedule";
import MeasurementScheduleNotice from "./MeasurementScheduleNotice";

// 会員名の下に並べるクイック操作ボタン共通のスタイル
// （スマホ・iPad・PCで押しやすいよう十分な高さを確保したカード型ボタン）
const QUICK_ACTION_CARD_CLASS =
  "flex h-14 sm:h-16 items-center justify-center rounded-2xl border border-[#2563eb] bg-white px-1 text-center text-xs font-bold leading-tight text-[#2563eb] shadow-sm transition-colors hover:bg-[#eaf1ff] sm:px-2 sm:text-sm";

// その日に実施した種目のジム共通の種目一覧（gym_exercise_catalog）上の部位を集計し、
// カレンダーの来店マークの横に表示するための「日付→部位名リスト」を作る。
// 部位は記録一覧と同じ種目の順番（day_order・order_index）で並べ、同じ部位は最初の位置で1回だけ出す。
// トレーニング記録・種目一覧のデータそのものは一切変更せず、表示のためだけに集計する。
// あわせて、日付をタップしたときにトレーニング内容を出すため、記録がある日付の一覧も返す
// （部位が出ないウォームアップだけの日も含む）。
async function getTrainingCalendarData(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  memberId: string
): Promise<{ bodyPartsByDate: Record<string, string[]>; trainingDates: string[] }> {
  // 記録一覧と同じく、同じ日付の記録は作成した順（古い順）に並べる
  const { data: sessions } = await supabase
    .from("training_sessions")
    .select(
      "id, training_date, training_session_exercises(exercise_name, order_index, day_order)"
    )
    .eq("member_id", memberId)
    .order("created_at", { ascending: true })
    .order("id", { ascending: true });

  // 種目の部位はジム共通の種目一覧から取る（過去の記録にも付けるため、非表示の種目も含める）
  const { data: catalogRows } = await supabase
    .from(GYM_EXERCISE_CATALOG_TABLE)
    .select("exercise_name, body_part");

  const bodyPartsByExerciseName = buildBodyPartsByExerciseName(catalogRows ?? []);

  // 「ストレッチ」「会話」はexercise_catalogへ登録していない（DB側のCHECK制約により
  // 登録できないうえ、そもそも不要）ため、種目名自体をそのままカレンダー部位として扱う。
  // 「ウォームアップ」は毎回行う基本メニューのため、カレンダーの部位には出さない（125章。
  // 来店マーク・記録・実施種目数はそのまま。ウォームアップだけの日も来店マークは出る）。
  // 通常の種目は今まで通りexercise_catalog経由で部位を取得する。
  const bodyPartsByDate = buildBodyPartsByDate(sessions ?? [], (exerciseName) =>
    isWarmupActivity(exerciseName)
      ? []
      : isNonSetActivity(exerciseName)
        ? [exerciseName]
        : (bodyPartsByExerciseName[exerciseName] ?? [])
  );
  const trainingDates = Array.from(
    new Set((sessions ?? []).map((session) => session.training_date))
  );
  return { bodyPartsByDate, trainingDates };
}

export default async function MemberPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createSupabaseServerClient();
  const profile = await getCurrentProfile();

  // 会員情報は画面に表示する項目だけを取得する（全項目を取ると、表示しない住所・電話番号・
  // メールアドレス・生年月日なども画面部品経由でブラウザへ送られてしまうため）。
  // 希望連絡方法はトレーナー用の「ご来店カード」タブでだけ表示するため、トレーナーの場合だけ取得する
  const { data: member, error } =
    profile?.role === "trainer"
      ? await supabase
          .from("members")
          .select(
            "name, member_number, status, joined_date, age_at_join, birth_month, birth_day, referred_by, goal, preferred_contact_method"
          )
          .eq("id", id)
          .single()
      : await supabase
          .from("members")
          .select(
            "name, member_number, status, joined_date, age_at_join, birth_month, birth_day, referred_by, goal"
          )
          .eq("id", id)
          .single();

  const { data: visits } = await supabase
    .from("visit_records")
    .select("visit_date")
    .eq("member_id", id);

  const {
    bodyPartsByDate: trainingBodyPartsByDate,
    trainingDates,
  } = await getTrainingCalendarData(supabase, id);

  // スタッフ専用情報（現在の方針・スタッフ共有）は、トレーナーの場合だけ取得する。
  // 会員本人の閲覧時はそもそも問い合わせを行わないため、
  // 万一コードに不備があってもこの値が会員側の画面に渡ることはない
  // （member_staff_notesのRLSでも会員からの読み取りは許可していない）。
  let staffNotes: string | null = null;
  if (profile?.role === "trainer") {
    const { data: staffNoteRow } = await supabase
      .from("member_staff_notes")
      .select("notes")
      .eq("member_id", id)
      .maybeSingle();
    staffNotes = staffNoteRow?.notes ?? null;
  }

  // 紹介元の会員と紹介実績（93章）。関連付けはトレーナー専用の member_staff_notes.referrer_member_id のため、
  // トレーナーの場合だけ取得する（他の会員の略名を会員本人の画面に出さない）。
  // 略名は毎回 members から読むため、略名を変えても新しい名前で表示される。人数は関連付けから数える
  let referral: { referrer: ReferralMember | null; referred: ReferralMember[] } | null = null;
  if (profile?.role === "trainer") {
    const { data: ownRow, error: ownError } = await supabase
      .from("member_staff_notes")
      .select("referrer_member_id")
      .eq("member_id", id)
      .maybeSingle();
    const { data: referredRows, error: referredError } = await supabase
      .from("member_staff_notes")
      .select("member_id")
      .eq("referrer_member_id", id);
    // 列を追加するSQLの実行前は取得に失敗するので、紹介実績は表示しない
    if (!ownError && !referredError) {
      const ids = [
        ...(ownRow?.referrer_member_id ? [ownRow.referrer_member_id] : []),
        ...(referredRows ?? []).map((r) => r.member_id),
      ];
      const { data: linkedMembers } =
        ids.length > 0
          ? await supabase.from("members").select("id, name, member_number").in("id", ids)
          : { data: [] };
      const byId = new Map((linkedMembers ?? []).map((m) => [m.id, m]));
      referral = {
        referrer: ownRow?.referrer_member_id ? byId.get(ownRow.referrer_member_id) ?? null : null,
        referred: (referredRows ?? [])
          .map((r) => byId.get(r.member_id))
          .filter((m): m is ReferralMember => m !== undefined)
          .sort((a, b) => a.member_number.localeCompare(b.member_number)),
      };
    }
  }

  // 体組成測定の時期のお知らせ（トレーナーの場合だけ）。保存済みの身体測定記録の日付だけを読む。
  // 読み込みに失敗した場合は、誤ったお知らせを出さないよう欄ごと出さない
  // （会員一覧のマークと同じ処理 getMemberMeasurementSchedule を使う）
  const measurementSchedule =
    profile?.role === "trainer"
      ? await getMemberMeasurementSchedule(supabase, id, getTodayInJapan())
      : null;

  // ご来店カードもスタッフ専用情報と同様、トレーナーの場合だけ取得する
  // （visit_cardsのRLSは既にトレーナー専用のため、会員側からは元々取得できない）
  const visitCard =
    profile?.role === "trainer" ? await getVisitCard(supabase, id) : null;

  if (error || !member) {
    return (
      <main className="min-h-screen bg-[#f2efe9] px-4 py-10 font-sans sm:px-5">
        <div className="mx-auto max-w-3xl rounded-2xl bg-white p-6 sm:p-8">
          <h1 className="text-xl font-bold text-gray-900">
            会員情報が見つかりません
          </h1>
          {/* 会員が会員一覧へ戻っても自分のページに戻されるだけなので、トレーナーの場合だけ表示する */}
          {profile?.role === "trainer" && (
            <Link href="/" className="text-[#2563eb]">
              会員一覧へ戻る
            </Link>
          )}
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#f2efe9] px-4 py-3 font-sans sm:px-5 sm:py-5">
      <div className="mx-auto max-w-3xl rounded-2xl bg-white p-4 shadow-[0_4px_20px_rgba(0,0,0,0.08)] sm:p-5">
        {/* 会員は自分のページしか見られず、会員一覧へ戻っても自分のページに戻されるだけなので、
            トレーナーの場合だけ表示する */}
        {profile?.role === "trainer" && (
          <Link
            href="/"
            className="inline-block text-sm text-[#2563eb] no-underline hover:underline"
          >
            ← 会員一覧へ戻る
          </Link>
        )}

        {/* 会員本人のログイン時だけ、トレーナー画面と一目で区別できるよう「会員用」を表示する。
            見た目が崩れないよう、色・形はインラインスタイルで直接指定している */}
        {profile?.role === "member" && (
          <div
            style={{
              display: "inline-block",
              padding: "4px 14px",
              borderRadius: "9999px",
              backgroundColor: "#16a34a",
              color: "white",
              fontSize: "14px",
              fontWeight: "bold",
              letterSpacing: "0.05em",
            }}
          >
            会員用
          </div>
        )}

        <h1 className="mt-1 text-xl font-extrabold text-[#7a2330] sm:mt-2 sm:text-2xl">
          {member.name}
        </h1>

        {/* 来店カレンダーはこのページ内にそのまま表示されるため、
            「来店カレンダー」ボタンは置かない（トレーナー・会員とも3つのボタン） */}
        <div
          className="mt-3 gap-2 sm:gap-3"
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
          }}
        >
          <Link href={`/members/${id}/training-sessions`} className="no-underline">
            <div className={QUICK_ACTION_CARD_CLASS}>トレーニング記録</div>
          </Link>

          <Link href={`/members/${id}/measurements`} className="no-underline">
            <div className={QUICK_ACTION_CARD_CLASS}>身体測定</div>
          </Link>

          <Link href={`/members/${id}/videos`} className="no-underline">
            <div className={QUICK_ACTION_CARD_CLASS}>フォーム確認動画</div>
          </Link>
        </div>

        <MemberProfileTabs
          memberId={id}
          member={member}
          // 入会日・入会時年齢・誕生月日から計算した現在年齢（「45歳」/「未設定」・71章）
          currentAge={formatCurrentAge(member, getTodayInJapan())}
          staffNotes={staffNotes}
          visitCard={visitCard}
          referral={referral}
          canViewStaffTab={profile?.role === "trainer"}
          measurementNotice={
            measurementSchedule ? (
              <MeasurementScheduleNotice schedule={measurementSchedule} />
            ) : null
          }
          editActions={
            profile?.role === "trainer" ? (
              <div className="mt-3 flex flex-wrap items-center gap-4 border-t border-gray-100 pt-2">
                <Link
                  href={`/members/${id}/edit`}
                  className="flex h-10 items-center justify-center rounded-xl border border-[#2563eb] px-4 text-sm font-bold text-[#2563eb] no-underline transition-colors hover:bg-[#eaf1ff]"
                >
                  ✎ 会員情報を編集
                </Link>

                <Link
                  href={`/members/${id}/login-account`}
                  className="flex h-10 items-center justify-center rounded-xl border border-[#2563eb] px-4 text-sm font-bold text-[#2563eb] no-underline transition-colors hover:bg-[#eaf1ff]"
                >
                  ログイン管理
                </Link>

                {/* 会員と関連記録の完全削除（確認画面つき・サーバー側でトレーナー確認。PROJECT_STATUS.md 59章）。
                    通常の退会（記録を残す）とは別。退会は編集画面の「状態＝退会」で行う */}
                <DeleteMemberButton memberId={id} memberName={member.name} />
              </div>
            ) : null
          }
          visitCalendar={
            <div id="visit-calendar" className="mt-2 scroll-mt-2">
              <VisitCalendar
                memberId={id}
                initialVisitDates={(visits ?? []).map((v) => v.visit_date)}
                trainingBodyPartsByDate={trainingBodyPartsByDate}
                trainingDates={trainingDates}
                canManage={profile?.role === "trainer"}
                // トレーナー用・会員用とも、日付とマスを大きく表示する（iPadで見やすく押しやすくするため）
                large
              />
            </div>
          }
        />
      </div>
    </main>
  );
}