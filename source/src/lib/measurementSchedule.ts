// 体組成測定の時期のお知らせ（会員詳細の基本情報・トレーナー用）。
// ジムの決まり：体組成測定は原則3ヶ月に1回。前回の測定日の3ヶ月後の「月」を次回の測定月とする
// （例：2026-07-20 → 2026年10月、2026-11-05 → 2027年2月）。
// 次回の測定月の1日から「測定月」、その月を過ぎても新しい測定が無ければ「遅れ」。
// 保存済みの身体測定記録（body_measurements.measurement_date）をそのまま使い、会員ごとの設定は持たない。
// 今日より後の日付（誤登録など）・日付として正しくない値は「前回の測定」として使わない。
//
// テストから直接読み込むため、このファイルは他のファイルを読み込まない

export const MEASUREMENT_INTERVAL_MONTHS = 3;

export type MeasurementScheduleStatus = "none" | "upcoming" | "due" | "overdue";

export type MeasurementSchedule = {
  status: MeasurementScheduleStatus;
  // 前回の測定日（YYYY-MM-DD）。記録が無ければ null
  lastDate: string | null;
  // 次回の測定月。記録が無ければ null
  nextMonth: { year: number; month: number } | null;
  // 今日より後の日付の記録があるか（お知らせには使わず、確認を促す一言だけ出す）
  hasFutureRecord: boolean;
};

// 実在する日付の「YYYY-MM-DD」だけを通す
function isValidDateString(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [y, m, d] = value.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return (
    date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d
  );
}

// 年・月に何ヶ月か足す（年をまたぐ場合も正しく繰り上げる）
export function addMonthsToYearMonth(
  year: number,
  month: number,
  months: number
): { year: number; month: number } {
  const index = year * 12 + (month - 1) + months;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

// measurementDates：その会員の身体測定記録の日付（順不同）。today：日本時間の今日（YYYY-MM-DD）
export function getMeasurementSchedule(
  measurementDates: readonly unknown[],
  today: string
): MeasurementSchedule {
  const validDates = measurementDates.filter(isValidDateString);
  const pastDates = validDates.filter((date) => date <= today);
  const hasFutureRecord = validDates.some((date) => date > today);

  if (pastDates.length === 0 || !isValidDateString(today)) {
    return { status: "none", lastDate: null, nextMonth: null, hasFutureRecord };
  }

  const lastDate = pastDates.reduce((latest, date) => (date > latest ? date : latest));
  const [lastYear, lastMonth] = lastDate.split("-").map(Number);
  const nextMonth = addMonthsToYearMonth(lastYear, lastMonth, MEASUREMENT_INTERVAL_MONTHS);

  const [todayYear, todayMonth] = today.split("-").map(Number);
  const todayIndex = todayYear * 12 + todayMonth;
  const nextIndex = nextMonth.year * 12 + nextMonth.month;
  const status: MeasurementScheduleStatus =
    todayIndex < nextIndex ? "upcoming" : todayIndex === nextIndex ? "due" : "overdue";

  return { status, lastDate, nextMonth, hasFutureRecord };
}

// 会員一覧の名前の横に出すマークの文字（測定時期前はマークを出さない＝null）
export function measurementMarkLabel(status: MeasurementScheduleStatus): string | null {
  return status === "due"
    ? "今月測定"
    : status === "overdue"
      ? "測定遅れ"
      : status === "none"
        ? "初回未測定"
        : null;
}

// 「2026年7月20日」
export function formatJapaneseDate(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return `${y}年${m}月${d}日`;
}

// 「2026年10月」
export function formatJapaneseYearMonth(value: { year: number; month: number }): string {
  return `${value.year}年${value.month}月`;
}
