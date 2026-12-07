// 会員の現在の満年齢の計算のテスト
// 実行：node --test "scripts/tests/*.test.mjs"

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  calculateCurrentAge,
  formatCurrentAge,
  isValidBirthMonthDay,
  parseBirthMonthDay,
} from "../../src/lib/memberAge.ts";

const member = (joined_date, age_at_join, birth_month, birth_day) => ({
  joined_date,
  age_at_join,
  birth_month,
  birth_day,
});

test("誕生日の前日までは同じ年齢、誕生日から1つ上がる", () => {
  // 2025-04-01 入会・45歳・誕生日 6月15日（入会時はまだ誕生日前）
  const m = member("2025-04-01", 45, 6, 15);
  assert.equal(calculateCurrentAge(m, "2025-06-14"), 45);
  assert.equal(calculateCurrentAge(m, "2025-06-15"), 46);
  assert.equal(calculateCurrentAge(m, "2026-06-14"), 46);
  assert.equal(calculateCurrentAge(m, "2026-06-15"), 47);
});

test("入会日が誕生日より後でも、生まれた年を正しく求める", () => {
  // 2025-08-01 入会・45歳・誕生日 6月15日（入会時は誕生日を過ぎている）
  const m = member("2025-08-01", 45, 6, 15);
  assert.equal(calculateCurrentAge(m, "2025-08-01"), 45);
  assert.equal(calculateCurrentAge(m, "2026-06-14"), 45);
  assert.equal(calculateCurrentAge(m, "2026-06-15"), 46);
});

test("入会日がちょうど誕生日", () => {
  const m = member("2025-06-15", 45, 6, 15);
  assert.equal(calculateCurrentAge(m, "2025-06-15"), 45);
  assert.equal(calculateCurrentAge(m, "2026-06-14"), 45);
  assert.equal(calculateCurrentAge(m, "2026-06-15"), 46);
});

test("年末年始をまたぐ（1月1日・12月31日生まれ）", () => {
  const jan1 = member("2025-03-01", 30, 1, 1);
  assert.equal(calculateCurrentAge(jan1, "2025-12-31"), 30);
  assert.equal(calculateCurrentAge(jan1, "2026-01-01"), 31);
  const dec31 = member("2025-03-01", 30, 12, 31);
  assert.equal(calculateCurrentAge(dec31, "2025-12-30"), 30);
  assert.equal(calculateCurrentAge(dec31, "2025-12-31"), 31);
});

test("2月29日生まれ：平年は3月1日、うるう年は2月29日から新しい年齢", () => {
  // 2000-02-29 生まれ → 2025-04-01 入会時は25歳
  const m = member("2025-04-01", 25, 2, 29);
  // 2026年（平年）：2月28日の終了時に26歳 → 日付では3月1日から
  assert.equal(calculateCurrentAge(m, "2026-02-28"), 25);
  assert.equal(calculateCurrentAge(m, "2026-03-01"), 26);
  // 2028年（うるう年）：2月29日から28歳
  assert.equal(calculateCurrentAge(m, "2028-02-28"), 27);
  assert.equal(calculateCurrentAge(m, "2028-02-29"), 28);
});

test("2月29日生まれで、入会日が平年の2月28日・3月1日", () => {
  // 2000-02-29 生まれ
  assert.equal(calculateCurrentAge(member("2025-02-28", 24, 2, 29), "2025-02-28"), 24);
  assert.equal(calculateCurrentAge(member("2025-02-28", 24, 2, 29), "2025-03-01"), 25);
  assert.equal(calculateCurrentAge(member("2025-03-01", 25, 2, 29), "2026-02-28"), 25);
  assert.equal(calculateCurrentAge(member("2025-03-01", 25, 2, 29), "2026-03-01"), 26);
});

test("どれか1つでも未登録なら計算しない（未設定）", () => {
  assert.equal(calculateCurrentAge(member("2025-04-01", 45, null, null), "2026-01-01"), null);
  assert.equal(calculateCurrentAge(member(null, 45, 6, 15), "2026-01-01"), null);
  assert.equal(calculateCurrentAge(member("2025-04-01", null, 6, 15), "2026-01-01"), null);
  assert.equal(formatCurrentAge(member("2025-04-01", 45, null, null), "2026-01-01"), "未設定");
  // 2025-04-01 に45歳（誕生日前）→ 2025-06-15 に46歳 → 2026-01-01 は46歳
  assert.equal(formatCurrentAge(member("2025-04-01", 45, 6, 15), "2026-01-01"), "46歳");
});

test("誕生月日の入力チェック", () => {
  assert.equal(isValidBirthMonthDay(2, 29), true);
  assert.equal(isValidBirthMonthDay(2, 30), false);
  assert.equal(isValidBirthMonthDay(4, 31), false);
  assert.equal(isValidBirthMonthDay(13, 1), false);
  assert.deepEqual(parseBirthMonthDay("", ""), { value: null, error: null });
  assert.deepEqual(parseBirthMonthDay("6", "15"), { value: { month: 6, day: 15 }, error: null });
  assert.match(parseBirthMonthDay("6", "").error, /両方/);
  assert.match(parseBirthMonthDay("4", "31").error, /正しくありません/);
});
