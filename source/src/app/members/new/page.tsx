"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { parseAgeAtJoin } from "@/lib/ageAtJoin";
import { getTodayInJapan } from "@/lib/todayInJapan";
import { parseBirthMonthDay } from "@/lib/memberAge";
import BirthMonthDayFields from "@/components/BirthMonthDayFields";
import { formatStatusWithMembershipYear } from "@/lib/membershipYear";
import { useTodayInJapan } from "@/lib/useTodayInJapan";
import { hiraganaToKatakana } from "@/lib/katakana";
import JoinedDateSelect from "@/components/JoinedDateSelect";
import {
  DUPLICATE_MEMBER_NUMBER_MESSAGE,
  isDuplicateMemberNumberError,
  MEMBER_NUMBER_FONT_STYLE,
  memberNumberPrefix,
  nextMemberNumber,
} from "@/lib/memberNumber";

//const supabase = createSupabaseBrowserClient();

// 入会日から次の会員番号（YYMMDD-NN）を作る。読み込めなければ null（空欄のまま手入力してもらう）
async function fetchNextMemberNumber(joinedDate: string): Promise<string | null> {
  const prefix = memberNumberPrefix(joinedDate);
  if (!prefix) {
    return null;
  }
  const supabase = createSupabaseBrowserClient();
  const { data, error } = await supabase
    .from("members")
    .select("member_number")
    .like("member_number", `${prefix}-%`);
  if (error || !data) {
    console.error(error);
    return null;
  }
  return nextMemberNumber(
    prefix,
    data.map((row) => String(row.member_number))
  );
}

