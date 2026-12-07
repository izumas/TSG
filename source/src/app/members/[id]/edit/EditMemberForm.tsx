"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import BackToMemberListLink from "@/components/BackToMemberListLink";
import { parseAgeAtJoin } from "@/lib/ageAtJoin";
import { parseBirthMonthDay } from "@/lib/memberAge";
import BirthMonthDayFields from "@/components/BirthMonthDayFields";
import { hiraganaToKatakana } from "@/lib/katakana";
import JoinedDateSelect from "@/components/JoinedDateSelect";
import {
  DUPLICATE_MEMBER_NUMBER_MESSAGE,
  isDuplicateMemberNumberError,
  MEMBER_NUMBER_FONT_STYLE,
} from "@/lib/memberNumber";
const supabase = createSupabaseBrowserClient();

const inputClass =
  "mt-1.5 block h-11 min-h-0 w-full appearance-none rounded-xl border border-gray-200 bg-white px-4 py-0 text-base leading-none text-gray-900 placeholder:text-gray-500 focus:border-[#2563eb] focus:outline-none focus:ring-2 focus:ring-[#2563eb]/20";
const textareaClass =
  "mt-1.5 block w-full rounded-xl border border-gray-200 bg-white px-4 py-3 text-base text-gray-900 placeholder:text-gray-500 focus:border-[#2563eb] focus:outline-none focus:ring-2 focus:ring-[#2563eb]/20";
const labelClass = "block text-xs font-bold text-gray-500 sm:text-sm";
const sectionHeadingClass =
  "mt-2 border-t border-gray-100 pt-5 text-sm font-bold text-gray-500 sm:text-base";

// 個人情報最小化（PROJECT_STATUS 19章・2026-11-01）：編集・保存するのは下の項目だけ。
// フリガナ・性別・職業・住所・緊急連絡先・紹介者・希望連絡方法などは画面に出さず、更新もしない
// （DBに残っている既存の値には触れない）。誕生月日は月・日だけ（生まれた年は保存しない・71章）
type Member = {
  id: string;
  member_number: string;
  name: string;
  status: string;
  age_at_join: number | null;
  joined_date: string | null;
  birth_month: number | null;
  birth_day: number | null;
  goal: string | null;
};

