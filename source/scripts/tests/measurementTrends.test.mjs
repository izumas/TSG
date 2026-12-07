// 身体測定の推移グラフの計算（変化率・縦軸）のテスト
// 実行：node --test "scripts/tests/*.test.mjs"

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  actualAxis,
  calculateChange,
  formatChangeAmount,
  formatChangePercent,
  relativeAxis,
  summarizeTrend,
  toRelativeSeries,
} from "../../src/lib/measurementTrends.ts";

const p = (date, value) => ({ date, value });

test("変化率：（今回−比較対象）÷比較対象×100", () => {
  const c = calculateChange(48.5, 50);
  assert.equal(formatChangePercent(c), "−3.0%");
  assert.equal(formatChangeAmount(c, "kg", 1), "−1.5kg");
  assert.equal(formatChangePercent(calculateChange(51, 50)), "+2.0%");
  assert.equal(formatChangePercent(calculateChange(50, 50)), "±0.0%");
});

test("比較対象が0なら変化率は「—」、増減量は出す", () => {
  const c = calculateChange(3, 0);
  assert.equal(c.percent, null);
  assert.equal(formatChangePercent(c), "—");
  assert.equal(formatChangeAmount(c, "", 0), "+3");
});

test("前回＝最新の1つ前の有効な値、初回＝最も古い有効な値（測定日順・空の回は飛ばす）", () => {
  const s = summarizeTrend([
    p("2026-03-01", 52),
    p("2026-01-01", null),
    p("2026-02-01", 50),
    p("2026-04-01", null),
    p("2026-05-01", 51),
  ]);
  assert.deepEqual(s.latest, { date: "2026-05-01", value: 51 });
  // 前回は 2026-03-01 の 52、初回は 2026-02-01 の 50
  assert.equal(formatChangePercent(s.fromPrevious), "−1.9%");
  assert.equal(formatChangeAmount(s.fromPrevious, "kg", 1), "−1.0kg");
  assert.equal(formatChangePercent(s.fromFirst), "+2.0%");
  assert.equal(formatChangeAmount(s.fromFirst, "kg", 1), "+1.0kg");
});

test("比較対象が無いときは「—」（記録1回・記録なし）", () => {
  const one = summarizeTrend([p("2026-01-01", 50), p("2026-02-01", null)]);
  assert.deepEqual(one.latest, { date: "2026-01-01", value: 50 });
  assert.equal(formatChangePercent(one.fromPrevious), "—");
  assert.equal(formatChangePercent(one.fromFirst), "—");
  assert.equal(formatChangeAmount(one.fromFirst, "kg", 1), "—");
  const none = summarizeTrend([p("2026-01-01", null)]);
  assert.equal(none.latest, null);
});

test("体脂肪率：変化率（％）と差（ポイント）を区別する", () => {
  const s = summarizeTrend([p("2026-01-01", 25), p("2026-02-01", 24.5)]);
  assert.equal(formatChangePercent(s.fromPrevious), "−2.0%");
  assert.equal(formatChangeAmount(s.fromPrevious, "ポイント", 1), "−0.5ポイント");
});

test("小数の誤差で −0.0 や 0.30000000000000004 にならない", () => {
  assert.equal(formatChangeAmount(calculateChange(0.3, 0.1 + 0.2), "kg", 1), "±0.0kg");
  assert.equal(formatChangeAmount(calculateChange(48.6, 48.3), "kg", 1), "+0.3kg");
  assert.equal(formatChangePercent(calculateChange(99.99, 100)), "±0.0%");
});

test("初回比の系列：初回を0％として各回の変化率。初回が0なら計算しない", () => {
  assert.deepEqual(
    toRelativeSeries([p("2026-01-01", null), p("2026-02-01", 50), p("2026-03-01", 55), p("2026-04-01", null)]).map((x) => x.value),
    [null, 0, 10, null]
  );
  assert.deepEqual(toRelativeSeries([p("2026-01-01", 0), p("2026-02-01", 2)]).map((x) => x.value), [null, null]);
});

test("初回比の縦軸：原則 −20〜+20％で全項目共通。はみ出すと10％刻みで広げる", () => {
  assert.deepEqual(relativeAxis([[p("a", 0), p("b", 5)], [p("a", -19.9)]]), {
    domain: [-20, 20],
    ticks: [-20, -10, 0, 10, 20],
  });
  assert.deepEqual(relativeAxis([[p("a", 0), p("b", 23)], [p("a", -5)]]).domain, [-30, 30]);
  assert.deepEqual(relativeAxis([[p("a", -41)]]).domain, [-50, 50]);
  assert.deepEqual(relativeAxis([]).domain, [-20, 20]);
});

test("実測値の縦軸：小さな変化でも最小の幅を取る（大げさに見せない）", () => {
  // 体重 70.0〜70.6kg：最小の幅10kg
  const weight = actualAxis([p("a", 70), p("b", 70.6)], { minSpan: 10, minStep: 2 });
  assert.ok(weight.domain[1] - weight.domain[0] >= 10);
  assert.ok(weight.domain[0] <= 70 && weight.domain[1] >= 70.6);
  // 目盛りは軸の両端を含み、きりのよい間隔
  assert.equal(weight.ticks[0], weight.domain[0]);
  assert.equal(weight.ticks[weight.ticks.length - 1], weight.domain[1]);
  // 大きな変化はそのまま全体が入る
  const bmr = actualAxis([p("a", 1100), p("b", 1600)], { minSpan: 200, minStep: 50 });
  assert.ok(bmr.domain[0] <= 1100 && bmr.domain[1] >= 1600);
  // 下限は0未満にしない
  const vf = actualAxis([p("a", 1), p("b", 2)], { minSpan: 5, minStep: 1 });
  assert.equal(vf.domain[0], 0);
  assert.ok(vf.domain[1] >= 5);
  assert.equal(actualAxis([p("a", null)], { minSpan: 5, minStep: 1 }), null);
});
