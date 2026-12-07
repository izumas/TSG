"use client";

import { useState } from "react";
import { getTodayInJapan } from "@/lib/todayInJapan";

// 入会日の入力欄：年・月・日の3つのプルダウンを横一列に並べる（PROJECT_STATUS.md 79章）。
// ご来店カードの「ご来店日」でも同じ部品を使う（82章）。
// iPadのSafariの日付欄（年月の画面と日の画面の2段階）の代わり。
// 値の形は今までどおり "YYYY-MM-DD"（3つそろわないときは ""）
const FIRST_YEAR = 2000;

function daysInMonth(year: number, month: number): number {
  // 翌月の0日＝その月の最終日（うるう年の2月は29日になる）
  return new Date(year, month, 0).getDate();
}

function splitDate(value: string): { year: string; month: string; day: string } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) {
    return { year: "", month: "", day: "" };
  }
  return { year: String(Number(match[1])), month: String(Number(match[2])), day: String(Number(match[3])) };
}

export default function JoinedDateSelect({
  value,
  onChange,
  selectClassName,
  allowEmpty = false,
  ariaLabel = "入会日",
}: {
  value: string;
  onChange: (value: string) => void;
  selectClassName: string;
  // true のとき「-」（未入力）を選べる（会員編集で、入会日が空欄の会員のため）
  allowEmpty?: boolean;
  // 読み上げ用の項目名（ご来店カードの「ご来店日」でも使うため・82章）
  ariaLabel?: string;
}) {
  const [parts, setParts] = useState(() => splitDate(value));
  // 外から値が変わったとき（身体測定でQRコードから測定日が入ったときなど・111章）に、
  // プルダウンの表示を合わせる。自分で選んだ変更（update）は syncedValue も同じ値にするので、
  // 年・月・日の選びかけ（値が "" の間）の表示は消えない
  const [syncedValue, setSyncedValue] = useState(value);
  if (value !== syncedValue) {
    setSyncedValue(value);
    setParts(splitDate(value));
  }

  const currentYear = Number(getTodayInJapan().slice(0, 4));
  const selectedYear = Number(parts.year);
  const firstYear =
    parts.year && selectedYear < FIRST_YEAR ? selectedYear : FIRST_YEAR;
  // 新しい年が上（今年がいちばん上）
  const years = Array.from(
    { length: currentYear - firstYear + 1 },
    (_, i) => currentYear - i
  );
  if (parts.year && selectedYear > currentYear) {
    years.unshift(selectedYear);
  }
  const maxDay =
    parts.year && parts.month ? daysInMonth(selectedYear, Number(parts.month)) : 31;

  function update(next: { year: string; month: string; day: string }) {
    // 年・月を変えてその月に無い日になったら、その月の最終日にする（例：3月31日→2月なら28日か29日）
    if (next.year && next.month && next.day) {
      const max = daysInMonth(Number(next.year), Number(next.month));
      if (Number(next.day) > max) {
        next = { ...next, day: String(max) };
      }
    }
    const nextValue =
      next.year && next.month && next.day
        ? `${next.year}-${next.month.padStart(2, "0")}-${next.day.padStart(2, "0")}`
        : "";
    setParts(next);
    setSyncedValue(nextValue);
    onChange(nextValue);
  }

  // 横並びにするため、共通の入力欄の上余白は外して幅を分け合う
  const selectStyle = { marginTop: 0, minWidth: 0, paddingLeft: "10px", paddingRight: "6px" };

  return (
    <div
      className="mt-1.5"
      style={{
        display: "grid",
        gridTemplateColumns: "minmax(0, 4fr) minmax(0, 3fr) minmax(0, 3fr)",
        columnGap: "8px",
      }}
    >
      <select
        aria-label={`${ariaLabel}の年`}
        value={parts.year}
        onChange={(e) => update({ ...parts, year: e.target.value })}
        className={selectClassName}
        style={selectStyle}
      >
        {(allowEmpty || !parts.year) && <option value="">-</option>}
        {years.map((y) => (
          <option key={y} value={String(y)}>
            {y}年
          </option>
        ))}
      </select>
      <select
        aria-label={`${ariaLabel}の月`}
        value={parts.month}
        onChange={(e) => update({ ...parts, month: e.target.value })}
        className={selectClassName}
        style={selectStyle}
      >
        {(allowEmpty || !parts.month) && <option value="">-</option>}
        {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
          <option key={m} value={String(m)}>
            {m}月
          </option>
        ))}
      </select>
      <select
        aria-label={`${ariaLabel}の日`}
        value={parts.day}
        onChange={(e) => update({ ...parts, day: e.target.value })}
        className={selectClassName}
        style={selectStyle}
      >
        {(allowEmpty || !parts.day) && <option value="">-</option>}
        {Array.from({ length: maxDay }, (_, i) => i + 1).map((d) => (
          <option key={d} value={String(d)}>
            {d}日
          </option>
        ))}
      </select>
    </div>
  );
}
