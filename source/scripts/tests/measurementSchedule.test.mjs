// 体組成測定の時期のお知らせのテスト
// 実行：node --test "scripts/tests/*.test.mjs"

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addMonthsToYearMonth,
  formatJapaneseDate,
  formatJapaneseYearMonth,
  getMeasurementSchedule,
} from "../../src/lib/measurementSchedule.ts";

test("前回測定日の3ヶ月後の月が次回の測定月（例：2026-07-20 → 2026年10月）", () => {
  const s = getMeasurementSchedule(["2026-07-20"], "2026-08-15");
  assert.equal(s.lastDate, "2026-07-20");
  assert.deepEqual(s.nextMonth, { year: 2026, month: 10 });
  assert.equal(formatJapaneseYearMonth(s.nextMonth), "2026年10月");
  assert.equal(formatJapaneseDate(s.lastDate), "2026年7月20日");
});

test("年をまたぐ計算（11月→翌年2月、12月→翌年3月、10月→翌年1月）", () => {
  assert.deepEqual(getMeasurementSchedule(["2026-11-05"], "2026-11-13").nextMonth, { year: 2027, month: 2 });
  assert.deepEqual(addMonthsToYearMonth(2026, 12, 3), { year: 2027, month: 3 });
  assert.deepEqual(addMonthsToYearMonth(2026, 10, 3), { year: 2027, month: 1 });
  assert.deepEqual(addMonthsToYearMonth(2026, 9, 3), { year: 2026, month: 12 });
});

test("測定月の前日までは「測定時期前」、1日から「測定月」、翌月から「遅れ」", () => {
  const dates = ["2026-07-20"];
  assert.equal(getMeasurementSchedule(dates, "2026-09-30").status, "upcoming");
  assert.equal(getMeasurementSchedule(dates, "2026-10-01").status, "due");
  assert.equal(getMeasurementSchedule(dates, "2026-10-31").status, "due");
  assert.equal(getMeasurementSchedule(dates, "2026-11-01").status, "overdue");
  assert.equal(getMeasurementSchedule(dates, "2027-03-01").status, "overdue");
});

test("新しい測定があれば、その日から3ヶ月後に更新される（並び順に関係なく最新を使う）", () => {
  const s = getMeasurementSchedule(["2026-10-03", "2026-04-01", "2026-07-20"], "2026-11-13");
  assert.equal(s.lastDate, "2026-10-03");
  assert.deepEqual(s.nextMonth, { year: 2027, month: 1 });
  assert.equal(s.status, "upcoming");
});

test("測定記録が無い会員は「未登録」", () => {
  const s = getMeasurementSchedule([], "2026-11-13");
  assert.equal(s.status, "none");
  assert.equal(s.lastDate, null);
  assert.equal(s.nextMonth, null);
  assert.equal(s.hasFutureRecord, false);
});

test("今日より後の日付（誤登録）は前回の測定として使わず、気づけるよう印だけ付ける", () => {
  const s = getMeasurementSchedule(["2026-07-20", "2027-07-20"], "2026-11-13");
  assert.equal(s.lastDate, "2026-07-20");
  assert.equal(s.status, "overdue");
  assert.equal(s.hasFutureRecord, true);
  const onlyFuture = getMeasurementSchedule(["2027-01-01"], "2026-11-13");
  assert.equal(onlyFuture.status, "none");
  assert.equal(onlyFuture.hasFutureRecord, true);
});

test("今日の測定は前回の測定として使う", () => {
  const s = getMeasurementSchedule(["2026-11-13"], "2026-11-13");
  assert.equal(s.lastDate, "2026-11-13");
  assert.deepEqual(s.nextMonth, { year: 2027, month: 2 });
  assert.equal(s.status, "upcoming");
});

test("日付として正しくない値・空の値は使わない", () => {
  const s = getMeasurementSchedule(["2026-02-30", "", null, "2026/07/20", "abc", "2026-06-10"], "2026-11-13");
  assert.equal(s.lastDate, "2026-06-10");
  assert.deepEqual(s.nextMonth, { year: 2026, month: 9 });
  assert.equal(getMeasurementSchedule(["2026-02-30"], "2026-11-13").status, "none");
});

test("会員一覧のマーク：測定月＝今月測定、遅れ＝測定遅れ、記録なし＝初回未測定、測定時期前＝出さない", async () => {
  const { measurementMarkLabel } = await import("../../src/lib/measurementSchedule.ts");
  const dates = ["2026-07-20"];
  assert.equal(measurementMarkLabel(getMeasurementSchedule(dates, "2026-09-30").status), null);
  assert.equal(measurementMarkLabel(getMeasurementSchedule(dates, "2026-10-01").status), "今月測定");
  assert.equal(measurementMarkLabel(getMeasurementSchedule(dates, "2026-11-01").status), "測定遅れ");
  assert.equal(measurementMarkLabel(getMeasurementSchedule([], "2026-11-13").status), "初回未測定");
  // 測定月に測定を保存すると、次回の測定月（3ヶ月後）に変わってマークが消える
  assert.equal(
    measurementMarkLabel(getMeasurementSchedule([...dates, "2026-10-15"], "2026-10-15").status),
    null
  );
});