export default function EditMemberForm({
  member,
  initialStaffNotes,
  canEditStaffNotes,
}: {
  member: Member;
  // スタッフ専用「現在の方針・スタッフ共有」の現在値。トレーナー以外の場合はnull（そもそも取得されない）
  initialStaffNotes: string | null;
  // trueのときだけ、スタッフ専用欄を画面に表示・保存する
  canEditStaffNotes: boolean;
}) {
  const router = useRouter();

  const [memberNumber, setMemberNumber] = useState(member.member_number);
  const [name, setName] = useState(member.name);
  const [status, setStatus] = useState(member.status);
  const [ageAtJoin, setAgeAtJoin] = useState(
    member.age_at_join !== null ? String(member.age_at_join) : ""
  );
  const [joinedDate, setJoinedDate] = useState(member.joined_date ?? "");
  const [birthMonth, setBirthMonth] = useState(
    member.birth_month !== null ? String(member.birth_month) : ""
  );
  const [birthDay, setBirthDay] = useState(
    member.birth_day !== null ? String(member.birth_day) : ""
  );
  const [goal, setGoal] = useState(member.goal ?? "");
  const [staffNotes, setStaffNotes] = useState(initialStaffNotes ?? "");

  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (!memberNumber || !name) {
      setMessage("会員番号と略名を入力してください。");
      return;
    }

    const parsedAgeAtJoin = parseAgeAtJoin(ageAtJoin);
    if (parsedAgeAtJoin.error !== null) {
      setMessage(parsedAgeAtJoin.error);
      return;
    }

    const parsedBirthMonthDay = parseBirthMonthDay(birthMonth, birthDay);
    if (parsedBirthMonthDay.error !== null) {
      setMessage(parsedBirthMonthDay.error);
      return;
    }

    setSaving(true);
    setMessage("");

    try {
      const { error: membersError } = await supabase
        .from("members")
        .update({
          member_number: memberNumber,
          // 確定前のまま「保存」を押した場合に備えて、保存時にもカタカナにそろえる
          name: hiraganaToKatakana(name),
          status,
          age_at_join: parsedAgeAtJoin.value,
          joined_date: joinedDate || null,
          birth_month: parsedBirthMonthDay.value?.month ?? null,
          birth_day: parsedBirthMonthDay.value?.day ?? null,
          goal: goal || null,
        })
        .eq("id", member.id);

      // 会員番号が他の会員と重なっている（DBの一意制約）
      if (isDuplicateMemberNumberError(membersError)) {
        setMessage(DUPLICATE_MEMBER_NUMBER_MESSAGE);
        return;
      }
      if (membersError) {
        // 原因調査のため、Supabaseのエラー詳細をconsoleに出す（画面には日本語の固定文のみ表示）
        console.error("[members update error]", {
          message: membersError.message,
          code: membersError.code,
          details: membersError.details,
          hint: membersError.hint,
        });
        throw new Error(
          `members保存失敗: ${membersError.message}` +
            (membersError.code ? ` / code: ${membersError.code}` : "") +
            (membersError.details ? ` / details: ${membersError.details}` : "") +
            (membersError.hint ? ` / hint: ${membersError.hint}` : "")
        );
      }

      // スタッフ専用の「現在の方針・スタッフ共有」はmembersとは別テーブルのため、
      // トレーナーの場合だけ別途保存する（会員側はこの欄自体が画面に存在しない）
      if (canEditStaffNotes) {
        const { error: staffNotesError } = await supabase
          .from("member_staff_notes")
          .upsert(
            {
              member_id: member.id,
              notes: staffNotes || null,
              updated_at: new Date().toISOString(),
            },
            { onConflict: "member_id" }
          );

        if (staffNotesError) {
          console.error("[member_staff_notes upsert error]", {
            message: staffNotesError.message,
            code: staffNotesError.code,
            details: staffNotesError.details,
            hint: staffNotesError.hint,
          });
          throw new Error(
            `現在の方針・スタッフ共有の保存失敗: ${staffNotesError.message}` +
              (staffNotesError.code ? ` / code: ${staffNotesError.code}` : "") +
              (staffNotesError.details
                ? ` / details: ${staffNotesError.details}`
                : "") +
              (staffNotesError.hint ? ` / hint: ${staffNotesError.hint}` : "")
          );
        }
      }

      router.push(`/members/${member.id}`);
      router.refresh();
    } catch (err) {
      // 英語のエラー内容は画面に出さずconsoleにだけ残す
      console.error(err);
      setMessage("保存できませんでした。時間をおいて再度お試しください。");
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#f2efe9] px-4 py-6 font-sans sm:px-5 sm:py-10">
      <div className="mx-auto max-w-3xl rounded-2xl bg-white p-5 shadow-[0_4px_20px_rgba(0,0,0,0.08)] sm:p-6">
        <a
          href={`/members/${member.id}`}
          className="inline-block text-sm text-[#2563eb] no-underline hover:underline"
        >
          ← 会員詳細へ戻る
        </a>
        {/* この画面はトレーナー専用（edit/page.tsxでリダイレクト済み） */}
        <BackToMemberListLink />

        <h1 className="mt-3 text-xl font-extrabold text-gray-900 sm:text-2xl">
          会員情報の編集
        </h1>

        <form onSubmit={handleSubmit} className="mt-5 grid gap-4">
          <label>
            <span className={labelClass}>会員番号</span>
            <input
              type="text"
              value={memberNumber}
              onChange={(e) => setMemberNumber(e.target.value)}
              className={inputClass}
              style={MEMBER_NUMBER_FONT_STYLE}
            />
          </label>

          <label>
            <span className={labelClass}>略名</span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              // ひらがなはカタカナに変える（78章）。日本語入力の途中では変えず、
              // 変換の確定後か、欄から離れたときに変える
              onCompositionEnd={(e) => setName(hiraganaToKatakana(e.currentTarget.value))}
              onBlur={(e) => setName(hiraganaToKatakana(e.currentTarget.value))}
              placeholder="例：ヤマダT"
              className={inputClass}
            />
            <span className="mt-1 block text-xs text-gray-500">
              フルネームは入力せず、ジム内で本人と分かる短い呼び名を入力してください。ひらがなで入力すると、カタカナに変わります。
            </span>
          </label>

          <label>
            <span className={labelClass}>状態</span>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className={inputClass}
            >
              <option value="在籍">在籍</option>
              <option value="休会">休会</option>
              <option value="退会">退会</option>
            </select>
          </label>

          <label>
            <span className={labelClass}>入会時年齢（必須）</span>
            <input
              type="number"
              inputMode="numeric"
              min={0}
              max={120}
              step={1}
              value={ageAtJoin}
              onChange={(e) => setAgeAtJoin(e.target.value)}
              placeholder="例：45"
              className={inputClass}
            />
          </label>

          {/* 年・月・日を横一列のプルダウンで選ぶ（79章）。入会日が空欄の会員のため「-」も選べる */}
          <div role="group" aria-label="入会日">
            <span className={labelClass}>入会日</span>
            <JoinedDateSelect
              value={joinedDate}
              onChange={setJoinedDate}
              selectClassName={inputClass}
              allowEmpty
            />
          </div>

          <BirthMonthDayFields
            month={birthMonth}
            day={birthDay}
            onMonthChange={setBirthMonth}
            onDayChange={setBirthDay}
            selectClassName={inputClass}
            labelClassName={labelClass}
          />

          <div className={sectionHeadingClass}>
            目的・目標（会員本人にも表示されます）
          </div>

          <label>
            <span className={labelClass}>目的・目標</span>
            <textarea
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              rows={3}
              className={textareaClass}
            />
          </label>

          {canEditStaffNotes && (
            <>
              <div className={sectionHeadingClass}>
                現在の方針・スタッフ共有
                <span className="mt-1 block text-xs font-normal text-red-700">
                  ※この内容は会員本人には表示されません（スタッフ専用）。
                </span>
              </div>

              <label>
                <span className={labelClass}>現在の方針・スタッフ共有</span>
                <textarea
                  value={staffNotes}
                  onChange={(e) => setStaffNotes(e.target.value)}
                  rows={4}
                  placeholder="スタッフ間の申し送り、注意事項、今後のトレーニング方針など"
                  className={textareaClass}
                />
              </label>
            </>
          )}

          {message && (
            <div className="text-sm font-medium text-red-700">{message}</div>
          )}

          <button
            type="submit"
            disabled={saving}
            className="mt-1 flex h-12 w-full items-center justify-center rounded-xl bg-[#2563eb] text-base font-bold text-white transition-colors hover:bg-[#1d4ed8] disabled:cursor-default disabled:opacity-60"
          >
            {saving ? "保存中..." : "保存"}
          </button>
        </form>
      </div>
    </main>
  );
}