export default function NewMemberPage() {
  const router = useRouter();

  // 個人情報最小化（PROJECT_STATUS 19章・2026-11-01）：略名・入会時年齢だけを保存する。
  // フルネーム・フリガナ・生年月日・住所・電話番号・性別・職業・メールアドレスは入力・保存しない。
  // 誕生月日は月・日だけ（生まれた年は保存しない・71章）
  const [name, setName] = useState("");
  const [status, setStatus] = useState("在籍");
  const [ageAtJoin, setAgeAtJoin] = useState("");
  // 初期値は日本時間の今日（UTC基準だと朝9時前に前日になるため）。過去の日付も選べる
  const [joinedDate, setJoinedDate] = useState(() => getTodayInJapan());
  const [birthMonth, setBirthMonth] = useState("");
  const [birthDay, setBirthDay] = useState("");
  // 在籍年数の計算に使う今日（画面を開いたまま日付が変わっても更新される）
  const today = useTodayInJapan();

  // 会員番号（73章）：入会日から自動発番した番号（autoNumber）を表示する。
  // トレーナーが手で直したら manualNumber に入れ、入会日を変えても上書きしない（null＝自動のまま）
  const [autoNumber, setAutoNumber] = useState<{
    joinedDate: string;
    number: string | null;
  } | null>(null);
  const [manualNumber, setManualNumber] = useState<string | null>(null);
  // 他の端末で同じ番号が先に登録されたときに、自動の番号を振り直すためのきっかけ
  const [numberingKey, setNumberingKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    fetchNextMemberNumber(joinedDate).then((number) => {
      if (!cancelled) {
        setAutoNumber({ joinedDate, number });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [joinedDate, numberingKey]);

  const isManualNumber = manualNumber !== null;
  const isNumbering = !isManualNumber && autoNumber?.joinedDate !== joinedDate;
  const memberNumber = isManualNumber
    ? manualNumber
    : isNumbering
      ? ""
      : (autoNumber?.number ?? "");

  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  // 会員番号の重複：手で直した番号ならそのまま知らせる。自動の番号なら振り直して確認してもらう
  function handleDuplicateMemberNumber() {
    if (isManualNumber) {
      setMessage(DUPLICATE_MEMBER_NUMBER_MESSAGE);
    } else {
      setNumberingKey((key) => key + 1);
      setMessage(
        "この会員番号は先に登録されたため、番号を振り直しました。会員番号を確認して、もう一度「登録」を押してください。"
      );
    }
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    const trimmedMemberNumber = memberNumber.trim();
    if (isNumbering) {
      setMessage("会員番号を作成中です。少し待ってから、もう一度「登録」を押してください。");
      return;
    }
    if (!trimmedMemberNumber || !name || !joinedDate) {
      setMessage("会員番号・略名・入会日を入力してください。");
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

    const supabase = createSupabaseBrowserClient();

    setSaving(true);
    setMessage("");

    try {
      // 既存の会員との重複を先に確かめる（同時に登録された場合は、DBの一意制約で下のエラーになる）
      const { data: existing, error: existingError } = await supabase
        .from("members")
        .select("id")
        .eq("member_number", trimmedMemberNumber)
        .limit(1);
      if (existingError) {
        throw existingError;
      }
      if (existing.length > 0) {
        handleDuplicateMemberNumber();
        return;
      }

      const { data, error } = await supabase
        .from("members")
        .insert({
          member_number: trimmedMemberNumber,
          // 確定前のまま「登録」を押した場合に備えて、保存時にもカタカナにそろえる
          name: hiraganaToKatakana(name),
          status,
          age_at_join: parsedAgeAtJoin.value,
          joined_date: joinedDate,
          birth_month: parsedBirthMonthDay.value?.month ?? null,
          birth_day: parsedBirthMonthDay.value?.day ?? null,
        })
        .select()
        .single();

      if (isDuplicateMemberNumberError(error)) {
        handleDuplicateMemberNumber();
        return;
      }
      if (error || !data) {
        throw error ?? new Error("会員の登録に失敗しました。");
      }

      router.push(`/members/${data.id}`);
      router.refresh();
    } catch (err) {
      // 英語のエラー内容は画面に出さずconsoleにだけ残す
      console.error(err);
      setMessage("登録できませんでした。時間をおいて再度お試しください。");
    } finally {
      setSaving(false);
    }
  }

  const inputClass =
    "mt-1.5 block h-12 w-full rounded-xl border border-gray-200 bg-white px-4 text-base text-gray-900 placeholder:text-gray-500 focus:border-[#2563eb] focus:outline-none focus:ring-2 focus:ring-[#2563eb]/20";
  const labelClass = "block text-xs font-bold text-gray-500 sm:text-sm";

  return (
    <main className="min-h-screen bg-[#f2efe9] px-4 py-6 font-sans sm:px-5 sm:py-10">
      <div className="mx-auto max-w-3xl rounded-2xl bg-white p-5 shadow-[0_4px_20px_rgba(0,0,0,0.08)] sm:p-6">
        <Link
          href="/"
          className="inline-block text-sm text-[#2563eb] no-underline hover:underline"
        >
          ← 会員一覧へ戻る
        </Link>

        <h1 className="mt-3 text-xl font-extrabold text-gray-900 sm:text-2xl">
          新規会員登録
        </h1>

        <form onSubmit={handleSubmit} className="mt-5 grid gap-4">
          {/* 並び順（2026-11-04 ユーザーの指示）：入会日 → 会員番号・状態（横並び） → 略名 → 入会時年齢 → 誕生月日 */}
          {/* 年・月・日を横一列のプルダウンで選ぶ（79章）。変えると会員番号・在籍年数も自動で変わる */}
          <div role="group" aria-label="入会日">
            <span className={labelClass}>入会日</span>
            <JoinedDateSelect
              value={joinedDate}
              onChange={setJoinedDate}
              selectClassName={inputClass}
            />
          </div>

          <div>
            {/* 会員番号（約75％）と状態（約25％）を同じ行に。古いiPadのSafariでも崩れないようインラインで指定 */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "minmax(0, 3fr) minmax(0, 1fr)",
                columnGap: "12px",
                alignItems: "end",
              }}
            >
              <label style={{ minWidth: 0 }}>
                <span className={labelClass}>会員番号（入会日から自動で作成）</span>
                <input
                  type="text"
                  value={memberNumber}
                  onChange={(e) => setManualNumber(e.target.value)}
                  placeholder={isNumbering ? "作成中..." : "例：240315-01"}
                  className={inputClass}
                  style={MEMBER_NUMBER_FONT_STYLE}
                />
              </label>

              <label style={{ minWidth: 0 }}>
                <span className={labelClass}>状態</span>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  className={inputClass}
                  // 幅が狭いため、左右の余白を少し詰めて「在籍」などが切れないようにする
                  style={{ paddingLeft: "12px", paddingRight: "8px" }}
                >
                  {/* 表示だけ「在籍1年生」など入会日からの年数にする。保存する値は「在籍」のまま（77章） */}
                  <option value="在籍">
                    {formatStatusWithMembershipYear("在籍", joinedDate, today)}
                  </option>
                  <option value="休会">休会</option>
                  <option value="退会">退会</option>
                </select>
              </label>
            </div>
            <span className="mt-1 block text-xs text-gray-500">
              {isManualNumber
                ? "手で修正した番号です。入会日を変えてもこの番号のままです。"
                : "入会日の年月日と、同じ日の連番です（例：240315-01）。必要なら手で修正できます。"}
            </span>
            {isManualNumber && (
              <button
                type="button"
                onClick={() => setManualNumber(null)}
                className="mt-1 text-sm text-[#2563eb] underline"
              >
                自動の番号に戻す
              </button>
            )}
          </div>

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

          <BirthMonthDayFields
            month={birthMonth}
            day={birthDay}
            onMonthChange={setBirthMonth}
            onDayChange={setBirthDay}
            selectClassName={inputClass}
            labelClassName={labelClass}
          />

          {message && (
            <div className="text-sm font-medium text-red-700">{message}</div>
          )}

          <button
            type="submit"
            disabled={saving}
            className="mt-1 flex h-12 w-full items-center justify-center rounded-xl bg-[#2563eb] text-base font-bold text-white transition-colors hover:bg-[#1d4ed8] disabled:cursor-default disabled:opacity-60"
          >
            {saving ? "登録中..." : "登録"}
          </button>
        </form>
      </div>
    </main>
  );
}
