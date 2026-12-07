// 日本時間（Asia/Tokyo）での今日の日付を "YYYY-MM-DD" 形式で返す。
// new Date().toISOString() はUTC基準のため、日本時間の0時〜9時前に使うと
// 前日の日付になってしまう。端末・サーバーのタイムゾーン設定に関係なく
// 日本の日付を得るため、Intl.DateTimeFormatでタイムゾーンを明示する
// （サーバー描画とクライアント描画で同じ値になり、Hydration Errorも起きない）。
export function getTodayInJapan(): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";

  return `${get("year")}-${get("month")}-${get("day")}`;
}
