import {
  formatJapaneseDate,
  formatJapaneseYearMonth,
  MeasurementSchedule,
} from "@/lib/measurementSchedule";

// 会員詳細「基本情報」の体組成測定時期のお知らせ（トレーナー用）。
// 通常（測定時期前）は1行の控えめな表示、測定月・遅れ・未登録のときだけ色を付けて目立たせる
export default function MeasurementScheduleNotice({
  schedule,
}: {
  schedule: MeasurementSchedule;
}) {
  const tone = {
    upcoming: { background: "#f9fafb", border: "#e5e7eb", color: "#374151" },
    due: { background: "#fffbeb", border: "#f59e0b", color: "#92400e" },
    overdue: { background: "#fef2f2", border: "#f87171", color: "#b91c1c" },
    none: { background: "#f9fafb", border: "#d1d5db", color: "#4b5563" },
  }[schedule.status];

  const headline =
    schedule.status === "due"
      ? "今月は体組成測定月です"
      : schedule.status === "overdue"
        ? "体組成測定が遅れています"
        : schedule.status === "none"
          ? "初回の体組成測定が未登録です"
          : null;

  return (
    <div
      style={{
        marginTop: "10px",
        padding: "6px 10px",
        borderRadius: "8px",
        backgroundColor: tone.background,
        border: `1px solid ${tone.border}`,
        borderLeftWidth: "4px",
        color: tone.color,
        fontSize: "15px",
        lineHeight: 1.5,
      }}
    >
      {headline && <div style={{ fontWeight: "bold", fontSize: "16px" }}>{headline}</div>}
      {schedule.lastDate && schedule.nextMonth && (
        <div style={{ display: "flex", flexWrap: "wrap", columnGap: "14px" }}>
          <span>
            <span style={{ color: "#6b7280" }}>体組成測定　前回：</span>
            {formatJapaneseDate(schedule.lastDate)}
          </span>
          <span>
            <span style={{ color: "#6b7280" }}>次回：</span>
            <span style={{ fontWeight: "bold" }}>
              {formatJapaneseYearMonth(schedule.nextMonth)}
            </span>
          </span>
          {schedule.status === "upcoming" && (
            <span style={{ color: "#6b7280" }}>（測定時期前）</span>
          )}
        </div>
      )}
      {schedule.hasFutureRecord && (
        <div style={{ fontSize: "13px", color: "#6b7280" }}>
          ※今日より後の日付の測定記録があります（お知らせには使っていません）。日付をご確認ください。
        </div>
      )}
    </div>
  );
}
