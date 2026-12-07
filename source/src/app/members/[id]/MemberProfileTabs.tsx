"use client";

import { useState } from "react";
import Link from "next/link";
import { formatVisitCardList, type VisitCard } from "@/lib/visitCard";
import { groupVisitMotivation, VISIT_PURPOSE_CONFIG } from "@/lib/visitMotivation";
import {
  DESIRED_BODY_PART_ALIASES,
  VISIT_PURPOSE_ALIASES,
  formatReferrerRelation,
  normalizeVisitCardList,
} from "@/lib/visitCardAnswers";
import { MEMBER_NUMBER_FONT_STYLE } from "@/lib/memberNumber";
import { formatStatusWithMembershipYear } from "@/lib/membershipYear";
import { useTodayInJapan } from "@/lib/useTodayInJapan";
import GoalPolicyEditor from "./GoalPolicyEditor";
import { formatReferralRecord, type ReferralMember } from "@/lib/memberReferral";

// 紹介元の会員と紹介実績（93章・トレーナーの場合だけ親から渡される）
type MemberReferral = { referrer: ReferralMember | null; referred: ReferralMember[] };

// 画面に表示する項目だけ（page.tsxでも同じ項目だけを取得する）。
// 希望連絡方法はトレーナー用の「ご来店カード」タブでだけ表示するため、会員本人の閲覧時は取得しない
type MemberProfile = {
  name: string;
  member_number: string;
  status: string;
  joined_date: string | null;
  referred_by: string | null;
  preferred_contact_method?: string | null;
  goal: string | null;
};

// "2025-06-15" のようなISO形式の日付文字列を「2025年6月15日」の表示に変換する
function formatJapaneseDate(dateStr: string): string {
  const [year, month, day] = dateStr.split("-");
  return `${year}年${Number(month)}月${Number(day)}日`;
}

const TAB_BASE_CLASS =
  "flex h-11 items-center justify-center rounded-xl border px-3 sm:px-4 text-xs sm:text-sm font-bold text-center transition-colors";
const TAB_INACTIVE_CLASS = `${TAB_BASE_CLASS} border-gray-100 bg-white text-gray-500 hover:bg-gray-50`;
const TAB_ACTIVE_CLASS = `${TAB_BASE_CLASS} border-[#1d4ed8] bg-[#1d4ed8] text-white shadow-sm`;

// 項目名の列幅を固定（グリッド）にすることで、項目名の左端・値の開始位置が
// 行ごとにずれないようにしている。値が長い（住所など）場合は
// 値側だけが折り返され、列の位置そのものは崩れない。
function InfoRow({ label, value }: { label: string; value: string | null }) {
  if (!value) {
    return null;
  }
  return (
    <div className="grid grid-cols-[6.5rem_1fr] items-baseline gap-x-3 border-b border-gray-100 py-2 last:border-b-0 sm:grid-cols-[7.5rem_1fr]">
      <span className="text-xs text-gray-500 sm:text-sm">{label}</span>
      <span className="break-words text-sm font-semibold text-gray-900 sm:text-base">
        {value}
      </span>
    </div>
  );
}

// 基本情報の1マス（項目名＋値）。未登録の値は「-」と表示し、マス自体は残して
// 各列の位置がずれないようにする
function InfoCell({
  label,
  value,
  valueStyle,
}: {
  label: string;
  value: string | null;
  // 値の文字だけに付ける見た目（会員番号の等幅フォントなど）
  valueStyle?: React.CSSProperties;
}) {
  return (
    <div
      style={{
        display: "flex",
        // マスが狭くて値を横に置けないときは、項目名と値を上下2段にする
        flexWrap: "wrap",
        alignItems: "baseline",
        columnGap: "8px",
        minWidth: 0,
      }}
    >
      {/* 項目名の幅を最低4文字分にし、同じ列の値の書き始めを行ごとにそろえる
          （「会員番号」「現在年齢」は4文字、「略名」「状態」は2文字のため）。
          5文字以上の項目名は、値に重ならないよう幅を広げる */}
      <span
        className="text-xs text-gray-500 sm:text-sm"
        style={{ whiteSpace: "nowrap", minWidth: "4.5em", flexShrink: 0 }}
      >
        {label}
      </span>
      {/* 6文字分の空きがあれば項目名の横に置き、長い値はその中で折り返す */}
      <span
        className="text-sm font-semibold text-gray-900 sm:text-base"
        style={{
          flex: "1 1 6em",
          minWidth: 0,
          overflowWrap: "anywhere",
          ...valueStyle,
        }}
      >
        {value || "-"}
      </span>
    </div>
  );
}

