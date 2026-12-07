// 会員番号の自動発番のテスト
// 実行：node --test "scripts/tests/*.test.mjs"

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  isDuplicateMemberNumberError,
  memberNumberPrefix,
  nextMemberNumber,
} from "../../src/lib/memberNumber.ts";

test("入会日から YYMMDD を作る", () => {
  assert.equal(memberNumberPrefix("2025-01-10"), "250110");
  assert.equal(memberNumberPrefix("2026-11-04"), "261104");
  assert.equal(memberNumberPrefix(""), null);
  assert.equal(memberNumberPrefix("2025/01/10"), null);
});

test("同じ入会日の連番（01から・いちばん大きい番号の次）", () => {
  assert.equal(nextMemberNumber("250110", []), "250110-01");
  assert.equal(nextMemberNumber("250110", ["250110-01"]), "250110-02");
  // 欠番は埋めない
  assert.equal(nextMemberNumber("250110", ["250110-01", "250110-03"]), "250110-04");
  // 別の日・形の違う番号（手で直した番号・既存の M0005 など）は数えない
  assert.equal(nextMemberNumber("250110", ["250111-05", "M0005", "250110-1a"]), "250110-01");
  assert.equal(nextMemberNumber("250110", ["250110-99"]), "250110-100");
});

test("一意制約の違反の見分け", () => {
  assert.equal(isDuplicateMemberNumberError({ code: "23505" }), true);
  assert.equal(isDuplicateMemberNumberError({ code: "42501" }), false);
  assert.equal(isDuplicateMemberNumberError(null), false);
});
