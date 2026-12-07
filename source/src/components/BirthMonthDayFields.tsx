"use client";

import { isValidBirthMonthDay } from "@/lib/memberAge";

// 誕生月日（月・日）の入力欄。生まれた年は入力・保存しない（PROJECT_STATUS 71章）。
// 月と日を横に並べた1つの入力項目。月・日とも「未登録」のままなら空欄として保存し、
// 現在年齢は「未設定」と表示される
const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);
const DAYS = Array.from({ length: 31 }, (_, i) => i + 1);

export default function BirthMonthDayFields({
  month,
  day,
  onMonthChange,
  onDayChange,
  selectClassName,
  labelClassName,
}: {
  month: string;
  day: string;
  onMonthChange: (value: string) => void;
  onDayChange: (value: string) => void;
  selectClassName: string;
  labelClassName: string;
}) {
  // 存在しない日付（例：4月31日・2月30日）は選べないようにする。
  // 先に選んだ側に合わせて、もう一方の合わない選択肢を選べなくする
  const isMonthSelectable = (m: number) =>
    !day || isValidBirthMonthDay(m, Number(day));
  const isDaySelectable = (d: number) =>
    !month || isValidBirthMonthDay(Number(month), d);

  // 横並びにするため、共通の入力欄の上余白は外して幅を分け合う
  const selectStyle = { marginTop: 0, flex: 1, minWidth: 0 };

  return (
    <div role="group" aria-label="誕生月日">
      <span className={labelClassName}>誕生月日（任意・生まれた年は入力しません）</span>
      <div className="mt-1.5 flex items-center gap-2">
        <select
          aria-label="誕生月"
          value={month}
          onChange={(e) => onMonthChange(e.target.value)}
          className={selectClassName}
          style={selectStyle}
        >
          <option value="">-</option>
          {MONTHS.map((m) => (
            <option key={m} value={String(m)} disabled={!isMonthSelectable(m)}>
              {m}
            </option>
          ))}
        </select>
        <span className="shrink-0 text-base text-gray-700">月</span>
        <select
          aria-label="誕生日"
          value={day}
          onChange={(e) => onDayChange(e.target.value)}
          className={selectClassName}
          style={selectStyle}
        >
          <option value="">-</option>
          {DAYS.map((d) => (
            <option key={d} value={String(d)} disabled={!isDaySelectable(d)}>
              {d}
            </option>
          ))}
        </select>
        <span className="shrink-0 text-base text-gray-700">日</span>
      </div>
      <span className="mt-1 block text-xs text-gray-500">
        現在の年齢は、入会日・入会時年齢・誕生月日から自動で計算します。未登録の場合は両方「-」のままにしてください。
      </span>
    </div>
  );
}