// 基本情報（トレーナー用・会員用で共通）。画面の横幅を使った3列の均等なグリッドで、
// 同じ項目を常に同じ位置に表示する。空いたマスは空欄のまま残し、列の開始位置をそろえる。
// 崩れないよう配置はインラインスタイルで指定する
//   1行目：会員番号 ／ 入会日 ／ 状態（在籍なら「在籍○年生」・77章）
//   2行目：略名 ／ 現在年齢 ／ 紹介者
//   3行目：紹介実績（トレーナーだけ・93章）
//   （性別は2026-11-01から表示しない・70章。現在年齢は71章。フリガナは2026-11-04から表示しない・80章）
// 3列は同じ幅（1fr）で、外側の余白はパネルの内側余白（左右同じ）だけにして左右を均等にする
function BasicInfoGrid({
  member,
  currentAge,
  referral,
}: {
  member: MemberProfile;
  currentAge: string;
  referral?: MemberReferral | null;
}) {
  // 画面を開いたまま日付が変わっても、在籍年数が最新になる
  const today = useTodayInJapan();

  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
        columnGap: "16px",
        rowGap: "8px",
      }}
    >
      <InfoCell
        label="会員番号"
        value={member.member_number}
        valueStyle={MEMBER_NUMBER_FONT_STYLE}
      />
      <InfoCell
        label="入会日"
        value={
          member.joined_date ? formatJapaneseDate(member.joined_date) : null
        }
      />
      {/* 「在籍」なら「在籍2年生」のように年数を付けて表示（保存されている値は変えない・77章） */}
      <InfoCell
        label="状態"
        value={formatStatusWithMembershipYear(member.status, member.joined_date, today)}
      />

      <InfoCell label="略名" value={member.name} />
      <InfoCell label="現在年齢" value={currentAge} />
      {/* 紹介元の会員が指定されていればその会員の今の略名、無ければ今までの紹介者（members.referred_by） */}
      <InfoCell label="紹介者" value={referral?.referrer?.name ?? member.referred_by} />

      {referral && (
        <div style={{ gridColumn: "1 / -1" }}>
          <InfoCell label="紹介実績" value={formatReferralRecord(referral.referred)} />
        </div>
      )}
    </div>
  );
}

