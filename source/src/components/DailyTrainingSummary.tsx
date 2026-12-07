import { DailyTrainingStats } from "@/lib/bodyweightConversion";
import { formatVolume } from "@/lib/trainingVolume";

// 本日の運動量（総トレーニング重量・実施種目数・総セット数）の集計欄
export default function DailyTrainingSummary({
  volume,
  stats,
}: {
  volume: number;
  stats: DailyTrainingStats;
}) {
  return (
    <div
      style={{
        padding: "6px 12px",
        backgroundColor: "#eef2ff",
        border: "1px solid #c7d2fe",
        borderRadius: "8px",
        color: "#3730a3",
      }}
    >
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          columnGap: "16px",
          fontSize: "16px",
          fontWeight: "bold",
        }}
      >
        <span>本日の総トレーニング重量：{formatVolume(volume)} kg</span>
        <span>本日の実施種目数：{stats.exerciseCount} 種目</span>
        <span>本日の総セット数：{stats.setCount} セット</span>
      </div>
      <div style={{ marginTop: "2px", fontSize: "12px", fontWeight: "normal" }}>
        自重種目は参考換算値を含みます
      </div>
    </div>
  );
}
