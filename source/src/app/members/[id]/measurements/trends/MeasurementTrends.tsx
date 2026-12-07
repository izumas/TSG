"use client";

import { useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { roundToOneDecimal } from "@/lib/bodyMetrics";
import {
  actualAxis,
  formatChangeAmount,
  formatChangePercent,
  relativeAxis,
  summarizeTrend,
  toRelativeSeries,
  type ActualAxisRule,
  type TrendPoint,
} from "@/lib/measurementTrends";

type MeasurementRecord = {
  measurement_date: string;
  weight: number | null;
  height: number | null;
  waist_circumference: number | null;
  body_fat_percentage: number | null;
  skeletal_muscle_mass: number | null;
  visceral_fat_index: number | null;
  basal_metabolic_rate: number | null;
};

type Mode = "actual" | "relative";

// 項目ごとの設定（115章）
//   axis：実測値グラフの縦軸の最小の幅と目盛りの最小間隔（わずかな変化を大きく見せないため）
//   diffUnit・digits：増減量の単位と小数の桁（体脂肪率は％の差なので「ポイント」）
type TrendItem = {
  title: string;
  unit: string;
  color: string;
  digits: number;
  diffUnit: string;
  axis: ActualAxisRule;
  pick: (r: MeasurementRecord) => number | null;
};

// 2列のときは左→右、上→下の順に並ぶ（1段目：体重／腹囲、2段目：体脂肪率／骨格筋量、3段目：基礎代謝量／内臓脂肪指数）
const ITEMS: TrendItem[] = [
  { title: "体重", unit: "kg", color: "#2563eb", digits: 1, diffUnit: "kg", axis: { minSpan: 10, minStep: 2 }, pick: (r) => r.weight },
  { title: "腹囲", unit: "cm", color: "#db2777", digits: 1, diffUnit: "cm", axis: { minSpan: 10, minStep: 2 }, pick: (r) => r.waist_circumference },
  { title: "体脂肪率", unit: "%", color: "#d97706", digits: 1, diffUnit: "ポイント", axis: { minSpan: 10, minStep: 2 }, pick: (r) => r.body_fat_percentage },
  { title: "骨格筋量", unit: "kg", color: "#0d9488", digits: 1, diffUnit: "kg", axis: { minSpan: 5, minStep: 1 }, pick: (r) => r.skeletal_muscle_mass },
  { title: "基礎代謝量", unit: "kcal", color: "#4f46e5", digits: 0, diffUnit: "kcal", axis: { minSpan: 200, minStep: 50 }, pick: (r) => r.basal_metabolic_rate },
  { title: "内臓脂肪指数", unit: "", color: "#dc2626", digits: 1, diffUnit: "", axis: { minSpan: 5, minStep: 1 }, pick: (r) => r.visceral_fat_index },
];

function formatValue(value: number, digits: number): string {
  return digits === 0 ? String(Math.round(value)) : (roundToOneDecimal(value) ?? value).toFixed(1);
}

// グラフの文字色（121章）。Rechartsの初期値は、吹き出しの日付が「色の指定なし」（親の文字色を引き継ぐ）、
// 数値が線の色（オレンジ・緑などは白地で薄い）、目盛りが#666のため、すべて濃い色を直接指定する
const AXIS_TICK = { fontSize: 12, fill: "#374151" };
const TOOLTIP_CONTENT_STYLE = { backgroundColor: "white", border: "1px solid #9ca3af", borderRadius: "8px", color: "#111827" };
const TOOLTIP_LABEL_STYLE = { color: "#111827", fontWeight: 700 };
const TOOLTIP_ITEM_STYLE = { color: "#111827" };

// グラフの上に小さく出す数値：最新・前回比・初回比（変化率と増減量）
function TrendSummaryText({ item, points }: { item: TrendItem; points: TrendPoint[] }) {
  const summary = summarizeTrend(points);
  if (!summary.latest) {
    return null;
  }
  const change = (label: string, value: typeof summary.fromFirst) => (
    <span style={{ whiteSpace: "nowrap" }}>
      {label} <b>{formatChangePercent(value)}</b>
      {value && `（${formatChangeAmount(value, item.diffUnit, item.digits)}）`}
    </span>
  );
  return (
    <div className="trends-item-summary">
      <span style={{ whiteSpace: "nowrap" }}>
        最新 <b>{formatValue(summary.latest.value, item.digits)}{item.unit}</b>
        <span className="trends-item-summary-date">（{summary.latest.date}）</span>
      </span>
      {change("前回比", summary.fromPrevious)}
      {change("初回比", summary.fromFirst)}
    </div>
  );
}

function TrendChart({
  item,
  points,
  mode,
  relativeDomain,
}: {
  item: TrendItem;
  points: TrendPoint[];
  mode: Mode;
  relativeDomain: { domain: [number, number]; ticks: number[] };
}) {
  const chartData =
    mode === "relative"
      ? toRelativeSeries(points)
      : points.map((point) => ({ date: point.date, value: roundToOneDecimal(point.value) }));
  const hasData = chartData.some((point) => point.value !== null);
  const axis = mode === "relative" ? relativeDomain : actualAxis(points, item.axis);
  const valueUnit = mode === "relative" ? "%" : item.unit;

  return (
    // 配置・大きさのクラス（trends-…）は page.tsx の TRENDS_LAYOUT_CSS で指定
    <div className="trends-item">
      <h2 className="trends-item-title">
        {item.title}
        {mode === "relative" ? (
          <span className="trends-item-unit">（初回からの変化率・%）</span>
        ) : (
          item.unit && <span className="trends-item-unit">（{item.unit}）</span>
        )}
      </h2>
      <TrendSummaryText item={item} points={points} />

      {!hasData || !axis ? (
        <p className="trends-item-empty">
          {mode === "relative" && points.some((p) => p.value !== null)
            ? "初回の値が0のため、初回比を計算できません。"
            : "この項目のデータがまだありません。"}
        </p>
      ) : (
        // 高さは枠に合わせて変わるため、グラフは枠いっぱいに広げた内側の箱に描く
        <div className="trends-chart">
          <div className="trends-chart-inner">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" />
                {/* 日付は斜めにせず横書きにして高さを節約。重なる分は自動で間引かれる */}
                <XAxis
                  dataKey="date"
                  tick={AXIS_TICK}
                  height={22}
                  interval="preserveStartEnd"
                  minTickGap={12}
                />
                <YAxis
                  tick={AXIS_TICK}
                  domain={axis.domain}
                  ticks={axis.ticks}
                  allowDataOverflow={false}
                  width={48}
                  tickFormatter={(value: number) =>
                    mode === "relative" ? `${value > 0 ? "+" : ""}${value}%` : String(value)
                  }
                />
                {mode === "relative" && <ReferenceLine y={0} stroke="#6b7280" />}
                <Tooltip
                  contentStyle={TOOLTIP_CONTENT_STYLE}
                  labelStyle={TOOLTIP_LABEL_STYLE}
                  itemStyle={TOOLTIP_ITEM_STYLE}
                  formatter={(value) =>
                    typeof value === "number"
                      ? `${mode === "relative" && value > 0 ? "+" : ""}${value}${valueUnit}`
                      : String(value)
                  }
                />
                <Line
                  type="monotone"
                  dataKey="value"
                  name={mode === "relative" ? `${item.title}（初回比）` : item.title}
                  stroke={item.color}
                  strokeWidth={2}
                  dot={{ r: 3 }}
                  connectNulls
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </div>
  );
}

export default function MeasurementTrends({ records }: { records: MeasurementRecord[] }) {
  const [mode, setMode] = useState<Mode>("actual");

  const series = ITEMS.map((item) => ({
    item,
    points: records.map((r) => ({ date: r.measurement_date, value: item.pick(r) })),
  }));
  // 初回比の縦軸は全項目で共通（原則 −20％〜＋20％）
  const relativeDomain = relativeAxis(series.map(({ points }) => toRelativeSeries(points)));

  const modeButton = (value: Mode, label: string) => (
    <button
      type="button"
      onClick={() => setMode(value)}
      aria-pressed={mode === value}
      className="trends-mode-button"
      style={
        mode === value
          ? { backgroundColor: "#1d4ed8", borderColor: "#1d4ed8", color: "white" }
          : { backgroundColor: "white", borderColor: "#d1d5db", color: "#374151" }
      }
    >
      {label}
    </button>
  );

  return (
    <>
      <div className="trends-mode">
        {modeButton("actual", "実測値")}
        {modeButton("relative", "初回比（%）")}
        <span className="trends-mode-note">
          {mode === "relative"
            ? `各項目の初回を0％として、全項目同じ目盛り（${relativeDomain.domain[0]}％〜+${relativeDomain.domain[1]}％）で表示`
            : "項目ごとの単位で表示。わずかな変化が大きく見えないよう、目盛りの幅に下限を設けています"}
        </span>
      </div>
      <p className="trends-mode-note">
        ＋・−は数値が増えたか減ったかを表し、良い・悪いの判定ではありません。体脂肪率の差は「ポイント」で表示します。
      </p>

      <div className="trends-grid">
        {series.map(({ item, points }) => (
          <TrendChart
            key={item.title}
            item={item}
            points={points}
            mode={mode}
            relativeDomain={relativeDomain}
          />
        ))}
      </div>
    </>
  );
}
