// 身体測定の推移グラフ用の計算（PROJECT_STATUS.md 115章）
// - 変化率：（今回の値 − 比較対象の値）÷ 比較対象の値 × 100
//   前回＝最新より1つ前の有効な測定値、初回＝最も古い有効な測定値（測定日順）。
//   比較対象が無い・0 のときは変化率を出さない（画面では「—」）
// - 初回比グラフ：各項目の初回を100％（＝変化0％）とし、全項目で共通の縦軸（原則 −20％〜＋20％）
// - 実測値グラフ：わずかな変化を大きく見せないよう、項目ごとの最小の幅を持った縦軸にする
// プラス・マイナスは数値の増減の向きだけを表し、良い・悪いは判定しない。
// ※ テスト（node --test）から直接読み込めるよう、他のファイルを import しない

export type TrendPoint = { date: string; value: number | null };

export type Change = {
  // 実際の増減量（今回 − 比較対象）
  diff: number;
  // 変化率（％）。比較対象が0のときは null
  percent: number | null;
};

export type TrendSummary = {
  latest: { date: string; value: number } | null;
  // 比較対象が無いときは null
  fromPrevious: Change | null;
  fromFirst: Change | null;
};

function isValidValue(value: number | null): value is number {
  return value !== null && Number.isFinite(value);
}

// 測定日の古い順に並べた、値のある点だけ（同じ日付は元の順のまま）
function validPointsByDate(points: TrendPoint[]): { date: string; value: number }[] {
  return points
    .map((point, index) => ({ point, index }))
    .filter(({ point }) => isValidValue(point.value))
    .sort((a, b) =>
      a.point.date < b.point.date ? -1 : a.point.date > b.point.date ? 1 : a.index - b.index
    )
    .map(({ point }) => ({ date: point.date, value: point.value as number }));
}

// 浮動小数の誤差（0.1+0.2 など）を除いて、指定の桁で四捨五入する
function roundTo(value: number, digits: number): number {
  const factor = 10 ** digits;
  const rounded = Math.round((value + Number.EPSILON * Math.sign(value)) * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function calculateChange(current: number, base: number): Change {
  return {
    diff: current - base,
    percent: base === 0 ? null : ((current - base) / base) * 100,
  };
}

export function summarizeTrend(points: TrendPoint[]): TrendSummary {
  const valid = validPointsByDate(points);
  if (valid.length === 0) {
    return { latest: null, fromPrevious: null, fromFirst: null };
  }
  const latest = valid[valid.length - 1];
  if (valid.length === 1) {
    return { latest, fromPrevious: null, fromFirst: null };
  }
  return {
    latest,
    fromPrevious: calculateChange(latest.value, valid[valid.length - 2].value),
    fromFirst: calculateChange(latest.value, valid[0].value),
  };
}

// 符号付きの数値（＋1.2／−1.2／±0.0）
function formatSigned(value: number, digits: number): string {
  const rounded = roundTo(value, digits);
  const text = Math.abs(rounded).toFixed(digits);
  if (rounded > 0) return `+${text}`;
  if (rounded < 0) return `−${text}`;
  return `±${text}`;
}

// 変化率の表示（例：「+1.2%」）。計算できないときは「—」
export function formatChangePercent(change: Change | null): string {
  if (!change || change.percent === null) {
    return "—";
  }
  return `${formatSigned(change.percent, 1)}%`;
}

// 増減量の表示（例：「+0.6kg」「−0.5ポイント」）。比較対象が無いときは「—」
export function formatChangeAmount(change: Change | null, unit: string, digits: number): string {
  if (!change) {
    return "—";
  }
  return `${formatSigned(change.diff, digits)}${unit}`;
}

// 初回比（％）の系列：初回の有効な値からの変化率。初回が無い・0のときはすべて null
export function toRelativeSeries(points: TrendPoint[]): TrendPoint[] {
  const valid = validPointsByDate(points);
  const base = valid.length > 0 ? valid[0].value : null;
  return points.map((point) => ({
    date: point.date,
    value:
      base === null || base === 0 || !isValidValue(point.value)
        ? null
        : roundTo(((point.value - base) / base) * 100, 1),
  }));
}

export const RELATIVE_DEFAULT_LIMIT = 20;

// 初回比グラフの共通の縦軸：原則 −20％〜＋20％。はみ出す値があれば、全項目そろって10％刻みで広げる
export function relativeAxis(seriesList: TrendPoint[][]): { domain: [number, number]; ticks: number[] } {
  let maxAbs = 0;
  for (const series of seriesList) {
    for (const point of series) {
      if (isValidValue(point.value)) {
        maxAbs = Math.max(maxAbs, Math.abs(point.value));
      }
    }
  }
  const limit =
    maxAbs <= RELATIVE_DEFAULT_LIMIT ? RELATIVE_DEFAULT_LIMIT : Math.ceil(maxAbs / 10) * 10;
  const step = limit <= 40 ? 10 : limit <= 100 ? 20 : Math.ceil(limit / 5 / 10) * 10;
  const ticks: number[] = [];
  for (let tick = -Math.floor(limit / step) * step; tick <= limit; tick += step) {
    ticks.push(tick);
  }
  return { domain: [-limit, limit], ticks };
}

// 実測値グラフの縦軸の決め方（項目ごと）
//   minSpan：縦軸の最小の幅。これより小さい変化は、軸の幅に対して小さく見える
//   minStep：目盛りの最小の間隔
export type ActualAxisRule = { minSpan: number; minStep: number };

// 目盛りは 1・2・5 の倍数（読みやすい整数の刻み）
const NICE_STEPS = [1, 2, 5, 10];

function niceStep(rough: number, minStep: number): number {
  if (rough <= minStep) {
    return minStep;
  }
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const step = NICE_STEPS.map((n) => n * magnitude).find((s) => s >= rough) ?? 10 * magnitude;
  return Math.max(step, minStep);
}

// 実測値グラフの縦軸：データの中心から最小の幅（minSpan）以上を取り、きりのよい目盛りにそろえる。
// 体の測定値は0未満にならないので、下限は0で止める
export function actualAxis(
  points: TrendPoint[],
  rule: ActualAxisRule
): { domain: [number, number]; ticks: number[] } | null {
  const values = validPointsByDate(points).map((p) => p.value);
  if (values.length === 0) {
    return null;
  }
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(max - min, rule.minSpan);
  const step = niceStep(span / 4, rule.minStep);
  const center = (min + max) / 2;
  let lower = Math.floor(roundTo((center - span / 2) / step, 6)) * step;
  let upper = Math.ceil(roundTo((center + span / 2) / step, 6)) * step;
  if (lower < 0) {
    upper -= lower;
    lower = 0;
  }
  const ticks: number[] = [];
  for (let tick = lower; tick <= upper + step / 1000; tick += step) {
    ticks.push(roundTo(tick, 4));
  }
  return { domain: [roundTo(lower, 4), roundTo(upper, 4)], ticks };
}
