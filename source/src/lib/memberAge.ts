// 会員の現在の満年齢の計算（PROJECT_STATUS.md 71章）
// 生まれた年は保存しないため、入会日・入会時年齢・誕生月日（members.birth_month / birth_day）から計算する。
//   1. 入会日の時点で、その年の誕生日を迎えていたかで生まれた年を求める
//   2. その生まれた年と誕生月日から、今日（日本時間）の満年齢を求める
// どれか1つでも未登録なら計算しない（推測で表示しない）。
//
// 2月29日生まれ：年齢計算ニ関スル法律と民法143条により、年齢は誕生日の前日の終了時に加わり、
// 2月29日生まれは平年もうるう年も「2月28日の終了時」に1歳加わる。日付単位の表示では、
// 平年は3月1日、うるう年は2月29日から新しい年齢になる（ふつうの誕生日を当日から新しい年齢で
// 表示するのと同じ扱い）。
// ※ テスト（node --test）から直接読み込めるよう、他のファイルを import しない

const DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

// 誕生月日として正しい組み合わせか（2月は29日まで。生まれた年が無いため2月29日も受け付ける）
export function isValidBirthMonthDay(month: number, day: number): boolean {
  return (
    Number.isInteger(month) &&
    Number.isInteger(day) &&
    month >= 1 &&
    month <= 12 &&
    day >= 1 &&
    day <= DAYS_IN_MONTH[month - 1]
  );
}

// 誕生月日の入力チェック。月・日とも空なら「未登録」（null）として保存する
export function parseBirthMonthDay(
  monthInput: string,
  dayInput: string
):
  | { value: { month: number; day: number } | null; error: null }
  | { value: null; error: string } {
  const monthText = monthInput.trim();
  const dayText = dayInput.trim();

  if (!monthText && !dayText) {
    return { value: null, error: null };
  }
  if (!monthText || !dayText) {
    return { value: null, error: "誕生月日は、月と日の両方を選んでください。" };
  }

  const month = Number(monthText);
  const day = Number(dayText);
  if (!isValidBirthMonthDay(month, day)) {
    return { value: null, error: "誕生月日が正しくありません。" };
  }
  return { value: { month, day }, error: null };
}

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
  if (month < 1 || month > 12 || day < 1 || day > DAYS_IN_MONTH[month - 1]) {
    return null;
  }
  if (month === 2 && day === 29 && !isLeapYear(year)) {
    return null;
  }
  return { year, month, day };
}

// その日までに、その年の誕生日（新しい年齢になる日）を迎えているか
function hasHadBirthdayThisYear(
  date: { year: number; month: number; day: number },
  birthMonth: number,
  birthDay: number
): boolean {
  // 2月29日生まれは、平年は3月1日から新しい年齢（上の説明を参照）
  const [month, day] =
    birthMonth === 2 && birthDay === 29 && !isLeapYear(date.year)
      ? [3, 1]
      : [birthMonth, birthDay];
  return date.month > month || (date.month === month && date.day >= day);
}

export type MemberAgeSource = {
  joined_date: string | null;
  age_at_join: number | null;
  birth_month: number | null;
  birth_day: number | null;
};

// 今日（"YYYY-MM-DD"・日本時間）の満年齢。計算できない場合は null
export function calculateCurrentAge(
  member: MemberAgeSource,
  today: string
): number | null {
  const { joined_date, age_at_join, birth_month, birth_day } = member;
  if (
    joined_date === null ||
    age_at_join === null ||
    birth_month === null ||
    birth_day === null ||
    !Number.isInteger(age_at_join) ||
    age_at_join < 0 ||
    !isValidBirthMonthDay(birth_month, birth_day)
  ) {
    return null;
  }

  const joined = parseIsoDate(joined_date);
  const now = parseIsoDate(today);
  if (!joined || !now) {
    return null;
  }

  const birthYear =
    joined.year -
    age_at_join -
    (hasHadBirthdayThisYear(joined, birth_month, birth_day) ? 0 : 1);
  const age =
    now.year -
    birthYear -
    (hasHadBirthdayThisYear(now, birth_month, birth_day) ? 0 : 1);

  return age >= 0 ? age : null;
}

// 画面表示用：「45歳」または「未設定」
export function formatCurrentAge(member: MemberAgeSource, today: string): string {
  const age = calculateCurrentAge(member, today);
  return age === null ? "未設定" : `${age}歳`;
}
