// 在籍年数「在籍○年生」の計算（PROJECT_STATUS.md 76章）。DBには保存せず、入会日と今日から毎回計算する。
// 入会日当日から1年生、翌年の入会記念日から2年生、その翌年の記念日から3年生…
// 2月29日入会：うるう年でない年は3月1日を記念日とする（memberAge.ts の誕生日の扱いと同じ）
// ※ テスト（node --test）から直接読み込めるよう、他のファイルを import しない

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function parseIsoDate(value: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const daysInMonth = [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth[month - 1]) {
    return null;
  }
  return { year, month, day };
}

// 何年生か（1以上）。入会日が無い・形が正しくない・まだ入会日前なら null
export function calculateMembershipYear(
  joinedDate: string | null,
  today: string
): number | null {
  if (!joinedDate) {
    return null;
  }
  const joined = parseIsoDate(joinedDate);
  const now = parseIsoDate(today);
  if (!joined || !now) {
    return null;
  }

  // 今年の入会記念日（2月29日入会で平年なら3月1日）
  const [month, day] =
    joined.month === 2 && joined.day === 29 && !isLeapYear(now.year)
      ? [3, 1]
      : [joined.month, joined.day];
  const hadAnniversary = now.month > month || (now.month === month && now.day >= day);
  const years = now.year - joined.year - (hadAnniversary ? 0 : 1);

  return years >= 0 ? years + 1 : null;
}

// 状態の表示用（77章）：状態が「在籍」なら「在籍2年生」のように年数を付ける。
// 休会・退会、入会日が無い・未来の場合は、保存されている状態の文字をそのまま返す（保存する値は変えない）
export function formatStatusWithMembershipYear(
  status: string,
  joinedDate: string | null,
  today: string
): string {
  if (status !== "在籍") {
    return status;
  }
  const year = calculateMembershipYear(joinedDate, today);
  return year === null ? status : `在籍${year}年生`;
}

// 画面表示用：「在籍2年生」。入会日が無ければ「未設定」、入会日が未来なら「入会前」
export function formatMembershipYear(joinedDate: string | null, today: string): string {
  if (!joinedDate || !parseIsoDate(joinedDate)) {
    return "未設定";
  }
  const year = calculateMembershipYear(joinedDate, today);
  return year === null ? "入会前" : `在籍${year}年生`;
}