// 会員詳細画面のプロフィール表示（基本情報／目的・目標／現在の方針・スタッフ共有）。
// 「現在の方針・スタッフ共有」タブは、canViewStaffTabがtrueの場合（トレーナー）だけ表示する。
// staffNotesはトレーナーの場合のみサーバー側で取得され渡される値で、
// 会員本人の閲覧時はそもそもこのコンポーネントに値が渡らない（親でフェッチ自体を行わない）。
export default function MemberProfileTabs({
  memberId,
  member,
  currentAge,
  staffNotes,
  visitCard,
  canViewStaffTab,
  editActions,
  visitCalendar,
  referral,
  measurementNotice,
}: {
  // 体組成測定の時期のお知らせ（トレーナーの場合だけ親から渡される）。「基本情報」タブの項目の下に出す
  measurementNotice?: React.ReactNode;
  // 紹介元の会員と紹介実績（93章）。会員本人の閲覧時・SQLの実行前は null
  referral?: MemberReferral | null;
  memberId: string;
  member: MemberProfile;
  // 「45歳」または「未設定」（page.tsxで計算済み）
  currentAge: string;
  staffNotes: string | null;
  // ご来店カードもスタッフ専用情報と同様、トレーナーの場合のみ親から渡される
  // （会員本人の閲覧時はnullのまま、そもそも問い合わせ自体を親側で行わない）
  visitCard: VisitCard | null;
  canViewStaffTab: boolean;
  // 会員情報の編集・削除（トレーナーの場合のみ親から渡される）。
  // タブの内容に関わらず常に表示するため、タブ内容パネルの直後に描画する。
  editActions?: React.ReactNode;
  // 来店カレンダー。「基本情報」タブを表示している時だけ描画し、
  // 他のタブでは要素自体を描画しないことで余白が残らないようにする。
  visitCalendar: React.ReactNode;
}) {
  const [activeTab, setActiveTab] = useState<
    "basic" | "goalPolicy" | "visitCard"
  >("basic");

  return (
    <div className="mt-3">
      <div className="flex flex-wrap gap-2 sm:gap-2.5">
        <button
          type="button"
          onClick={() => setActiveTab("basic")}
          className={activeTab === "basic" ? TAB_ACTIVE_CLASS : TAB_INACTIVE_CLASS}
        >
          基本情報
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("goalPolicy")}
          className={
            activeTab === "goalPolicy" ? TAB_ACTIVE_CLASS : TAB_INACTIVE_CLASS
          }
        >
          {/* 会員本人には「方針」（スタッフ専用）を表示しないため、タブ名からも外す */}
          {canViewStaffTab ? "目的・目標・方針" : "目的・目標"}
        </button>
        {canViewStaffTab && (
          <button
            type="button"
            onClick={() => setActiveTab("visitCard")}
            className={
              activeTab === "visitCard" ? TAB_ACTIVE_CLASS : TAB_INACTIVE_CLASS
            }
          >
            ご来店カード
          </button>
        )}
      </div>

      <div className="mt-2 rounded-xl border border-gray-100 bg-gray-50/60 p-4 sm:p-5">
        {/* 基本情報：トレーナー用・会員用とも同じ項目を同じ位置に表示する */}
        {activeTab === "basic" && (
          <>
            <BasicInfoGrid member={member} currentAge={currentAge} referral={referral} />
            {measurementNotice}
          </>
        )}

        {/* トレーナー：その場で入力・保存できる（81章）。タブを切り替えても入力途中の文字が
            消えないよう、描画したまま見えなくするだけにしている */}
        {canViewStaffTab && (
          <div style={{ display: activeTab === "goalPolicy" ? "block" : "none" }}>
            <GoalPolicyEditor
              memberId={memberId}
              initialGoal={member.goal}
              initialStaffNotes={staffNotes}
            />
          </div>
        )}

        {/* 会員本人：目的・目標の閲覧だけ（会員はDBの規則でも書き込めない） */}
        {activeTab === "goalPolicy" && !canViewStaffTab && (
          <div>
            <div className="text-xs font-bold text-gray-500 sm:text-sm">
              目的・目標
            </div>
            <div className="mt-2">
              {member.goal ? (
                <div className="whitespace-pre-wrap text-sm text-gray-800 sm:text-base">
                  {member.goal}
                </div>
              ) : (
                <div className="text-sm text-gray-500 sm:text-base">
                  まだ目的・目標は登録されていません。
                </div>
              )}
            </div>
            {/* 「現在の方針・スタッフ共有」は、会員本人の閲覧時は描画しない（DOMにも出ない）。
                staffNotesも親（page.tsx）側でトレーナーの場合のみ取得されるため、会員の場合はnull */}
          </div>
        )}

        {activeTab === "visitCard" && canViewStaffTab && (
          <div>
            {visitCard ? (
              <div className="[&>div]:py-1">
                <InfoRow
                  label="ご来店日"
                  value={
                    visitCard.visit_date
                      ? formatJapaneseDate(visitCard.visit_date)
                      : null
                  }
                />
                <InfoRow label="職業" value={visitCard.occupation} />
                <InfoRow
                  label="来店動機"
                  value={formatVisitCardList(
                    // 「体形変化（痩身）」「体形変化（肥身）」は「体形変化（痩身・肥身）」にまとめて表示（83章）
                    groupVisitMotivation(visitCard.visit_motivation),
                    visitCard.visit_motivation_other
                  )}
                />
                <InfoRow
                  label="来店目的"
                  value={formatVisitCardList(
                    // 名前を変えた選択肢の以前の保存値は今の名前で表示（86章）
                    // 「未病対策（認知症予防）」などは「未病対策（認知症予防・健康維持）」にまとめる（87章）
                    groupVisitMotivation(
                      normalizeVisitCardList(visitCard.visit_purpose, VISIT_PURPOSE_ALIASES),
                      VISIT_PURPOSE_CONFIG
                    ),
                    visitCard.visit_purpose_other
                  )}
                />
                <InfoRow
                  label="希望部位"
                  value={formatVisitCardList(
                    normalizeVisitCardList(
                      visitCard.desired_body_parts,
                      DESIRED_BODY_PART_ALIASES
                    ),
                    visitCard.desired_body_parts_other
                  )}
                />
                <InfoRow
                  label="希望プラン"
                  value={formatVisitCardList(visitCard.desired_plan, null)}
                />
                <InfoRow
                  label="きっかけ"
                  value={formatVisitCardList(
                    visitCard.referral_source,
                    visitCard.referral_source_other
                  )}
                />
                <InfoRow
                  label="紹介者"
                  value={formatReferrerRelation(
                    visitCard.referrer_relation,
                    visitCard.referrer_relation_other
                  )}
                />
                <InfoRow label="紹介者名" value={member.referred_by} />
                <InfoRow
                  label="トレーナーとの連絡方法"
                  value={formatVisitCardList(
                    visitCard.trainer_contact_methods ?? null,
                    visitCard.trainer_contact_method_other ?? null
                  )}
                />
                <InfoRow
                  label="希望連絡方法"
                  value={member.preferred_contact_method ?? null}
                />

                <Link
                  href={`/members/${memberId}/visit-card/edit`}
                  className="mt-2 inline-flex h-10 items-center justify-center rounded-xl border border-[#2563eb] px-4 text-sm font-bold text-[#2563eb] no-underline transition-colors hover:bg-[#eaf1ff]"
                >
                  ✎ ご来店カードを編集
                </Link>
              </div>
            ) : (
              <div>
                <div className="text-sm text-gray-500 sm:text-base">
                  ご来店カードはまだ入力されていません。
                </div>
                <Link
                  href={`/members/${memberId}/visit-card/edit`}
                  className="mt-2 inline-flex h-10 items-center justify-center rounded-xl border border-[#2563eb] px-4 text-sm font-bold text-[#2563eb] no-underline transition-colors hover:bg-[#eaf1ff]"
                >
                  ＋ ご来店カードを入力
                </Link>
              </div>
            )}
          </div>
        )}
      </div>

      {editActions}
      {activeTab === "basic" && visitCalendar}
    </div>
  );
}
