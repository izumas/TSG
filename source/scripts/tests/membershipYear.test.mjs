// 在籍年数「在籍○年生」のテスト
// 実行：node --test "scripts/tests/*.test.mjs"

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  calculateMembershipYear,
  formatMembershipYear,
  formatStatusWithMembershipYear,
} from "../../src/lib/membershipYear.ts";

test("状態の表示：在籍だけ年数を付け、他はそのまま", () => {
  assert.equal(formatStatusWithMembershipYear("在籍", "2025-07-06", "2026-11-04"), "在籍2年生");
  assert.equal(formatStatusWithMembershipYear("休会", "2025-07-06", "2026-11-04"), "休会");
  assert.equal(formatStatusWithMembershipYear("退会", "2025-07-06", "2026-11-04"), "退会");
  assert.equal(formatStatusWithMembershipYear("在籍", null, "2026-11-04"), "在籍");
  assert.equal(formatStatusWithMembershipYear("在籍", "2026-12-01", "2026-11-04"), "在籍");
});

test("入会日当日から1年生、記念日ごとに1つ上がる", () => {
  assert.equal(calculateMembershipYear("2024-03-15", "2024-03-15"), 1);
  assert.equal(calculateMembershipYear("2024-03-15", "2025-03-14"), 1);
  assert.equal(calculateMembershipYear("2024-03-15", "2025-03-15"), 2);
  assert.equal(calculateMembershipYear("2024-03-15", "2026-03-14"), 2);
  assert.equal(calculateMembershipYear("2024-03-15", "2026-03-15"), 3);
});

test("年末年始をまたぐ", () => {
  assert.equal(calculateMembershipYear("2025-12-31", "2026-01-01"), 1);
  assert.equal(calculateMembershipYear("2025-12-31", "2026-12-31"), 2);
});

test("2月29日入会：平年は3月1日、うるう年は2月29日が記念日", () => {
  assert.equal(calculateMembershipYear("2024-02-29", "2025-02-28"), 1);
  assert.equal(calculateMembershipYear("2024-02-29", "2025-03-01"), 2);
  assert.equal(calculateMembershipYear("2024-02-29", "2028-02-28"), 4);
  assert.equal(calculateMembershipYear("2024-02-29", "2028-02-29"), 5);
});

test("表示：未設定・入会前・在籍○年生", () => {
  assert.equal(formatMembershipYear(null, "2026-11-04"), "未設定");
  assert.equal(formatMembershipYear("", "2026-11-04"), "未設定");
  assert.equal(formatMembershipYear("2026-11-05", "2026-11-04"), "入会前");
  assert.equal(formatMembershipYear("2025-07-06", "2026-11-04"), "在籍2年生");
  assert.equal(formatMembershipYear("2026-11-03", "2026-11-04"), "在籍1年生");
});
